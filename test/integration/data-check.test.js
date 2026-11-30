import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../src/server/config.js';
import { describeDataDesign, readBoard } from '../../src/server/closing.js';
import { checkAppData } from '../../src/server/data-check.js';
import { sampleData, toDataModel } from '../../src/server/data-design.js';
import { startStudio } from '../../src/server/index.js';
import { projectPaths } from '../../src/server/projects.js';

// 制約を node:sqlite で確かめる(docs/design/data-platform.md のカード D4)。Studio の中の道(設計の案内、会の終わり)と、
// 試作品の app/ の架空のデータの読み方を確かめる。偽接続(STUDIO_AGENT=fake)だけで、実モデルは呼ばない。題材はすべて架空

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'data-export');

async function boot(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-data-check-'));
  const env = { PATH: process.env.PATH, HOME: home, STUDIO_AGENT: 'fake' };
  const studio = await startStudio(loadConfig({ ...env, STUDIO_HOME: home, STUDIO_PORT: '0', STUDIO_PREVIEW_PORT: '0', STUDIO_NO_OPEN: '1' }), { env });
  t.after(async () => {
    await studio.close();
    await fs.rm(home, { recursive: true, force: true });
  });
  return { studio, home };
}

const stepOf = (view, id) => view.steps.find((step) => step.id === id);
const chosenData = (view) => {
  const step = stepOf(view, 'data');
  return step.options.find((option) => option.id === step.chosen);
};
const brief = (constraints) => constraints.violations.map((v) => [v.table, v.row, v.constraint, v.fields.join('+')]);

// DB のファイル(SQLite の本体、journal、wal)が、どこにもできていないか
async function dbFiles(dir) {
  return (await fs.readdir(dir, { recursive: true })).filter((name) => /\.(?:db|sqlite3?)$|-journal$|-wal$|-shm$/.test(name));
}

test('設計の案内: 選んだデータの案に、架空のデータを制約に通した結果が付く。app/ の架空のデータを直すと、止まった所が出る', async (t) => {
  const { studio, home } = await boot(t);
  const id = await studio.intents.createProject({ sentence: '架空の 1 文', guide: 'fixed' });
  await studio.organizes.addItem(id, { column: 'data', text: '架空の注文の中身' });
  await studio.organizes.addItem(id, { column: 'data', text: '架空の受け取りの日' });
  let view = await studio.designs.start(id, { guide: 'fixed' });
  // 選ぶ前は確かめない
  assert.ok(stepOf(view, 'data').options.every((option) => option.constraints === null));
  view = await studio.designs.choose(id, { step: 'data', option: stepOf(view, 'data').options[0].id });

  let constraints = chosenData(view).constraints;
  assert.equal(constraints.status, 'passed', JSON.stringify(constraints));
  assert.equal(constraints.label, '架空のデータが制約を通った');
  assert.match(constraints.summary, /^架空のデータが制約を通った\(SQLite で、表 3、行 9\)$/);
  assert.deepEqual(constraints.sources.map((source) => source.files), [['app/data/design-data.json']]);
  assert.ok(stepOf(view, 'data').options.filter((option) => option.id !== stepOf(view, 'data').chosen).every((option) => option.constraints === null));

  // 持ち主か作る AI が、架空のデータを直した(必ず入るのに空、先のないつながり、重なる番号)
  const file = path.join(home, 'projects', id, 'app', 'data', 'design-data.json');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  const [records, orders, pickups] = data.tables;
  records.rows[1]['受けた日'] = '';
  orders.rows[0][orders.columns[1]] = 9999;
  pickups.rows[2]['番号'] = pickups.rows[0]['番号'];
  await fs.writeFile(file, JSON.stringify(data));

  constraints = chosenData(await studio.designs.view(id)).constraints;
  assert.equal(constraints.status, 'failed');
  assert.deepEqual(brief(constraints), [
    [records.name, 2, 'required', '受けた日'],
    [orders.name, 1, 'link', orders.columns[1]],
    [orders.name, 2, 'link', orders.columns[1]],
    [pickups.name, 2, 'link', pickups.columns[1]],
    [pickups.name, 3, 'unique', '番号'],
  ]);
  assert.match(constraints.summary, /^架空のデータが制約を通らなかった\(5 か所\)$/);
  assert.deepEqual(constraints.violations[0].files, ['app/data/design-data.json']);
  assert.equal(constraints.violations[0].label, '必ず入る(NOT NULL)');

  // 会の終わりのデータ設計(会の終わりの画面と引き継ぎが読む道)にも同じ結果が載る。共有の場の写しでは確かめない
  const paths = projectPaths(home, id);
  const dataDesign = await describeDataDesign(paths, await readBoard(paths));
  assert.deepEqual(brief(dataDesign.constraints), brief(constraints));
  assert.equal((await describeDataDesign(paths, await readBoard(paths), { check: false })).constraints, null);
  assert.deepEqual(await dbFiles(home), []);
});

test('app/ の架空のデータ: 画面とツールのファイルが違えば組ごとに流す。app/ の外を指すリンクは読まない', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-data-check-app-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const app = path.join(dir, 'app');
  await fs.mkdir(path.join(app, 'data'), { recursive: true });
  const model = toDataModel(JSON.parse(await fs.readFile(path.join(FIXTURES, 'model.json'), 'utf8')));
  const sample = sampleData(model);
  await fs.writeFile(path.join(app, 'data', 'design-data.json'), JSON.stringify(sample));
  // ツールが読む表ごとのファイル(案の表の順、1 から)。申し込みの 2 行目だけ、候補にない状態にする
  for (const [index, table] of sample.tables.entries()) {
    const rows = structuredClone(table.rows);
    if (table.name === '申し込み') rows[1]['状態'] = '保留';
    await fs.writeFile(path.join(app, 'data', `design-table-${index + 1}.json`), JSON.stringify(rows));
  }
  let result = await checkAppData(app, model);
  assert.equal(result.status, 'failed');
  assert.deepEqual(result.sources.map((source) => [source.label, source.status, source.files.length]), [['画面が読む架空のデータ', 'passed', 1], ['ツールが読む表のデータ', 'failed', 5]]);
  assert.deepEqual(brief(result), [['申し込み', 2, 'choices', '状態']]);
  assert.equal(result.violations[0].files[0], 'app/data/design-table-1.json');
  assert.equal(result.violations[0].message, '「申し込み」の 2 行目の「状態」の値「保留」が、選ぶものの候補にありません(CHECK)');

  // 2 つが同じなら 1 つの組
  await fs.writeFile(path.join(app, 'data', 'design-table-1.json'), JSON.stringify(sample.tables[0].rows));
  result = await checkAppData(app, model);
  assert.equal(result.status, 'passed');
  assert.deepEqual(result.sources.map((source) => source.label), ['画面とツールが読む架空のデータ']);

  // data/ が app/ の外を指すリンクなら、読まずに止める(外のファイルの中身は使わない)
  const outside = path.join(dir, 'outside');
  await fs.rename(path.join(app, 'data'), outside);
  await fs.symlink(outside, path.join(app, 'data'), 'dir');
  result = await checkAppData(app, model);
  assert.equal(result.status, 'failed');
  assert.match(result.summary, /app\/data\/design-data\.json を読めませんでした\(ふつうのファイルでないか、大きすぎる\)/);
  assert.deepEqual(await dbFiles(dir), []);
});
