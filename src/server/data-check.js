import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_FILE, dataDesignProblems, designTableFile, exportType, KEY_FIELD, sampleData, toDataModel } from './data-design.js';
import { DIALECTS, exportDdl, SQLITE_CHECKS, sqliteCheckName } from './data-export.js';
import { findRecords } from './redact.js';

// 制約を node:sqlite で確かめる(docs/design/data-platform.md の 3 節の段 1、カード D4)。
// 形 2 から SQLite の DDL を作り(data-export.js の SQLite の方言)、メモリの DB に流し、試作品の架空のデータを入れる。
// 止まったら、どの表の何行目が、どの制約(必ず入る、重ならない、選ぶもの、つながり、型、長さ)で止まったかを返す。
// 守ること(3 節):
// - DB はメモリだけに開く。ファイルに書かない。拡張は読み込まない(node:sqlite の既定。明示もする)
// - SQL は全部 Studio のこのコードが作る。名前は DDL と同じ決まりで囲み、値は全部プレースホルダーで渡す。AI は SQL を書かない
// - 入れるのは架空のデータだけ。案が形の検査(dataDesignProblems)を通り、行が項目と値の組で、記録らしい値(氏名、電話番号など)が
//   ないものだけを入れる。記録らしい値の行は入れずに、その旨を出す
// ツールは今のまま JSON を読む(tool-gate.js の callTool は変えない。DB でツールを動かすのは D7)

// 関門の言葉(場面の回しと審査の作業台で使う。D6)
export const CONSTRAINT_GATE_LABEL = '架空のデータが制約を通った';

// 止まった制約の種類。平たい言葉と技術の言葉を並べる(5 節)
export const CONSTRAINT_LABELS = {
  required: '必ず入る(NOT NULL)',
  unique: '重ならない(UNIQUE)',
  choices: '選ぶものの候補(CHECK)',
  link: 'つながりの先(外部キー)',
  type: '型',
  length: '長さ(CHECK)',
  record: '架空のデータだけ',
  seed: '架空のデータの形',
};

// 1 つの表で入れる行の上限と、返す止まった所の上限。種の JSON は小さい(Studio は表ごとに 3 行書く)
const MAX_ROWS = 500;
const MAX_VIOLATIONS = 100;
// 読む種のファイルの大きさの上限
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_VALUE = 40;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isEmptyValue = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
const oneLine = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f\u0085\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim();
const shown = (value) => {
  const text = oneLine(typeof value === 'string' ? value : JSON.stringify(value));
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE - 1)}…` : text;
};

// node:sqlite を読む。読めない Node(22.13 より前、作りに入っていない Electron)では null
let sqliteModule;
export async function loadSqlite() {
  if (sqliteModule === undefined) sqliteModule = await import('node:sqlite').catch(() => null);
  return sqliteModule;
}

// 値を SQLite に渡す形にする。空の文は空(Studio の検査と同じく、必ず入るの項目で止まる)。
// はい / いいえの項目は、true、false と「はい」「いいえ」を 1 と 0 にする。ほかの値はそのまま渡し、合わなければ型か CHECK で止まる
function bindValue(value, type) {
  if (isEmptyValue(value)) return null;
  if (type.name === 'boolean') {
    if (value === true || value === 'true' || value === 'はい') return 1;
    if (value === false || value === 'false' || value === 'いいえ') return 0;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

// 架空のデータ({ tables: [{ name, rows }] })の表の行。なければ null
const rowsOf = (sample, name) => {
  const table = (Array.isArray(sample?.tables) ? sample.tables : []).find((item) => item?.name === name);
  return table ? table.rows : null;
};

// SQLite の止まった文から、制約の種類と項目(英語の名前)を読む
function readFailure(message, table) {
  let found = /^NOT NULL constraint failed: (.+)$/.exec(message);
  if (found) return { constraint: 'required', columns: [found[1].slice(table.length + 1)] };
  found = /^UNIQUE constraint failed: (.+)$/.exec(message);
  if (found) return { constraint: 'unique', columns: found[1].split(', ').map((item) => item.slice(table.length + 1)) };
  found = /^CHECK constraint failed: (.+)$/.exec(message);
  if (found) return { constraint: 'check', name: found[1] };
  found = /^cannot store \w+ value in \w+ column (.+)$/.exec(message);
  if (found) return { constraint: 'type', columns: [found[1].slice(table.length + 1)] };
  if (/datatype mismatch/.test(message)) return { constraint: 'type', columns: null };
  return { constraint: 'other', columns: [] };
}

// 止まった所の文。表と項目は人の言葉、行は 1 から
function violationMessage({ table, row, fields, constraint, value, extra }) {
  const at = `「${table}」の ${row} 行目`;
  const names = fields.map((name) => `「${name}」`).join('と');
  switch (constraint) {
    case 'required':
      return `${at}の${names}は必ず入る(NOT NULL)のに、空です`;
    case 'unique':
      if (extra === 'key') return `${at}の番号「${value}」が、前の行と重なっています(主キー)`;
      return fields.length > 1 ? `${at}の${names}の組が、前の行と重なっています(UNIQUE)` : `${at}の${names}の値「${value}」が、前の行と重なっています(UNIQUE)`;
    case 'choices':
      return `${at}の${names}の値「${value}」が、選ぶものの候補にありません(CHECK)`;
    case 'length':
      return `${at}の${names}の値が、長さ(${extra} 文字まで)を超えています(CHECK)`;
    case 'type':
      return `${at}の${names}の値「${value}」が、型(${extra})に合いません`;
    case 'link':
      return `${at}の${names}の値「${value}」が、つながりの先「${extra.to}」の番号にありません(外部キー)${extra.cascade ? '。先の行は制約で止まり、入っていません' : ''}`;
    case 'record':
      return `${at}の${names}に記録らしい値(${extra})があるので、入れませんでした。架空のデータだけを使います`;
    case 'seed':
      return row === null ? `「${table}」の架空のデータがありません` : `${at}が、項目と値の組になっていません`;
    default:
      return `${at}が SQLite で止まりました(${extra})`;
  }
}

// 名前は DDL と同じ決まりで囲む(SQLite の方言の ident)
const quoted = (name) => DIALECTS.sqlite.ident(name);

// SQLite の止まった文から、止まった所を作る
function describeFailure(error, entity, row, n) {
  const message = oneLine(error?.message);
  const failure = readFailure(message, entity.physical);
  const fieldOf = (physical) => entity.fields.find((field) => field.physical === physical);
  if (failure.constraint === 'check') {
    for (const field of entity.fields) {
      const kind = SQLITE_CHECKS.find((item) => sqliteCheckName(field.physical, item) === failure.name);
      if (!kind) continue;
      const type = exportType(field);
      if (kind === 'choices') return { table: entity.name, row: n, fields: [field.name], constraint: 'choices', value: shown(row[field.name]) };
      if (kind === 'length') return { table: entity.name, row: n, fields: [field.name], constraint: 'length', extra: type.length };
      return { table: entity.name, row: n, fields: [field.name], constraint: 'type', value: shown(row[field.name]), extra: 'はい / いいえ' };
    }
    return { table: entity.name, row: n, fields: [], constraint: 'other', extra: message };
  }
  if (failure.constraint === 'type') {
    // 番号の型が合わないとき、SQLite は項目の名前を返さない
    const field = failure.columns ? fieldOf(failure.columns[0]) : entity.fields.find((item) => item.kind === 'key');
    if (field) return { table: entity.name, row: n, fields: [field.name], constraint: 'type', value: shown(row[field.name]), extra: typeWords(exportType(field)) };
  }
  if (failure.constraint === 'required' || failure.constraint === 'unique') {
    const fields = failure.columns.map(fieldOf).filter(Boolean);
    if (fields.length === failure.columns.length && fields.length > 0) {
      const isKey = fields.length === 1 && fields[0].kind === 'key';
      return { table: entity.name, row: n, fields: fields.map((field) => field.name), constraint: failure.constraint, value: fields.length === 1 ? shown(row[fields[0].name]) : undefined, extra: isKey ? 'key' : undefined };
    }
  }
  return { table: entity.name, row: n, fields: [], constraint: 'other', extra: message };
}

// 形 2 の案と架空のデータを、メモリの SQLite で確かめる。sqlite は node:sqlite のモジュール(loadSqlite)。
// 返すもの: status(passed、failed、skipped)、止まった所の一覧(violations)、表ごとの行の数、SQLite の版
export function checkConstraints(option, sample, { sqlite } = {}) {
  const model = toDataModel(option ?? {});
  const problems = dataDesignProblems(model);
  const base = { label: CONSTRAINT_GATE_LABEL, engine: 'node:sqlite', dialect: 'sqlite', sqliteVersion: null, tables: [], violations: [], more: 0, reason: null };
  if (!sqlite?.DatabaseSync) return { ...base, status: 'unavailable', reason: 'この Node.js では node:sqlite を使えないので、確かめていません(Node.js 22.13 以上が要ります)' };
  if (problems.length > 0) return { ...base, status: 'skipped', reason: `案の形に問題があるので、流していません(${problems.length} 件。最初は「${problems[0]}」)` };
  const entities = model.entities.filter((entity) => entity.owner !== 'external');
  if (entities.length === 0) return { ...base, status: 'skipped', reason: '新しく作る表がないので、流していません' };

  const ddl = exportDdl(model, { dialect: 'sqlite' });
  const violations = [];
  let more = 0;
  const add = (violation) => {
    if (violations.length >= MAX_VIOLATIONS) more += 1;
    else violations.push({ ...violation, label: CONSTRAINT_LABELS[violation.constraint] ?? violation.constraint, message: violationMessage(violation) });
  };
  // 外部キーは、行を全部入れた後にまとめて確かめる(foreign_key_check)。入れる順に寄らず、先のない行を全部出せる
  const db = new sqlite.DatabaseSync(':memory:', { enableForeignKeyConstraints: false, allowExtension: false });
  try {
    const sqliteVersion = db.prepare('SELECT sqlite_version() AS version').get().version;
    try {
      db.exec(ddl);
    } catch (error) {
      return { ...base, sqliteVersion, status: 'failed', reason: `表を作る文(SQLite)が流れませんでした: ${oneLine(error.message)}`, ddlFailed: true };
    }
    const tables = [];
    // 表ごとに、入れた行の SQLite の行の番号から、架空のデータの行(1 から)を引く
    const rowOfRowid = new Map();
    const insertedKeys = new Map();
    const seedKeys = new Map();
    for (const entity of entities) {
      const rows = rowsOf(sample, entity.name);
      const key = entity.fields.find((field) => field.kind === 'key');
      if (!Array.isArray(rows)) {
        add({ table: entity.name, row: null, fields: [], constraint: 'seed' });
        tables.push({ name: entity.name, physical: entity.physical, rows: 0, inserted: 0 });
        continue;
      }
      const map = new Map();
      rowOfRowid.set(entity.physical, map);
      insertedKeys.set(entity.name, new Set());
      seedKeys.set(entity.name, new Set(rows.filter(isObject).map((row) => row[key?.name ?? KEY_FIELD]).filter((value) => !isEmptyValue(value)).map(String)));
      let inserted = 0;
      for (const [index, row] of rows.slice(0, MAX_ROWS).entries()) {
        const n = index + 1;
        if (!isObject(row)) {
          add({ table: entity.name, row: n, fields: [], constraint: 'seed' });
          continue;
        }
        // 架空のデータだけを入れる。記録らしい値のある行は入れない
        const records = entity.fields.filter((field) => typeof row[field.name] === 'string' && findRecords(row[field.name]).length > 0);
        if (records.length > 0) {
          for (const field of records) add({ table: entity.name, row: n, fields: [field.name], constraint: 'record', extra: findRecords(row[field.name]).join('、') });
          continue;
        }
        // 番号が空なら、SQLite は自分で番号を振ってしまう(INTEGER PRIMARY KEY)。番号は必ず入るので、入れる前に止める
        if (key && isEmptyValue(row[key.name])) {
          add({ table: entity.name, row: n, fields: [key.name], constraint: 'required' });
          continue;
        }
        // 架空のデータにある項目だけを入れる(ない項目は既定の値か空)。名前は DDL と同じ英語の名前、値はプレースホルダー
        const present = entity.fields.filter((field) => row[field.name] !== undefined);
        const sql = present.length > 0
          ? `INSERT INTO ${quoted(entity.physical)} (${present.map((field) => quoted(field.physical)).join(', ')}) VALUES (${present.map(() => '?').join(', ')})`
          : `INSERT INTO ${quoted(entity.physical)} DEFAULT VALUES`;
        try {
          const result = db.prepare(sql).run(...present.map((field) => bindValue(row[field.name], exportType(field))));
          map.set(String(result.lastInsertRowid), n);
          if (key) insertedKeys.get(entity.name).add(String(row[key.name]));
          inserted += 1;
        } catch (error) {
          add(describeFailure(error, entity, row, n));
        }
      }
      tables.push({ name: entity.name, physical: entity.physical, rows: rows.length, inserted });
    }
    // 先のないつながり。foreign_key_check は、表、行の番号、先の表、外部キーの番号を返す。名前はプレースホルダーで渡す
    const byPhysical = new Map(entities.map((entity) => [entity.physical, entity]));
    for (const found of db.prepare('SELECT "table" AS child, rowid, parent, fkid FROM pragma_foreign_key_check()').all()) {
      const entity = byPhysical.get(found.child);
      const n = rowOfRowid.get(found.child)?.get(String(found.rowid));
      if (!entity || n === undefined) continue;
      const reference = db.prepare('SELECT "from" AS column FROM pragma_foreign_key_list(?) WHERE id = ? ORDER BY seq').get(found.child, found.fkid);
      const field = entity.fields.find((item) => item.physical === reference?.column);
      const target = byPhysical.get(found.parent);
      if (!field || !target) continue;
      const value = rowsOf(sample, entity.name)[n - 1][field.name];
      const cascade = seedKeys.get(target.name)?.has(String(value)) && !insertedKeys.get(target.name)?.has(String(value));
      add({ table: entity.name, row: n, fields: [field.name], constraint: 'link', value: shown(value), extra: { to: target.name, cascade: Boolean(cascade) } });
    }
    // 表の順、行の順にそろえる(つながりは最後にまとめて見つかるので)
    const order = new Map(entities.map((entity, index) => [entity.name, index]));
    violations.sort((a, b) => (order.get(a.table) ?? 0) - (order.get(b.table) ?? 0) || (a.row ?? 0) - (b.row ?? 0));
    for (const violation of violations) delete violation.extra;
    return { ...base, sqliteVersion, status: violations.length + more === 0 ? 'passed' : 'failed', tables, violations, more };
  } finally {
    db.close();
  }
}

// 型の言葉(止まった所の文に出す)
function typeWords(type) {
  switch (type.name) {
    case 'integer':
      return '整数';
    case 'decimal':
      return '数';
    case 'boolean':
      return 'はい / いいえ';
    default:
      return '文';
  }
}

// ---- 試作品の app/ から架空のデータを読む ----

// app/ の中の、ふつうのファイルだけを読む。途中にシンボリックリンクがあれば読まない(app/ の外を読まないため)。
// なければ absent、読めなければ blocked、JSON でなければ invalid
async function readAppJson(appDir, relative) {
  let current = appDir;
  for (const part of relative.split('/').slice(0, -1)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch(() => null);
    if (!stat) return { state: 'absent' };
    if (!stat.isDirectory()) return { state: 'blocked' };
  }
  const file = path.join(appDir, ...relative.split('/'));
  const stat = await fs.lstat(file).catch(() => null);
  if (!stat) return { state: 'absent' };
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return { state: 'blocked' };
  try {
    return { state: 'file', value: JSON.parse(await fs.readFile(file, 'utf8')) };
  } catch {
    return { state: 'invalid' };
  }
}

// 確かめる架空のデータの組。画面が読む DATA_FILE と、ツールが読む表ごとのファイル(design-table-<番号>.json)。
// 2 つが同じなら 1 つにまとめる。どちらもなければ(まだ作っていない)、Studio が案から作る架空のデータ
export async function seedSources(appDir, option) {
  const model = toDataModel(option ?? {});
  const entities = Array.isArray(model?.entities) ? model.entities : [];
  const sources = [];
  const screen = appDir ? await readAppJson(appDir, DATA_FILE) : { state: 'absent' };
  if (screen.state !== 'absent') {
    const tables = Array.isArray(screen.value?.tables) ? screen.value.tables.filter(isObject).map((table) => ({ name: table.name, rows: table.rows })) : [];
    sources.push({ files: [`app/${DATA_FILE}`], label: '画面が読む架空のデータ', sample: { tables }, unreadable: screen.state === 'file' ? null : screen.state });
  }
  const tableFiles = await Promise.all(entities.map(async (entity, index) => ({ entity, file: designTableFile(index), read: appDir ? await readAppJson(appDir, designTableFile(index)) : { state: 'absent' } })));
  const written = tableFiles.filter((item) => item.read.state !== 'absent');
  if (written.length > 0) {
    const tables = written.filter((item) => item.read.state === 'file').map((item) => ({ name: item.entity.name, rows: item.read.value }));
    const unreadable = written.find((item) => item.read.state !== 'file')?.read.state ?? null;
    const sample = { tables };
    const same = sources[0] && !sources[0].unreadable && !unreadable && JSON.stringify(entities.map((entity) => rowsOf(sources[0].sample, entity.name) ?? null)) === JSON.stringify(entities.map((entity) => rowsOf(sample, entity.name) ?? null));
    if (same) sources[0] = { ...sources[0], files: [...sources[0].files, ...written.map((item) => `app/${item.file}`)], label: '画面とツールが読む架空のデータ' };
    else sources.push({ files: written.map((item) => `app/${item.file}`), label: 'ツールが読む表のデータ', sample, unreadable });
  }
  if (sources.length === 0) sources.push({ files: [], label: 'Studio が案から作る架空のデータ(まだ app/ に書いていない)', sample: sampleData(model), unreadable: null });
  return sources;
}

const UNREADABLE = { blocked: 'ふつうのファイルでないか、大きすぎる', invalid: 'JSON として読めない' };

// 選んだ案と試作品の app/ の架空のデータを確かめる。架空のデータの組ごとに流し、まとめて返す。
// D6(審査の作業台)と場面の回しの関門は、この結果の status と summary を使う
export async function checkAppData(appDir, option, { sqlite } = {}) {
  const module = sqlite === undefined ? await loadSqlite() : sqlite;
  const sources = await seedSources(appDir, option);
  const results = sources.map((source) => {
    if (source.unreadable) return { source, result: { status: 'failed', violations: [], more: 0, tables: [], sqliteVersion: null, reason: `${source.files.join('、')} を読めませんでした(${UNREADABLE[source.unreadable] ?? source.unreadable})` } };
    return { source, result: checkConstraints(option, source.sample, { sqlite: module }) };
  });
  const statuses = results.map(({ result }) => result.status);
  const status = statuses.includes('unavailable') ? 'unavailable' : statuses.includes('failed') ? 'failed' : statuses.includes('skipped') ? 'skipped' : 'passed';
  const violations = results.flatMap(({ source, result }) => result.violations.map((violation) => ({ ...violation, files: source.files })));
  const more = results.reduce((sum, { result }) => sum + (result.more ?? 0), 0);
  const count = violations.length + more;
  // 表と行の数は、最初の組で数える(組が 2 つでも、同じ表を 2 度数えない)
  const rows = results[0].result.tables.reduce((total, table) => total + table.rows, 0);
  const reasons = results.map(({ result }) => result.reason).filter(Boolean);
  const summary =
    status === 'passed' ? `${CONSTRAINT_GATE_LABEL}(SQLite で、表 ${results[0].result.tables.length}、行 ${rows})`
      : status === 'failed' ? `架空のデータが制約を通らなかった(${count > 0 ? `${count} か所` : reasons[0]})`
        : reasons[0] ?? '確かめていません';
  return {
    status,
    label: CONSTRAINT_GATE_LABEL,
    summary,
    engine: 'node:sqlite',
    dialect: 'sqlite',
    sqliteVersion: results.find(({ result }) => result.sqliteVersion)?.result.sqliteVersion ?? null,
    sources: results.map(({ source, result }) => ({ files: source.files, label: source.label, status: result.status, reason: result.reason, tables: result.tables, violations: result.violations.length + (result.more ?? 0) })),
    violations,
    more,
  };
}
