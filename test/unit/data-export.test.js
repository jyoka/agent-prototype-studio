import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { shapeDataOption, toDataModel } from '../../src/server/data-design.js';
import { DATA_EXPORT_FILES, dataDesignExports, exportDdl, exportMermaid, quoteIdent, quoteText } from '../../src/server/data-export.js';

// データ設計の書き出し(docs/design/data-platform.md のカード D3)。形 2 から PostgreSQL の DDL と Mermaid の ER 図を作る。
// AI は呼ばない。題材はすべて架空。文の見本を直すときは UPDATE_GOLDEN=1 で動かし、差を読んでから入れる

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'data-export');
const readFixture = (name) => fs.readFile(path.join(FIXTURES, name), 'utf8');

async function golden(name, actual) {
  if (process.env.UPDATE_GOLDEN === '1') await fs.writeFile(path.join(FIXTURES, name), actual);
  assert.equal(actual, await readFixture(name), `${name} の見本と違います`);
}

test('決まった形 2 から、見本と同じ DDL と Mermaid の文になる。何度作っても同じ', async () => {
  const model = JSON.parse(await readFixture('model.json'));
  const before = structuredClone(model);
  const ddl = exportDdl(model);
  const er = exportMermaid(model);
  await golden('expected.postgresql.sql', ddl);
  await golden('expected.mmd', er);
  assert.deepEqual(model, before, '元の案は書き換えない');
  assert.equal(exportDdl(structuredClone(model)), ddl);
  assert.equal(exportMermaid(structuredClone(model)), er);
  // 形 2 に直しても、同じ文
  assert.equal(exportDdl(toDataModel(model)), ddl);
});

test('決まった形 2 から、見本と同じ SQLite の DDL になる。node:sqlite のメモリの DB で流れる(カード D4)', async () => {
  const model = JSON.parse(await readFixture('model.json'));
  const ddl = exportDdl(model, { dialect: 'sqlite' });
  await golden('expected.sqlite.sql', ddl);
  assert.equal(exportDdl(structuredClone(model), { dialect: 'sqlite' }), ddl);
  // PostgreSQL の文は変わらない(方言を足しても、既定は PostgreSQL)
  assert.equal(exportDdl(model), await readFixture('expected.postgresql.sql'));
  // STRICT の表、名前を付けた CHECK、外の表は作らない、輪がなくても ALTER は出さない
  assert.match(ddl, /^\) STRICT;$/m);
  assert.match(ddl, /status TEXT NOT NULL CONSTRAINT status_choices CHECK \(status IN \('受付', '取り消し', '先生''s 確認'\)\)/);
  assert.match(ddl, /ticket_code TEXT NOT NULL UNIQUE CONSTRAINT ticket_code_length CHECK \(length\(ticket_code\) <= 12\)/);
  assert.doesNotMatch(ddl, /CREATE TABLE members\b|COMMENT ON|ALTER TABLE|GENERATED/);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(ddl);
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all().map((row) => row.name);
    assert.deepEqual(names, ['courses', 'enrollments', 'learners', 'table_5']);
  } finally {
    db.close();
  }
});

test('SQLite の DDL: 輪になるつながりも表の中に書く。SQLite だけの予約語は二重引用符で囲む。はい / いいえは 0 と 1', async () => {
  const option = shapeDataOption({ title: '架空', entities: [
    { name: '店', physical: 'shops', fields: [{ name: '置き場', kind: 'text', physical: 'set' }, { name: '開いている', kind: 'choice', physical: 'open_now', type: 'boolean', choices: ['はい', 'いいえ'] }] },
    { name: '係', physical: 'staff', fields: [{ name: '足す', kind: 'text', physical: 'add' }] },
  ], links: [{ from: '店', to: '係', label: '働く' }, { from: '係', to: '店', label: '任される' }] }, []);
  const ddl = exportDdl(option, { dialect: 'sqlite' });
  assert.match(ddl, /^ {2}staff_id INTEGER REFERENCES staff \(id\),?$/m);
  assert.doesNotMatch(ddl, /ALTER TABLE/);
  assert.match(ddl, /^ {2}"set" TEXT,?$/m);
  assert.match(ddl, /^ {2}"add" TEXT,?$/m);
  assert.match(ddl, /open_now INTEGER CONSTRAINT open_now_boolean CHECK \(open_now IN \(0, 1\)\)/);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(ddl);
  } finally {
    db.close();
  }
  // PostgreSQL では予約語でないので、囲まない
  assert.match(exportDdl(option), /^ {2}set text,?$/m);
});

test('外の表は DDL に出さず、外の表へのつながりは外部キーにしない。ER 図には「(外)」を付けて出す', async () => {
  const model = JSON.parse(await readFixture('model.json'));
  const ddl = exportDdl(model);
  assert.doesNotMatch(ddl, /CREATE TABLE members\b/);
  assert.doesNotMatch(ddl, /REFERENCES members\b/);
  assert.match(ddl, /^ {2}members_id integer,$/m, '外の表を指す番号は、外部キーにしない');
  assert.match(ddl, /COMMENT ON COLUMN learners\.members_id IS '.*外のシステムの表「会員の台帳」\(members\)を指す/);
  assert.match(ddl, /^-- 外のシステムの表\(1\)は作らない: members$/m);
  const er = exportMermaid(model);
  assert.match(er, /^ {2}members\["会員の台帳\(外\)"\] \{$/m);
  assert.match(er, /^ {2}members \|o--o\{ learners : "同じ人"$/m);
});

test('多対多の間の表は、両方への外部キーと組の UNIQUE を持つ。NOT NULL、UNIQUE、選ぶものの CHECK も出る', async () => {
  const ddl = exportDdl(JSON.parse(await readFixture('model.json')));
  const table = (name) => ddl.match(new RegExp(`CREATE TABLE ${name} \\(\\n([\\s\\S]*?)\\n\\);`))?.[1] ?? '';
  const join = table('table_5');
  assert.match(join, /courses_id integer NOT NULL REFERENCES courses \(id\)/);
  assert.match(join, /learners_id integer NOT NULL REFERENCES learners \(id\)/);
  assert.match(join, /UNIQUE \(courses_id, learners_id\)/);
  assert.match(table('learners'), /ticket_code varchar\(12\) NOT NULL UNIQUE/);
  assert.match(table('enrollments'), /status text NOT NULL CHECK \(status IN \('受付', '取り消し', '先生''s 確認'\)\)/);
  assert.match(table('courses'), /UNIQUE \(title, held_on\)/);
  // 決めていない「必ず入る」は NULL を許す
  assert.match(table('enrollments'), /^ {2}memo text$/m);
  // つながりの先を先に作る
  assert.ok(ddl.indexOf('CREATE TABLE learners') < ddl.indexOf('CREATE TABLE enrollments'));
  assert.ok(ddl.indexOf('CREATE TABLE courses') < ddl.indexOf('CREATE TABLE table_5'));
});

test('型がなければ種類から決める。文は text、数は numeric、日付は date、選ぶものは text と CHECK', () => {
  const option = shapeDataOption({ title: '架空', entities: [{ name: '荷物', physical: 'parcels', fields: [
    { name: '地区', kind: 'text', physical: 'area' },
    { name: '重さ', kind: 'number', physical: 'weight' },
    { name: '届ける日', kind: 'date', physical: 'deliver_on' },
    { name: '状態', kind: 'choice', physical: 'state', choices: ['持ち戻り', '配達中'] },
    { name: '印', kind: 'choice', physical: 'flag', type: 'boolean', choices: ['はい', 'いいえ'] },
    { name: '段', kind: 'choice', physical: 'level', type: 'integer', choices: ['1', '2', '3'] },
  ] }], links: [] }, []);
  const ddl = exportDdl(option);
  for (const line of ['area text', 'weight numeric', 'deliver_on date', "state text CHECK (state IN ('持ち戻り', '配達中'))", 'flag boolean', 'level integer CHECK (level IN (1, 2, 3))']) assert.ok(ddl.includes(`  ${line}`), `${line}\n${ddl}`);
});

test('つながりが輪になるときだけ、外部キーを表を作った後に足す', () => {
  const option = shapeDataOption({ title: '架空', entities: [{ name: '店', physical: 'shops', fields: [] }, { name: '係', physical: 'staff', fields: [] }], links: [{ from: '店', to: '係', label: '働く' }, { from: '係', to: '店', label: '任される' }] }, []);
  const ddl = exportDdl(option);
  assert.match(ddl, /CREATE TABLE shops \(\n {2}id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,\n {2}staff_id integer\n\);/);
  assert.match(ddl, /staff\n?[\s\S]*shops_id integer REFERENCES shops \(id\)/);
  assert.match(ddl, /-- つながりが輪になるので、外部キーは表を作った後に足す\nALTER TABLE shops ADD FOREIGN KEY \(staff_id\) REFERENCES staff \(id\);\n$/);
});

test('名前は引用符で閉じさせない。人の言葉は文字列か注にだけ入り、英語の名前は形を直すか二重引用符で囲む', () => {
  // 識別子: 形に合う名前はそのまま。予約語、大文字、記号は二重引用符で囲み、中の二重引用符を重ねる
  assert.equal(quoteIdent('parcels'), 'parcels');
  assert.equal(quoteIdent('user'), '"user"');
  assert.equal(quoteIdent('Order'), '"Order"');
  assert.equal(quoteIdent('a"; DROP TABLE x; --'), '"a""; DROP TABLE x; --"');
  assert.equal(quoteIdent('a\u0000b'), 'ab');
  // 文字列: 単一引用符を重ね、改行と制御文字を空白にする(-- の注を閉じさせない)
  assert.equal(quoteText("x'); DROP TABLE y; --"), "'x''); DROP TABLE y; --'");
  assert.equal(quoteText('一行目\n二行目\r 三'), "'一行目 二行目 三'");

  // 手で書き換えた design.json の案(形の違う英語の名前、改行と引用符を入れた名前)
  const hostile = {
    title: "架空'\nDROP TABLE z; --",
    entities: [
      { name: "注文'); DROP TABLE x; --", about: '一行目\nDROP TABLE y;', physical: 'Orders"; DROP TABLE x; --', fields: [
        { name: '番号', kind: 'key', physical: 'id' },
        { name: '状態"\n}', kind: 'choice', physical: 'select', choices: ["a'b", 'c"d', 'e\nDROP TABLE w;'] },
      ] },
    ],
    links: [],
  };
  const ddl = exportDdl(hostile);
  const er = exportMermaid(hostile);
  // 英語の名前は Studio の決まりで直る(形 2 に直す道。予約語には _2)
  assert.match(ddl, /^CREATE TABLE orders_drop_table_x \($/m);
  assert.match(ddl, /^ {2}select_2 text CHECK \(select_2 IN \('a''b', 'c"d', 'e DROP TABLE w;'\)\),?$/m);
  // 文の外に出る DROP は 1 つもない。どの行も、注か、決まった語で始まる
  for (const line of ddl.split('\n').filter(Boolean)) assert.match(line, /^(?:-- |CREATE TABLE |CREATE INDEX |COMMENT ON |ALTER TABLE |\);$| {2}[a-z_][a-z0-9_]* )/, line);
  const literals = ddl.replace(/'(?:[^']|'')*'/g, "''").replace(/^--.*$/gm, '');
  assert.doesNotMatch(literals, /DROP/, '文字列と注の外に DROP がない');
  // Mermaid: 二重引用符と改行は、文字列を閉じない
  assert.match(er, /^ {2}orders_drop_table_x\["注文'\); DROP TABLE x; --"\] \{$/m);
  assert.match(er, /^ {4}text select_2 "状態” }。候補: a'b \/ c”d \/ e DROP TABLE w;"$/m);
  for (const line of er.split('\n').filter(Boolean)) assert.equal((line.match(/"/g) ?? []).length % 2, 0, line);
});

test('引き継ぎの dataDesign: 選んだ案があるときだけ DDL と ER 図を作る', async () => {
  const model = JSON.parse(await readFixture('model.json'));
  assert.deepEqual(dataDesignExports({ status: 'none', entities: [], links: [] }), { ddl: null, er: null });
  assert.deepEqual(dataDesignExports({ status: 'skipped', entities: model.entities, links: model.links }), { ddl: null, er: null });
  const { ddl, er } = dataDesignExports({ ...model, status: 'chosen' });
  assert.deepEqual([ddl.dialect, ddl.file, ddl.externalOmitted, er.format, er.file], ['postgresql', DATA_EXPORT_FILES.ddl, 1, 'mermaid', DATA_EXPORT_FILES.er]);
  assert.equal(ddl.text, await readFixture('expected.postgresql.sql'));
  assert.equal(er.text, await readFixture('expected.mmd'));
  assert.equal(dataDesignExports({ ...model, status: 'stale' }).ddl.text, ddl.text);
});
