import { findRecords } from './redact.js';

// データ設計(docs/design/user-journey.md の K2)。設計の案内の「データ」の段で使う。
// 案は、覚えておくもの(表)、項目、つながりの 3 つで書く。日常の言葉で書き、主キーと外部キーの言葉も隠さない(field-session.md の段 3)。
// 形は Studio が整える。番号(主キー)とつながりの番号(外部キー)は Studio が付け、AI の文は名前と例にしか入れない。
// 整理の板のデータの欄は、全部どこかの項目に載せる。AI が落とした欄は、Studio が「聞いたことのメモ」に足す。
// 選んだ案から、試作品の架空のデータ(DATA_FILE)を作る。作るのは Studio で、値は AI の例か決まった形の文だけ。
// 案の形は「形 2」(docs/design/data-platform.md の 1 節)。形 1(表、項目、つながり)に、会の中の層(必ず入るか、重ならないか、
// 選ぶものの候補、つながりの種類、誰が持つ表か)と、会の後の層(型、英語の名前、索引、既定の値)を足した、DB に寄らない形。
// 置き場は今の .studio/design.json の steps.data のまま。形 1 の案は、読むときに形 2 に直す(toDataModel)

// 架空のデータの置き場所(app/ からの相対パス)。作る AI に、この中身を読んで画面を描くよう頼む
export const DATA_FILE = 'data/design-data.json';
// 表を引くツールが読む、表ごとの架空のデータ(行の配列)。Studio が単一エージェントとマスターとサブの構成に書く(ai-architecture-review.md の 16 節)。
// 番号は案の表の順(1 から)。データの棚の表の id(data-shelf.js の table-<番号>)と同じ番号
export const designTableFile = (index) => `data/design-table-${index + 1}.json`;
const DESIGN_TABLE_PATTERN = /^data\/design-table-([1-9][0-9]?)\.json$/;
// 表のデータのファイルから、棚の表の id を返す。表のデータのファイルでなければ null
export function designTableShelfId(file) {
  const found = typeof file === 'string' ? DESIGN_TABLE_PATTERN.exec(file) : null;
  return found ? `table-${found[1]}` : null;
}

// 項目の種類。key は主キー、link は外部キー(つながりの先の番号)で、どちらも Studio が付ける
export const FIELD_KINDS = {
  key: '番号(主キー)',
  link: 'つながりの番号(外部キー)',
  text: '文',
  number: '数',
  date: '日付',
  choice: '選ぶもの',
};
const AI_KINDS = ['text', 'number', 'date', 'choice'];

export const KEY_FIELD = '番号';
// Studio が足す、覚えておくものの名前(AI の案に載っていなかった整理の板のデータの欄)
export const NOTE_ENTITY = '聞いたことのメモ';
export const SAMPLE_ROWS = 3;

const MAX_TITLE = 60;
const MAX_DETAIL = 300;
const MAX_REASON = 200;
const MAX_NAME = 30;
const MAX_ABOUT = 100;
const MAX_WRITER = 40;
const MAX_LABEL = 20;
const MAX_EXAMPLE = 40;
const MAX_EXAMPLES = 5;
const MAX_ENTITIES = 8;
const MAX_FIELDS = 12;
const MAX_LINKS = 12;

const BANNED_WORDS = /理想の構成|理想|最適|ベストプラクティス|最新の正解/;
const isBanned = (...texts) => texts.some((value) => BANNED_WORDS.test(value ?? ''));
const clip = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const hasRecord = (text) => findRecords(text).length > 0;

// つながりの番号の項目の名前。つながりの元(1 の側)の番号を持つ
export const linkFieldName = (from) => `${from}の番号`;

// ---- 形 2 の語(docs/design/data-platform.md の 1 節「形 2 の中身」) ----

// つながりの種類。one-to-many は形 1 のつながり。many-to-many は Studio が間の表を足す
export const LINK_KINDS = ['one-to-many', 'many-to-many'];
// 表を誰が持つか。new は新しく作る、external は既存のシステムが持つ(4 節)
export const OWNERS = ['new', 'external'];
// 型。DB に寄らない語で持つ。長さは string、桁は decimal だけ
export const DATA_TYPES = ['string', 'text', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'json'];
// 項目の種類ごとに、細かくできる型。種類は会の中の語、型は会の後の語
const KIND_TYPES = {
  key: ['integer', 'string'],
  link: ['integer', 'string'],
  text: ['string', 'text', 'json'],
  number: ['integer', 'decimal'],
  date: ['date', 'datetime'],
  choice: ['string', 'text', 'integer', 'boolean'],
};
// 型がないときの、書き出しの型(1 節。choice は text と CHECK)
const KIND_DEFAULT_TYPE = { key: 'integer', link: 'integer', text: 'text', number: 'decimal', date: 'date', choice: 'text' };
// 既定の値は決まった語だけ。値ごとに使える型。今の日時、0、空の文、はい / いいえ
export const DEFAULT_VALUES = { now: ['date', 'datetime'], zero: ['integer', 'decimal'], empty: ['string', 'text'], true: ['boolean'], false: ['boolean'] };
// 英語の名前(物理名)の形。PostgreSQL の名前の長さ(63)に合わせる
export const PHYSICAL_NAME = /^[a-z][a-z0-9_]{0,62}$/;
const MAX_PHYSICAL = 63;
const MAX_LENGTH = 10485760;
const MAX_PRECISION = 1000;
const MAX_CHOICES = 20;
const MAX_SETS = 8;
// 英語の名前に使わない語。PostgreSQL と SQLite の予約語のうち、名前に出やすいもの
const RESERVED_NAMES = new Set(`
all analyse analyze and any array as asc asymmetric authorization between binary both case cast check collate column
concurrently constraint create cross current_catalog current_date current_role current_schema current_time current_timestamp
current_user default deferrable delete desc distinct do drop else end except exists false fetch for foreign freeze from
full grant group having ilike in index initially inner insert intersect into is isnull join key lateral leading left like
limit localtime localtimestamp natural not notnull null offset on only or order outer overlaps placing primary references
returning right rowid select session_user similar some symmetric system_user table tablesample then to trailing transaction
true union unique update user using values variadic verbose when where window with
`.trim().split(/\s+/));
export const isReservedName = (name) => RESERVED_NAMES.has(name);

const tri = (value) => (value === true || value === false ? value : null);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// 型の語。分からない型、種類に合わない型は null(会の後に人が決める)
export function cleanType(value, kind) {
  const raw = typeof value === 'string' ? { name: value } : value;
  if (!isObject(raw) || !DATA_TYPES.includes(raw.name)) return null;
  if (kind && !(KIND_TYPES[kind] ?? []).includes(raw.name)) return null;
  const type = { name: raw.name };
  if (raw.name === 'string' && Number.isInteger(raw.length) && raw.length >= 1 && raw.length <= MAX_LENGTH) type.length = raw.length;
  if (raw.name === 'decimal' && Number.isInteger(raw.precision) && raw.precision >= 1 && raw.precision <= MAX_PRECISION) {
    type.precision = raw.precision;
    if (Number.isInteger(raw.scale) && raw.scale >= 0 && raw.scale <= raw.precision) type.scale = raw.scale;
  }
  return type;
}

// 書き出しの型。型がなければ種類から決める(1 節)
export function exportType(field) {
  const type = cleanType(field?.type, field?.kind);
  return type ?? { name: KIND_DEFAULT_TYPE[field?.kind] ?? 'text' };
}

function cleanChoices(value) {
  if (!Array.isArray(value)) return null;
  const list = [];
  for (const raw of value) {
    const text = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : clip(raw, MAX_EXAMPLE);
    if (!text || hasRecord(text) || list.includes(text)) continue;
    list.push(text);
    if (list.length >= MAX_CHOICES) break;
  }
  return list.length > 0 ? list : null;
}

const cleanDefault = (value, field) => (typeof value === 'string' && Object.hasOwn(DEFAULT_VALUES, value) && DEFAULT_VALUES[value].includes(exportType(field).name) ? value : null);

// 項目の組の一覧(重ならない組、索引)。ある項目の名前だけを残し、min より短い組と重なる組は捨てる。
// strict なら、ない項目を含む組を丸ごと捨てる(重ならない組を縮めると、元より強い決まりになるため)
function cleanSets(value, names, min, { strict = false } = {}) {
  if (!Array.isArray(value)) return [];
  const sets = [];
  const seen = new Set();
  for (const raw of value) {
    if (!Array.isArray(raw) || (strict && !raw.every((name) => names.has(name)))) continue;
    const set = [...new Set(raw.filter((name) => typeof name === 'string' && names.has(name)))];
    const id = set.join('\n');
    if (set.length < min || seen.has(id)) continue;
    seen.add(id);
    sets.push(set);
    if (sets.length >= MAX_SETS) break;
  }
  return sets;
}

// 項目を形 2 にする。足りない語は null(まだ決めていない)。番号(主キー)は必ず入り、重ならない
function modelField(raw) {
  const field = { ...raw, examples: Array.isArray(raw.examples) ? raw.examples : [], sources: Array.isArray(raw.sources) ? raw.sources : [] };
  const isKey = field.kind === 'key';
  field.required = isKey ? true : tri(raw.required);
  field.unique = isKey ? true : tri(raw.unique);
  field.choices = field.kind === 'choice' ? cleanChoices(raw.choices) : null;
  field.type = cleanType(raw.type, field.kind);
  field.default = cleanDefault(raw.default, field);
  field.physical = typeof raw.physical === 'string' ? raw.physical : null;
  return field;
}

// 項目の形 2 の語だけを取り出す(AI の返事と、作り直す前の案から引き継ぐ)
const MODEL_ATTRS = ['required', 'unique', 'choices', 'type', 'default', 'physical'];
const modelAttrs = (raw) => Object.fromEntries(MODEL_ATTRS.filter((key) => isObject(raw) && raw[key] !== undefined).map((key) => [key, raw[key]]));

// 表を形 2 にする。重ならない組のうち項目 1 つのものは、項目の unique にする
function modelEntity(raw) {
  const fields = (Array.isArray(raw.fields) ? raw.fields : []).filter(isObject).map(modelField);
  const names = new Set(fields.map((field) => field.name));
  const unique = [];
  for (const set of cleanSets(raw.unique, names, 1, { strict: true })) {
    if (set.length > 1) unique.push(set);
    else fields.find((field) => field.name === set[0]).unique = true;
  }
  return {
    ...raw,
    fields,
    owner: raw.owner === 'external' ? 'external' : 'new',
    physical: typeof raw.physical === 'string' ? raw.physical : null,
    unique,
    indexes: cleanSets(raw.indexes, names, 1),
  };
}

// 英語の名前の候補。小文字にし、使えない字を _ にする。形に合わなければ空
function physicalCandidate(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_+/, '').slice(0, MAX_PHYSICAL).replace(/_+$/, '');
  return PHYSICAL_NAME.test(text) ? text : '';
}

// 重なる名前と予約語に、_2、_3 を付ける
function freePhysical(base, taken) {
  if (!taken.has(base) && !RESERVED_NAMES.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, MAX_PHYSICAL - suffix.length).replace(/_+$/, '')}${suffix}`;
    if (!taken.has(candidate) && !RESERVED_NAMES.has(candidate)) return candidate;
  }
}

// 英語の名前を Studio が決める。順は表の並び、項目の並び。決まった順なので、同じ案からは同じ名前になる。
// 書いてある名前は整えて使う。書けなければ表は table_<順>、項目は field_<順>。番号は id、つながりの番号は <先の表>_id
function assignPhysicalNames(entities) {
  const tables = new Set();
  for (const [index, entity] of entities.entries()) {
    // 多対多の間の表は、両側の表の英語の名前をつなぐ(両側は間の表より前に並ぶので、もう決まっている)
    const sides = entity.join ? entity.fields.filter((field) => field.kind === 'link').map((field) => entities.find((item) => item.name === field.to)?.physical) : [];
    const joined = sides.length === 2 && sides.every(Boolean) ? physicalCandidate(sides.join('_')) : '';
    entity.physical = freePhysical(physicalCandidate(entity.physical) || joined || `table_${index + 1}`, tables);
    tables.add(entity.physical);
  }
  for (const entity of entities) {
    const taken = new Set();
    for (const [index, field] of entity.fields.entries()) {
      const target = field.kind === 'link' ? entities.find((item) => item.name === field.to)?.physical : null;
      const fallback = field.kind === 'key' ? 'id' : target ? physicalCandidate(`${target}_id`) || `field_${index + 1}` : `field_${index + 1}`;
      field.physical = freePhysical(physicalCandidate(field.physical) || fallback, taken);
      taken.add(field.physical);
    }
  }
  return entities;
}

const modelLink = (raw) => ({ ...raw, kind: raw.kind === 'many-to-many' ? 'many-to-many' : 'one-to-many' });

// 案を形 2 に直す(読むときの道)。形 1 の案は、必ず入るかなどを null(まだ決めていない)にし、英語の名前を Studio が決める。
// 形 2 の案はそのまま(同じ案を何度通しても変わらない)。表、項目、つながり、例、元にした欄は変えない
export function toDataModel(option) {
  if (!isObject(option)) return option;
  const entities = assignPhysicalNames((Array.isArray(option.entities) ? option.entities : []).filter(isObject).map(modelEntity));
  return { ...option, entities, links: (Array.isArray(option.links) ? option.links : []).filter(isObject).map(modelLink) };
}

// 多対多のつながりの間の表。番号と、両方のつながりの番号を Studio が付ける。どちらも必ず入り、組は重ならない
function joinEntity(name, link) {
  const fromField = linkFieldName(link.from);
  const toField = linkFieldName(link.to);
  return modelEntity({
    name,
    about: `「${link.from}」と「${link.to}」の、いくつもといくつものつながりを持つ間の表です。Studio が足しました。`,
    writer: 'Studio',
    fields: [
      { name: KEY_FIELD, kind: 'key' },
      { name: fromField, kind: 'link', to: link.from, required: true },
      { name: toField, kind: 'link', to: link.to, required: true },
    ],
    sources: [],
    unique: [[fromField, toField]],
    by: 'studio',
    join: true,
  });
}

// 架空の値が空か(必ず入るの検査で使う)
const isEmptyValue = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

// 架空のデータが、案の決まり(必ず入る、選ぶものの候補、重ならない、つながりの先)を守っているか。問題の文の一覧を返す
export function sampleDataProblems(option, sample = sampleData(option)) {
  const problems = [];
  const entities = Array.isArray(option?.entities) ? option.entities : [];
  const tables = Array.isArray(sample?.tables) ? sample.tables : [];
  const rowsOf = (name) => {
    const table = tables.find((item) => item?.name === name);
    return Array.isArray(table?.rows) ? table.rows : null;
  };
  for (const entity of entities) {
    const rows = rowsOf(entity?.name);
    if (!rows) {
      problems.push(`「${entity?.name}」の架空のデータがありません`);
      continue;
    }
    for (const field of Array.isArray(entity.fields) ? entity.fields : []) {
      const where = (row) => `「${entity.name}」の ${row + 1} 行目の「${field.name}」`;
      const keys = field.kind === 'link' ? new Set((rowsOf(field.to) ?? []).map((row) => row?.[KEY_FIELD])) : null;
      const seen = new Set();
      for (const [row, data] of rows.entries()) {
        const value = data?.[field.name];
        if (isEmptyValue(value)) {
          if (field.required === true) problems.push(`${where(row)}は必ず入る(NOT NULL)のに、架空のデータが空です`);
          continue;
        }
        if (Array.isArray(field.choices) && !field.choices.includes(String(value))) problems.push(`${where(row)}の値「${value}」が、選ぶものの候補にありません`);
        if (keys && !keys.has(value)) problems.push(`${where(row)}の値「${value}」が、つながりの先「${field.to}」の番号にありません`);
        if (field.unique === true) {
          if (seen.has(value)) problems.push(`${where(row)}の値「${value}」が重なっています(UNIQUE)`);
          seen.add(value);
        }
      }
    }
    for (const set of Array.isArray(entity.unique) ? entity.unique : []) {
      const seen = new Set();
      for (const [row, data] of rows.entries()) {
        const values = set.map((name) => data?.[name]);
        if (values.some(isEmptyValue)) continue;
        const id = JSON.stringify(values);
        if (seen.has(id)) problems.push(`「${entity.name}」の ${row + 1} 行目の「${set.join('」と「')}」の組が重なっています(UNIQUE)`);
        seen.add(id);
      }
    }
  }
  return problems;
}

// 形 2 の語の検査(dataDesignProblems から呼ぶ)。語がない(undefined)ものは、まだ決めていないと読む
function modelProblems(entities, links, names) {
  const problems = [];
  const tables = new Set();
  for (const entity of entities) {
    if (!entity?.name) continue;
    const label = `「${entity.name}」`;
    if (entity.owner !== undefined && !OWNERS.includes(entity.owner)) problems.push(`${label}の持ち主(owner)が分かりません`);
    if (entity.physical !== undefined && entity.physical !== null) {
      if (typeof entity.physical !== 'string' || !PHYSICAL_NAME.test(entity.physical)) problems.push(`${label}の英語の名前「${entity.physical}」の形が違います`);
      else if (RESERVED_NAMES.has(entity.physical)) problems.push(`${label}の英語の名前「${entity.physical}」は予約語です`);
      else if (tables.has(entity.physical)) problems.push(`${label}の英語の名前「${entity.physical}」が重なっています`);
      tables.add(entity.physical);
    }
    const fields = Array.isArray(entity.fields) ? entity.fields : [];
    const fieldNames = new Set(fields.map((field) => field?.name));
    const columns = new Set();
    for (const field of fields) {
      if (!field?.name) continue;
      const at = `${label}の項目「${field.name}」`;
      for (const key of ['required', 'unique']) {
        if (field[key] !== undefined && ![true, false, null].includes(field[key])) problems.push(`${at}の ${key} は true、false、null のどれかです`);
      }
      if (field.kind === 'key' && (field.required === false || field.unique === false)) problems.push(`${at}は番号(主キー)なので、必ず入り、重なりません`);
      if (field.choices !== undefined && field.choices !== null) {
        const ok = Array.isArray(field.choices) && field.choices.length > 0 && field.choices.every((choice) => typeof choice === 'string' && choice !== '') && new Set(field.choices).size === field.choices.length;
        if (!ok) problems.push(`${at}の選ぶものの候補の形が違います`);
        if (field.kind !== 'choice') problems.push(`${at}は選ぶものでないのに、候補があります`);
      }
      if (field.type !== undefined && field.type !== null) {
        const clean = cleanType(field.type, field.kind);
        if (!clean || !isObject(field.type) || Object.keys(clean).length !== Object.keys(field.type).length) problems.push(`${at}の型が分からないか、種類(${FIELD_KINDS[field.kind] ?? field.kind})に合いません`);
      }
      if (field.default !== undefined && field.default !== null && cleanDefault(field.default, field) !== field.default) problems.push(`${at}の既定の値「${field.default}」は使えません`);
      if (field.physical !== undefined && field.physical !== null) {
        if (typeof field.physical !== 'string' || !PHYSICAL_NAME.test(field.physical)) problems.push(`${at}の英語の名前「${field.physical}」の形が違います`);
        else if (RESERVED_NAMES.has(field.physical)) problems.push(`${at}の英語の名前「${field.physical}」は予約語です`);
        else if (columns.has(field.physical)) problems.push(`${at}の英語の名前「${field.physical}」が重なっています`);
        columns.add(field.physical);
      }
      if (field.kind === 'link' && names.has(field.to)) {
        const target = entities.find((item) => item?.name === field.to)?.fields?.find((item) => item?.kind === 'key');
        if (target && exportType(field).name !== exportType(target).name) problems.push(`${at}の型が、つながりの先「${field.to}」の番号の型と合いません`);
      }
    }
    for (const [key, word] of [['unique', '重ならない組'], ['indexes', '索引']]) {
      if (entity[key] === undefined) continue;
      const ok = Array.isArray(entity[key]) && entity[key].every((set) => Array.isArray(set) && set.length > 0 && set.every((name) => fieldNames.has(name)));
      if (!ok) problems.push(`${label}の${word}に、ない項目か空の組があります`);
    }
  }
  for (const link of links) {
    if (link?.kind !== undefined && !LINK_KINDS.includes(link.kind)) problems.push(`「${link?.from}」から「${link?.to}」へのつながりの種類が分かりません`);
    if (link?.kind !== 'many-to-many') continue;
    const through = entities.find((entity) => entity?.name === link.through);
    const fields = Array.isArray(through?.fields) ? through.fields : [];
    if (!through) problems.push(`「${link.from}」と「${link.to}」の間の表「${link.through}」がありません`);
    else if (![link.from, link.to].every((name) => fields.some((field) => field?.kind === 'link' && field.to === name))) problems.push(`間の表「${link.through}」に、両方のつながりの番号がありません`);
  }
  return problems;
}

// 名前を重ならないようにする。重なったら (2)、(3) を付ける
function uniqueName(name, taken, max = MAX_NAME) {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) {
    const suffix = `(${n})`;
    const candidate = `${name.slice(0, max - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

// 欄の文から作る名前。記録らしいもの(名前や電話番号の形)があれば、文を使わない(架空のデータに本物の記録を入れないため)
const itemName = (item) => (hasRecord(item.text) ? '' : clip(item.text, MAX_NAME)) || '聞いたこと';

// 整理の板のデータの欄。id と文だけを使う
export const dataItemsOf = (board) => (Array.isArray(board) ? board : []).filter((item) => item?.column === 'data' && typeof item.id === 'string' && typeof item.text === 'string');

// 案の中で、整理の板の項目を元にしている所(項目と、覚えておくもの)
export function citedItems(option) {
  const cited = new Set();
  for (const entity of option?.entities ?? []) {
    for (const source of entity.sources ?? []) cited.add(source);
    for (const field of entity.fields ?? []) for (const source of field.sources ?? []) cited.add(source);
  }
  return cited;
}

// 整理の板のデータの欄が、案のどこに載ったか。載っていないものは where が空
export function dataCoverage(option, board) {
  return dataItemsOf(board).map((item) => {
    const where = [];
    for (const entity of option?.entities ?? []) {
      if ((entity.sources ?? []).includes(item.id)) where.push(entity.name);
      for (const field of entity.fields ?? []) if ((field.sources ?? []).includes(item.id)) where.push(`${entity.name}の${field.name}`);
    }
    return { id: item.id, text: item.text, where };
  });
}

// 案の形の検査。問題の文の一覧を返す(空なら正しい形)。
// 覚えておくものの名前が重ならない、項目の名前が重ならない、主キーが 1 つ、つながりの先がある、外部キーがつながりと合う。
// 形 2 の語(必ず入る、重ならない、候補、型、英語の名前、索引、既定の値、多対多の間の表)も確かめる。
// sample を渡すと、架空のデータが決まりを守っているかも確かめる(必ず入るのに空なら止める)
export function dataDesignProblems(option, { sample = null } = {}) {
  const problems = [];
  const entities = Array.isArray(option?.entities) ? option.entities : [];
  if (entities.length === 0) problems.push('覚えておくものがありません');
  const names = new Set();
  for (const entity of entities) {
    if (!entity?.name) {
      problems.push('名前のない覚えておくものがあります');
      continue;
    }
    if (names.has(entity.name)) problems.push(`覚えておくもの「${entity.name}」が重なっています`);
    names.add(entity.name);
  }
  const links = Array.isArray(option?.links) ? option.links : [];
  const pairs = new Set();
  for (const link of links) {
    if (!names.has(link?.from)) problems.push(`つながりの元「${link?.from}」がありません`);
    if (!names.has(link?.to)) problems.push(`つながりの先「${link?.to}」がありません`);
    if (link?.from === link?.to) problems.push(`「${link?.from}」が自分につながっています`);
    const pair = `${link?.from}\n${link?.to}`;
    if (pairs.has(pair)) problems.push(`「${link?.from}」から「${link?.to}」へのつながりが重なっています`);
    pairs.add(pair);
  }
  for (const entity of entities) {
    const fields = Array.isArray(entity?.fields) ? entity.fields : [];
    const fieldNames = new Set();
    for (const field of fields) {
      if (!field?.name) problems.push(`「${entity.name}」に名前のない項目があります`);
      else if (fieldNames.has(field.name)) problems.push(`「${entity.name}」の項目「${field.name}」が重なっています`);
      fieldNames.add(field?.name);
      if (!Object.hasOwn(FIELD_KINDS, field?.kind)) problems.push(`「${entity.name}」の項目「${field?.name}」の種類が分かりません`);
      if (field?.kind === 'link') {
        // 1 対 多のつながりの多の側か、多対多の間の表
        const fits = (link) => (link?.kind === 'many-to-many' ? link.through === entity.name && (link.from === field.to || link.to === field.to) : link?.from === field.to && link?.to === entity.name);
        if (!names.has(field.to)) problems.push(`「${entity.name}」の項目「${field.name}」のつながりの先「${field.to}」がありません`);
        else if (!links.some(fits)) problems.push(`「${entity.name}」の項目「${field.name}」に合うつながりがありません`);
      }
    }
    if (fields.filter((field) => field?.kind === 'key').length !== 1) problems.push(`「${entity.name}」の番号(主キー)が 1 つではありません`);
    for (const link of links.filter((item) => item?.to === entity.name && item?.kind !== 'many-to-many')) {
      if (!fields.some((field) => field?.kind === 'link' && field.to === link.from)) problems.push(`「${entity.name}」に「${link.from}」へのつながりの番号がありません`);
    }
  }
  problems.push(...modelProblems(entities, links, names));
  if (sample) problems.push(...sampleDataProblems(option, sample));
  return problems;
}

// 例の文をそろえる。記録らしいもの(名前や電話番号の形)は捨てる。架空のデータだけを使うため
function cleanExamples(value) {
  if (!Array.isArray(value)) return [];
  const examples = [];
  for (const raw of value) {
    const text = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : clip(raw, MAX_EXAMPLE);
    if (!text || hasRecord(text) || examples.includes(text)) continue;
    examples.push(text);
    if (examples.length >= MAX_EXAMPLES) break;
  }
  return examples;
}

// AI が書いた英語の名前。記録らしいもの(メールアドレスや電話番号の形)は使わない。整えるのは assignPhysicalNames
const rawPhysical = (value) => (typeof value === 'string' && !hasRecord(value) ? clip(value, MAX_PHYSICAL) : null);

const knownSources = (value, known) => (Array.isArray(value) ? [...new Set(value.filter((source) => known.has(source)))] : []);

// 覚えておくものとつながりから、形の整った案を作る。番号(主キー)とつながりの番号(外部キー)を Studio が付ける。
// 重なる名前は捨て、先のないつながりは捨てる。整理の板のデータの欄で載っていないものは、「聞いたことのメモ」に足す
export function shapeDataOption({ title, detail, reason, entities: rawEntities, links: rawLinks }, board) {
  const items = dataItemsOf(board);
  const known = new Set(items.map((item) => item.id));
  const entities = [];
  const names = new Set();
  for (const raw of Array.isArray(rawEntities) ? rawEntities : []) {
    if (entities.length >= MAX_ENTITIES) break;
    const name = clip(raw?.name, MAX_NAME);
    if (!name || names.has(name) || hasRecord(name)) continue;
    names.add(name);
    const fields = [{ name: KEY_FIELD, kind: 'key', examples: [], sources: [] }];
    const fieldNames = new Set([KEY_FIELD]);
    for (const rawField of Array.isArray(raw?.fields) ? raw.fields : []) {
      if (fields.length >= MAX_FIELDS) break;
      const fieldName = clip(rawField?.name, MAX_NAME);
      if (!fieldName || fieldNames.has(fieldName) || hasRecord(fieldName)) continue;
      fieldNames.add(fieldName);
      const kind = AI_KINDS.includes(rawField?.kind) ? rawField.kind : 'text';
      fields.push({ ...modelAttrs(rawField), physical: rawPhysical(rawField?.physical), name: fieldName, kind, examples: cleanExamples(rawField?.examples), sources: knownSources(rawField?.sources, known) });
    }
    const sets = (value) => (Array.isArray(value) ? value.map((set) => (Array.isArray(set) ? set.map((item) => clip(item, MAX_NAME)) : set)) : value);
    entities.push({ name, about: clip(raw?.about, MAX_ABOUT), writer: clip(raw?.writer, MAX_WRITER), fields, sources: knownSources(raw?.sources, known), owner: raw?.owner, physical: rawPhysical(raw?.physical), unique: sets(raw?.unique), indexes: sets(raw?.indexes) });
  }
  const links = [];
  for (const raw of Array.isArray(rawLinks) ? rawLinks : []) {
    if (links.length >= MAX_LINKS) break;
    const from = clip(raw?.from, MAX_NAME);
    const to = clip(raw?.to, MAX_NAME);
    const kind = raw?.kind === 'many-to-many' ? 'many-to-many' : 'one-to-many';
    // つながりの先がないもの、自分へのつながり、重なるつながりは捨てる。多対多は向きを問わず重なりを見る
    const same = (link) => (link.from === from && link.to === to) || ((kind === 'many-to-many' || link.kind === 'many-to-many') && link.from === to && link.to === from);
    if (!names.has(from) || !names.has(to) || from === to || links.some(same)) continue;
    links.push({ from, to, label: clip(raw?.label, MAX_LABEL) || 'つながる', kind });
  }
  // 多対多は、Studio が間の表を足す(主キーと外部キーを Studio が付けるのと同じ考え)。名前は「元と先」
  const joins = [];
  for (const link of links.filter((item) => item.kind === 'many-to-many')) {
    link.through = uniqueName(clip(`${link.from}と${link.to}`, MAX_NAME), names);
    names.add(link.through);
    joins.push(joinEntity(link.through, link));
  }
  // つながりの先(多の側)に、元の番号の項目を足す。同じ名前の項目があれば、それを外部キーにする
  for (const link of links.filter((item) => item.kind === 'one-to-many')) {
    const entity = entities.find((item) => item.name === link.to);
    // 切らずに付ける(切ると、架空のデータのつながりの印と名前が合わなくなる)
    const fieldName = linkFieldName(link.from);
    const at = entity.fields.findIndex((field) => field.name === fieldName);
    // 名前は「〜の番号」なので、主キー(番号)とは重ならない
    const linkField = { ...(at === -1 ? {} : modelAttrs(entity.fields[at])), name: fieldName, kind: 'link', to: link.from, examples: [], sources: at === -1 ? [] : entity.fields[at].sources };
    if (at === -1) entity.fields.splice(1, 0, linkField);
    else entity.fields[at] = linkField;
  }
  entities.push(...joins);
  // 載っていない整理の板のデータの欄を、メモに足す。どの欄も、どこかに載るように
  const added = [];
  if (entities.length > 0) {
    const cited = citedItems({ entities });
    const missing = items.filter((item) => !cited.has(item.id));
    if (missing.length > 0) {
      const note = { name: uniqueName(NOTE_ENTITY, names), about: '案に載っていなかった、整理の板のデータの欄です。Studio が足しました。', writer: '人', fields: [{ name: KEY_FIELD, kind: 'key', examples: [], sources: [] }], sources: [], by: 'studio' };
      entities.push(note);
      const taken = new Set(note.fields.map((field) => field.name));
      for (const item of missing) {
        const name = uniqueName(itemName(item), taken);
        taken.add(name);
        note.fields.push({ name, kind: 'text', examples: [], sources: [item.id], by: 'studio' });
        added.push(item.id);
      }
    }
  }
  return {
    title: clip(title, MAX_TITLE),
    detail: clip(detail, MAX_DETAIL) || `覚えておくもの ${entities.length} つ、つながり ${links.length} つ`,
    reason: clip(reason, MAX_REASON),
    // 形 2 の語を足し、英語の名前を Studio が決める
    entities: assignPhysicalNames(entities.map(modelEntity)),
    links,
    added,
  };
}

// 前に選んだ案を、今の整理の板で整え直す(「案を作り直す」のとき)。Studio が付けた番号、つながりの番号、メモを外してから整える。
// 案を作った後に板に足した欄が、選んだ案にも載るように
export function reshapeDataOption(option, board) {
  const entities = (option?.entities ?? [])
    .filter((entity) => entity.by !== 'studio')
    .map((entity) => ({ ...entity, fields: entity.fields.filter((field) => AI_KINDS.includes(field.kind) && field.by !== 'studio') }));
  const shaped = shapeDataOption({ ...option, entities }, board);
  // Studio が付け直した番号、つながりの番号、間の表、メモにも、前に決めた形 2 の語(必ず入る、型、英語の名前など)を引き継ぐ
  for (const entity of shaped.entities) {
    const before = (option?.entities ?? []).find((item) => item?.name === entity.name);
    if (!before) continue;
    if (entity.by === 'studio') Object.assign(entity, modelEntity({ ...entity, physical: before.physical, indexes: before.indexes }));
    entity.fields = entity.fields.map((field) => {
      if (!(field.kind === 'key' || field.kind === 'link' || field.by === 'studio')) return field;
      const old = (before.fields ?? []).find((item) => item?.name === field.name && item?.kind === field.kind);
      return old ? modelField({ ...field, ...modelAttrs(old) }) : field;
    });
  }
  assignPhysicalNames(shaped.entities);
  return { ...option, ...shaped };
}

// AI の案を検査する。使える案が 2 つそろわなければ null(決まった案を使う)
export function aiDataOptions(raw, board) {
  const given = (Array.isArray(raw?.options) ? raw.options : []).map((option) => (isObject(option) ? option : null));
  const all = given.map((option) => (option ? shapeDataOption(option, board) : null));
  const textsOf = (option) => [
    option.title, option.detail, option.reason,
    // 形 2 の語のうち文のもの(選ぶものの候補、英語の名前)も確かめる
    ...option.entities.flatMap((entity) => [entity.name, entity.about, entity.writer, entity.physical, ...entity.fields.flatMap((field) => [field.name, field.physical, ...field.examples, ...(field.choices ?? [])])]),
    ...option.links.map((link) => link.label),
  ];
  // 英語の名前と候補は、Studio が整えると元の文が消えることがある(英語の名前は英字だけにする)。AI が書いたままの文も確かめる
  const strings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : typeof value === 'string' ? [value] : []);
  const rawTextsOf = (option) => (Array.isArray(option.entities) ? option.entities : []).filter(isObject).flatMap((entity) => [
    ...strings(entity.physical),
    ...(Array.isArray(entity.fields) ? entity.fields : []).filter(isObject).flatMap((field) => [...strings(field.physical), ...strings(field.choices)]),
  ]);
  const usable = (option, index) => option && option.title && option.entities.length > 0 && !isBanned(...textsOf(option), ...rawTextsOf(given[index])) && dataDesignProblems(option, { sample: sampleData(option) }).length === 0;
  const list = all.filter(usable).slice(0, 3);
  if (list.length < 2) return null;
  const wanted = all[raw.recommended];
  return { options: list, recommended: Math.max(0, list.indexOf(wanted)) };
}

// Studio の決まった案。AI を使わないときと、AI の返事を使えないときに出す。整理の板のデータの欄を、どの案にも全部載せる
export function fixedDataOptions(board) {
  const items = dataItemsOf(board);
  const people = (Array.isArray(board) ? board : []).filter((item) => item?.column === 'user').map((item) => item.text);
  // 形 2 の語(必ず入る、選ぶものの候補、英語の名前)も決まった値で書く。決められないもの(重ならないなど)は書かない(まだ決めていない)
  const record = { name: '相談の記録', about: '話しかけられた 1 回ごとの記録です。', writer: 'AI が会話の中で書く', physical: 'consultations' };
  const recordFields = [
    { name: '受けた日', kind: 'date', required: true, physical: 'received_on' },
    { name: '用件', kind: 'text', examples: ['問い合わせ', '申し込み', 'そのほか'], physical: 'subject' },
  ];
  // 欄の文を項目にする。名前は欄の文を短くしたもの
  const itemFields = (taken) => items.map((item, at) => {
    const name = uniqueName(itemName(item), taken);
    taken.add(name);
    return { name, kind: 'text', sources: [item.id], physical: `item_${at + 1}` };
  });
  if (items.length === 0) {
    return [
      shapeDataOption({
        title: '相談の記録だけ',
        reason: '整理の板にデータの欄がないので、話しかけられたことだけを覚えます。いちばん小さく始められます。',
        entities: [{ ...record, fields: [...recordFields, { name: '答えたこと', kind: 'text', physical: 'answer' }, { name: '人に渡したか', kind: 'choice', examples: ['渡した', '渡していない'], choices: ['渡した', '渡していない'], physical: 'handed_over' }] }],
        links: [],
      }, board),
      shapeDataOption({
        title: '相談の記録と、よくある問いと答え',
        reason: '答えの元を別に持つので、同じ問いに同じ答えを返せます。覚えるものは 2 つに増えます。',
        entities: [
          { name: 'よくある問いと答え', about: '答えの元にする、決まった問いと答えです。', writer: '人が前もって書く', physical: 'faqs', fields: [{ name: '問い', kind: 'text', required: true, physical: 'question' }, { name: '答え', kind: 'text', required: true, physical: 'answer' }] },
          { ...record, fields: recordFields },
        ],
        links: [{ from: 'よくある問いと答え', to: '相談の記録', label: '答えに使う' }],
      }, board),
    ];
  }
  // 欄を 1 つずつ覚えておくものにする。相談の記録からつなぐ(1 つの相談で、いくつも書く)
  const taken = new Set([record.name, NOTE_ENTITY]);
  const split = items.map((item, at) => {
    const name = uniqueName(itemName(item), taken);
    taken.add(name);
    return { name, about: hasRecord(item.text) ? '整理の板のデータの欄です。' : `整理の板の「${clip(item.text, 60)}」です。`, writer: 'AI が会話の中で書く', sources: [item.id], physical: `item_${at + 1}`, fields: [{ name: '中身', kind: 'text', sources: [item.id], physical: 'content' }] };
  });
  const options = [
    shapeDataOption({
      title: '聞いたデータごとに分ける',
      reason: '整理の板のデータの欄を、1 つずつ覚えておくものにします。つながりが見えやすくなります。表の数は増えます。',
      entities: [{ ...record, fields: recordFields }, ...split],
      links: split.map((entity) => ({ from: record.name, to: entity.name, label: '会話の中で書く' })),
    }, board),
    shapeDataOption({
      title: '1 つの表にまとめる',
      reason: '表が 1 つなので、いちばん簡単です。同じことを何度も書くことがあります。',
      entities: [{ ...record, fields: [...recordFields, ...itemFields(new Set([KEY_FIELD, ...recordFields.map((field) => field.name)]))] }],
      links: [],
    }, board),
  ];
  if (people.length > 0) {
    options.push(shapeDataOption({
      title: '使う人ごとにまとめる',
      reason: '整理の板の使う人を覚えておくものにします。同じ人の相談を並べて見られます。人の名前は架空のものだけを使います。',
      entities: [
        { name: '使う人', about: `整理の板の使う人(${clip(people.slice(0, 2).join('、'), 60)})です。`, writer: '人が前もって書く', physical: 'people', fields: [{ name: '呼び名', kind: 'text', examples: ['架空の人 A', '架空の人 B', '架空の人 C'], physical: 'nickname' }, { name: '種類', kind: 'choice', examples: people.slice(0, 3).map((text) => clip(text, MAX_EXAMPLE)), physical: 'category' }] },
        { ...record, fields: [...recordFields, ...itemFields(new Set([KEY_FIELD, ...recordFields.map((field) => field.name), linkFieldName('使う人')]))] },
      ],
      links: [{ from: '使う人', to: '相談の記録', label: '相談する' }],
    }, board));
  }
  return options;
}

// 架空の値。例があれば順に使い、なければ決まった形の文にする
function sampleValue(field, row, entityIndex, keysOf) {
  const n = row + 1;
  if (field.kind === 'key') return (entityIndex + 1) * 1000 + n;
  if (field.kind === 'link') {
    const keys = keysOf(field.to);
    return keys.length > 0 ? keys[row % keys.length] : null;
  }
  const examples = field.examples ?? [];
  if (field.kind === 'number') {
    const numbers = examples.map(Number).filter(Number.isFinite);
    return numbers.length > 0 ? numbers[row % numbers.length] : n;
  }
  // 選ぶものの候補があれば、その中から選ぶ
  if (Array.isArray(field.choices) && field.choices.length > 0) return field.choices[row % field.choices.length];
  if (examples.length > 0) return examples[row % examples.length];
  if (field.kind === 'date') return `2030-01-${String(n).padStart(2, '0')}`;
  if (field.kind === 'choice') return n % 2 === 1 ? 'はい' : 'いいえ';
  return `${field.name}の例 ${n}(架空)`;
}

// 重ならない(unique)の項目で、前の行と重なった値の代わり。選ぶものは使っていない候補、なければ空(必ず入るなら空にせず、検査で止める)。
// ほかは決まった形の値を、使っていないものが出るまで進める
function freshValue(field, row, used) {
  if (Array.isArray(field.choices) && field.choices.length > 0) {
    const free = field.choices.find((choice) => !used.has(choice));
    return free ?? (field.required === true ? field.choices[row % field.choices.length] : null);
  }
  for (let n = row + 1; ; n += 1) {
    const value = field.kind === 'number' ? n
      : field.kind === 'date' ? `2030-01-${String(n).padStart(2, '0')}`
        : `${field.name}の例 ${n}(架空)`;
    if (!used.has(value)) return value;
  }
}

// 項目 1 つの、表の全部の行の架空の値。選ぶものの候補があればその中から選び、必ず入るなら空にしない(例か決まった形の値で埋まる)。
// 重ならない(unique)なら、前の行と重なる値を Studio が替える
function sampleColumn(field, entityIndex, keysOf) {
  const values = Array.from({ length: SAMPLE_ROWS }, (_, row) => sampleValue(field, row, entityIndex, keysOf));
  if (field.unique !== true || field.kind === 'key' || field.kind === 'link') return values;
  const used = new Set();
  return values.map((value, row) => {
    const next = isEmptyValue(value) || used.has(value) ? freshValue(field, row, used) : value;
    if (!isEmptyValue(next)) used.add(next);
    return next;
  });
}

// 表の重ならない組(entity.unique、項目 2 つ以上)を、架空のデータでも守る。前の行と組が重なった行は、
// 組の中の項目 1 つの値を替える。替えるのは、番号とつながりでない項目で、選ぶものの候補がないものを先にする
// (その列で使っていない値にするので、組は必ず重ならなくなる)。候補しかなければ、組が重ならない候補を選ぶ。
// 替えられないとき(組がつながりだけなど)はそのままにし、検査で止める
function keepSetsUnique(entity, columns) {
  const at = (name) => entity.fields.findIndex((field) => field.name === name);
  for (const set of Array.isArray(entity.unique) ? entity.unique : []) {
    const places = set.map(at);
    if (places.some((place) => place === -1)) continue;
    const comboOf = (row) => places.map((place) => columns[place][row]);
    const changeable = places
      .filter((place) => !['key', 'link'].includes(entity.fields[place].kind))
      .sort((a, b) => Number(Array.isArray(entity.fields[a].choices)) - Number(Array.isArray(entity.fields[b].choices)));
    const seen = new Set();
    for (let row = 0; row < SAMPLE_ROWS; row += 1) {
      if (comboOf(row).some(isEmptyValue)) continue;
      if (seen.has(JSON.stringify(comboOf(row)))) {
        for (const place of changeable) {
          const field = entity.fields[place];
          const before = columns[place][row];
          if (Array.isArray(field.choices) && field.choices.length > 0) {
            const used = field.unique === true ? new Set(columns[place].filter((_, other) => other !== row)) : new Set();
            const choice = field.choices.find((item) => !used.has(item) && (columns[place][row] = item, !seen.has(JSON.stringify(comboOf(row)))));
            if (choice !== undefined) break;
            columns[place][row] = before;
          } else {
            columns[place][row] = freshValue(field, row, new Set(columns[place]));
            break;
          }
        }
      }
      if (!comboOf(row).some(isEmptyValue)) seen.add(JSON.stringify(comboOf(row)));
    }
  }
}

// 選んだ案から、試作品の架空のデータを作る。表ごとに SAMPLE_ROWS 行。つながりの番号は、つながりの元の番号を指す
export function sampleData(option) {
  const entities = option?.entities ?? [];
  const keysOf = (name) => {
    const index = entities.findIndex((entity) => entity.name === name);
    return index === -1 ? [] : Array.from({ length: SAMPLE_ROWS }, (_, row) => (index + 1) * 1000 + row + 1);
  };
  return {
    formatVersion: 1,
    note: '架空のデータです。Studio が設計の案から作りました。実在の人、会社、場所とは関係ありません。',
    design: option?.title ?? '',
    tables: entities.map((entity, index) => ({
      name: entity.name,
      about: entity.about,
      key: KEY_FIELD,
      columns: entity.fields.map((field) => field.name),
      rows: (() => {
        const columns = entity.fields.map((field) => sampleColumn(field, index, keysOf));
        keepSetsUnique(entity, columns);
        return Array.from({ length: SAMPLE_ROWS }, (_, row) => Object.fromEntries(entity.fields.map((field, at) => [field.name, columns[at][row]])));
      })(),
    })),
    // 多対多のつながりは、間の表(through)で持つ。1 対 多は形 1 と同じ形
    links: (option?.links ?? []).map((link) => (link.kind === 'many-to-many' ? { from: link.from, to: link.to, label: link.label, kind: link.kind, through: link.through } : { from: link.from, to: link.to, label: link.label, field: entities.find((entity) => entity.name === link.to)?.fields.find((field) => field.kind === 'link' && field.to === link.from)?.name ?? linkFieldName(link.from) })),
  };
}

// 依頼に入れるデータ設計の上限(文字)。依頼の全体は 4000 文字までで、後ろの場面の決まりの文を押し出さないように
export const MAX_DATA_REQUEST = 1200;

// 作る AI への依頼に入れる行(design.js の designRequest)。written は、Studio が架空のデータを書けたか(持ち主が直したファイルは書き換えない)
export function dataRequestLines(option, { written = true } = {}) {
  if (!option) return [];
  const lines = [
    `データ: ${option.title}`,
    written
      ? `架空のデータは ${DATA_FILE} に Studio が書きました。試作品の画面は、このデータを読んで描いてください。中身は変えないでください。prototype.json の data に、このファイルを書いてください。`
      : `${DATA_FILE} は持ち主が直したので、Studio は書き換えていません。選んだ案の表と項目は次のとおりです。`,
  ];
  const details = [
    ...option.entities.map((entity) => `- ${entity.name}: ${entity.fields.map((field) => field.name).join('、')}`.slice(0, 200)),
    ...option.links.map((link) => (link.kind === 'many-to-many'
      ? `- つながり: いくつもの${link.from}と、いくつもの${link.to}(${link.label}。間の表は${link.through})`
      : `- つながり: 1 つの${link.from}に、いくつもの${link.to}(${link.label})`).slice(0, 120)),
  ];
  let used = lines.join('\n').length;
  for (const [index, line] of details.entries()) {
    if (used + line.length + 1 > MAX_DATA_REQUEST) {
      lines.push(`- ほか ${details.length - index} 行(全部は ${DATA_FILE} にあります)`);
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines;
}
