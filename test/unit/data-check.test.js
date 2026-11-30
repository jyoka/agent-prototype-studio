import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CONSTRAINT_GATE_LABEL, checkAppData, checkConstraints, loadSqlite } from '../../src/server/data-check.js';
import { sampleData, shapeDataOption, toDataModel } from '../../src/server/data-design.js';

// 制約を node:sqlite で確かめる(docs/design/data-platform.md のカード D4)。題材と行はすべて架空。AI は呼ばない

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'data-export');
const readModel = async () => toDataModel(JSON.parse(await fs.readFile(path.join(FIXTURES, 'model.json'), 'utf8')));
const sqlite = await loadSqlite();
const rowsOf = (sample, name) => sample.tables.find((table) => table.name === name).rows;
const brief = (result) => result.violations.map((v) => [v.table, v.row, v.constraint, v.fields.join('+')]);

test('Studio が作った架空のデータは、制約を通る(表ごとに行の数を返す)', async () => {
  const model = await readModel();
  const result = checkConstraints(model, sampleData(model), { sqlite });
  assert.equal(result.status, 'passed', JSON.stringify(result.violations));
  assert.equal(result.label, CONSTRAINT_GATE_LABEL);
  assert.equal(result.engine, 'node:sqlite');
  assert.match(result.sqliteVersion, /^3\.\d+\.\d+$/);
  // 外の表(会員の台帳)は作らないので、入れない
  assert.deepEqual(result.tables.map((table) => [table.name, table.rows, table.inserted]), [['申し込み', 3, 3], ['受講する人', 3, 3], ['講座', 3, 3], ['講座と受講する人', 3, 3]]);
  assert.deepEqual(result.violations, []);
});

test('制約に合わない架空のデータは、表、行、制約の種類、項目を出す(必ず入る、重ならない、選ぶもの、つながり、型、長さ)', async () => {
  const model = await readModel();
  const sample = sampleData(model);
  rowsOf(sample, '申し込み')[0]['状態'] = '保留';
  rowsOf(sample, '申し込み')[1]['受講する人の番号'] = 9999;
  rowsOf(sample, '受講する人')[1]['受講の券'] = rowsOf(sample, '受講する人')[0]['受講の券'];
  rowsOf(sample, '受講する人')[2]['呼び名'] = '  ';
  rowsOf(sample, '講座')[0]['定員'] = 'たくさん';
  rowsOf(sample, '講座')[1]['題'] = rowsOf(sample, '講座')[2]['題'];
  rowsOf(sample, '講座')[1]['開く日'] = rowsOf(sample, '講座')[2]['開く日'];
  rowsOf(sample, '講座と受講する人')[2]['番号'] = rowsOf(sample, '講座と受講する人')[0]['番号'];
  rowsOf(sample, '受講する人')[0]['受講の券'] = '十三文字を超える長い受講の券';
  const result = checkConstraints(model, sample, { sqlite });
  assert.equal(result.status, 'failed');
  // 止まった行を指すつながりも、先がないので出る(先の行が止まったことを文に付ける)
  assert.deepEqual(brief(result), [
    ['申し込み', 1, 'choices', '状態'],
    ['申し込み', 2, 'link', '受講する人の番号'],
    ['申し込み', 3, 'link', '受講する人の番号'],
    ['受講する人', 1, 'length', '受講の券'],
    ['受講する人', 3, 'required', '呼び名'],
    ['講座', 1, 'type', '定員'],
    ['講座', 3, 'unique', '題+開く日'],
    ['講座と受講する人', 1, 'link', '受講する人の番号'],
    ['講座と受講する人', 1, 'link', '講座の番号'],
    ['講座と受講する人', 3, 'unique', '番号'],
  ]);
  assert.doesNotMatch(result.violations[1].message, /先の行/);
  assert.match(result.violations[2].message, /。先の行は制約で止まり、入っていません$/);
  const message = (constraint) => result.violations.find((v) => v.constraint === constraint).message;
  assert.equal(message('choices'), '「申し込み」の 1 行目の「状態」の値「保留」が、選ぶものの候補にありません(CHECK)');
  assert.equal(message('link'), '「申し込み」の 2 行目の「受講する人の番号」の値「9999」が、つながりの先「受講する人」の番号にありません(外部キー)');
  assert.equal(message('required'), '「受講する人」の 3 行目の「呼び名」は必ず入る(NOT NULL)のに、空です');
  assert.equal(message('type'), '「講座」の 1 行目の「定員」の値「たくさん」が、型(整数)に合いません');
  assert.equal(message('length'), '「受講する人」の 1 行目の「受講の券」の値が、長さ(12 文字まで)を超えています(CHECK)');
  assert.equal(result.violations.find((v) => v.table === '講座' && v.constraint === 'unique').message, '「講座」の 3 行目の「題」と「開く日」の組が、前の行と重なっています(UNIQUE)');
  assert.equal(result.violations.at(-1).message, '「講座と受講する人」の 3 行目の番号「5001」が、前の行と重なっています(主キー)');
  for (const violation of result.violations) assert.match(violation.label, /\S/);
});

test('重ならない項目 1 つ、先の行が止まったためのつながり、番号の空と型の違い、ない表も出す', async () => {
  const model = await readModel();
  const sample = sampleData(model);
  // 受講の券は重ならない(UNIQUE)。2 行目は止まり、2 行目を指す申し込みの 2 行目は先がなくなる
  rowsOf(sample, '受講する人')[1]['受講の券'] = rowsOf(sample, '受講する人')[0]['受講の券'];
  rowsOf(sample, '講座')[0]['番号'] = null;
  rowsOf(sample, '講座')[1]['番号'] = 'さん';
  sample.tables = sample.tables.filter((table) => table.name !== '講座と受講する人');
  const result = checkConstraints(model, sample, { sqlite });
  assert.deepEqual(brief(result), [
    ['申し込み', 2, 'link', '受講する人の番号'],
    ['受講する人', 2, 'unique', '受講の券'],
    ['講座', 1, 'required', '番号'],
    ['講座', 2, 'type', '番号'],
    ['講座と受講する人', null, 'seed', ''],
  ]);
  assert.match(result.violations[0].message, /先の行は制約で止まり、入っていません$/);
  assert.match(result.violations[1].message, /^「受講する人」の 2 行目の「受講の券」の値「.+」が、前の行と重なっています\(UNIQUE\)$/);
  assert.equal(result.violations.at(-1).message, '「講座と受講する人」の架空のデータがありません');
});

test('架空のデータだけを入れる: 記録らしい値の行と、項目と値の組でない行は入れずに出す', async () => {
  const model = await readModel();
  const sample = sampleData(model);
  rowsOf(sample, '受講する人')[0]['呼び名'] = '090-1234-5678';
  rowsOf(sample, '受講する人')[1] = ['番号', 2002];
  const result = checkConstraints(model, sample, { sqlite });
  const learners = result.violations.filter((v) => v.table === '受講する人');
  assert.deepEqual(learners.map((v) => [v.row, v.constraint]), [[1, 'record'], [2, 'seed']]);
  assert.match(learners[0].message, /記録らしい値\(電話番号\)があるので、入れませんでした/);
  assert.ok(!JSON.stringify(result).includes('090-1234-5678'), '記録らしい値は結果に残さない');
  assert.deepEqual(result.tables.find((table) => table.name === '受講する人'), { name: '受講する人', physical: 'learners', rows: 3, inserted: 1 });
});

test('案の形に問題があれば流さない。node:sqlite がなければ unavailable を返す', async () => {
  const model = await readModel();
  const broken = { ...model, entities: model.entities.map((entity, index) => (index === 0 ? { ...entity, fields: entity.fields.filter((field) => field.kind !== 'key') } : entity)) };
  const skipped = checkConstraints(broken, sampleData(model), { sqlite });
  assert.equal(skipped.status, 'skipped');
  assert.match(skipped.reason, /^案の形に問題があるので、流していません/);
  const unavailable = checkConstraints(model, sampleData(model), { sqlite: null });
  assert.equal(unavailable.status, 'unavailable');
  assert.match(unavailable.reason, /22\.13/);
});

test('名前と値に SQL を入れても、文にならない。値はプレースホルダーで入り、表は消えない', async () => {
  const hostile = shapeDataOption({ title: "架空'); DROP TABLE x; --", entities: [
    { name: "店'); DROP TABLE shops; --", physical: 'shops"; DROP TABLE shops; --', fields: [
      { name: "名前\"); DROP TABLE shops; --", kind: 'text', physical: 'name' },
      { name: '状態', kind: 'choice', physical: 'set', choices: ["a'); DROP TABLE shops; --", 'b"c'] },
    ] },
    { name: '品', physical: 'items', fields: [{ name: '題', kind: 'text', physical: 'add', required: true }] },
  ], links: [{ from: "店'); DROP TABLE shops; --", to: '品', label: '置く' }] }, []);
  const sample = sampleData(hostile);
  const shopName = hostile.entities[0].name;
  const choice = hostile.entities[0].fields.find((field) => field.kind === 'choice').name;
  rowsOf(sample, shopName)[0][choice] = "x'); DROP TABLE items; --";
  rowsOf(sample, shopName)[1][choice] = "a'); DROP TABLE shops; --";
  rowsOf(sample, '品')[0]['題'] = "'); DELETE FROM items; --";
  const result = checkConstraints(hostile, sample, { sqlite });
  // 候補にない値だけが止まる(その行を指す品の 1 行目は、先がない)。候補の値(引用符入り)は通り、ほかの行は全部入る(表は消えていない)
  assert.deepEqual(brief(result), [[shopName, 1, 'choices', '状態'], ['品', 1, 'link', `${shopName}の番号`]]);
  assert.equal(result.violations[0].value, "x'); DROP TABLE items; --");
  assert.deepEqual(result.tables.map((table) => [table.physical, table.inserted]), [['shops_drop_table_shops', 2], ['items', 3]]);
});

test('DB のファイルを作らない(作業のフォルダーと app/ に何も増えない)', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-data-check-'));
  const cwd = process.cwd();
  t.after(async () => {
    process.chdir(cwd);
    await fs.rm(dir, { recursive: true, force: true });
  });
  const app = path.join(dir, 'app');
  await fs.mkdir(path.join(app, 'data'), { recursive: true });
  const model = await readModel();
  await fs.writeFile(path.join(app, 'data', 'design-data.json'), JSON.stringify(sampleData(model)));
  process.chdir(dir);
  const list = async () => (await fs.readdir(dir, { recursive: true })).sort();
  const before = await list();
  const result = await checkAppData(app, model);
  assert.equal(result.status, 'passed');
  assert.deepEqual(result.sources.map((source) => source.files), [['app/data/design-data.json']]);
  assert.deepEqual(await list(), before);
  const tmp = await fs.readdir(os.tmpdir());
  assert.ok(!tmp.some((name) => /^(?:sqlite|etilqs)_/.test(name)), 'SQLite の一時ファイルもない');
});
