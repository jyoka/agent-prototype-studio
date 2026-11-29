import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectDesigns } from '../../src/server/design.js';
import { dataDesignProblems, exportType, KEY_FIELD, PHYSICAL_NAME, isReservedName, reshapeDataOption, sampleData, sampleDataProblems, shapeDataOption, toDataModel } from '../../src/server/data-design.js';

// 形 2(docs/design/data-platform.md の 1 節、カード D1)。実モデルは呼ばない。題材はすべて架空

// task 31 より前に .studio/design.json に残った形 1 の案(Studio が整えた後の形)
const FORM1 = {
  id: 'o1-1',
  recommended: true,
  title: '架空の再配達',
  detail: '覚えておくもの 2 つ、つながり 1 つ',
  reason: '架空',
  entities: [
    { name: 'お届け先', about: '', writer: '人', fields: [{ name: KEY_FIELD, kind: 'key', examples: [], sources: [] }, { name: '地区', kind: 'text', examples: ['みほん区'], sources: [] }], sources: [] },
    {
      name: '荷物', about: '', writer: 'AI', sources: ['i1'],
      fields: [
        { name: KEY_FIELD, kind: 'key', examples: [], sources: [] },
        { name: 'お届け先の番号', kind: 'link', to: 'お届け先', examples: [], sources: [] },
        { name: '状態', kind: 'choice', examples: ['持ち戻り', '配達中'], sources: ['i1'] },
        { name: '届ける日', kind: 'date', examples: [], sources: [] },
      ],
    },
  ],
  links: [{ from: 'お届け先', to: '荷物', label: '受け取る' }],
  added: [],
};

test('形 1 の案は、読むときに形 2 に直る。決めていない語は null、表と項目と架空のデータは変わらない', () => {
  const before = structuredClone(FORM1);
  const model = toDataModel(FORM1);
  assert.deepEqual(FORM1, before, '元の案は書き換えない');
  assert.deepEqual(dataDesignProblems(model), []);
  assert.equal(model.id, 'o1-1');
  assert.deepEqual(model.links, [{ from: 'お届け先', to: '荷物', label: '受け取る', kind: 'one-to-many' }]);
  for (const entity of model.entities) {
    assert.equal(entity.owner, 'new');
    assert.deepEqual(entity.unique, []);
    assert.deepEqual(entity.indexes, []);
    for (const field of entity.fields) {
      assert.equal(field.required, field.kind === 'key' ? true : null, field.name);
      assert.equal(field.unique, field.kind === 'key' ? true : null, field.name);
      assert.equal(field.choices, null);
      assert.equal(field.type, null);
      assert.equal(field.default, null);
      assert.match(field.physical, PHYSICAL_NAME);
    }
  }
  // 英語の名前は Studio が決まった順で付ける
  assert.deepEqual(model.entities.map((entity) => entity.physical), ['table_1', 'table_2']);
  assert.deepEqual(model.entities[1].fields.map((field) => field.physical), ['id', 'table_1_id', 'field_3', 'field_4']);
  // 型がなければ、種類から書き出しの型を決める
  assert.deepEqual(model.entities[1].fields.map((field) => exportType(field).name), ['integer', 'integer', 'text', 'date']);
  // 前の試作品の架空のデータは同じ
  assert.deepEqual(sampleData(model), sampleData(FORM1));
  // 何度直しても同じ
  assert.deepEqual(toDataModel(model), model);
});

test('壊れた項目(オブジェクトでないもの)は、読むときに捨てる。設計の読み込みは止まらない', () => {
  const broken = structuredClone(FORM1);
  broken.entities[0].fields.push(null, 'みほん', 3);
  const model = toDataModel(broken);
  assert.deepEqual(model.entities[0].fields.map((field) => field.name), [KEY_FIELD, '地区']);
});

test('必ず入るの項目の架空のデータが空なら、検査で止まる', () => {
  const option = shapeDataOption({ title: '架空', entities: [{ name: '荷物', fields: [{ name: '状態', kind: 'text', required: true }, { name: 'メモ', kind: 'text', required: false }] }], links: [] }, []);
  const sample = sampleData(option);
  assert.deepEqual(dataDesignProblems(option, { sample }), []);
  sample.tables[0].rows[1]['状態'] = '';
  sample.tables[0].rows[2]['メモ'] = '';
  const problems = dataDesignProblems(option, { sample });
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /「荷物」の 2 行目の「状態」は必ず入る\(NOT NULL\)のに、架空のデータが空です/);
  sample.tables[0].rows[1]['状態'] = null;
  assert.equal(sampleDataProblems(option, sample).length, 1);
});

test('多対多のつながりは、Studio が間の表と両方の番号を足す', () => {
  const option = shapeDataOption({
    title: '架空の講座',
    entities: [{ name: '受講する人', fields: [{ name: '呼び名', kind: 'text' }] }, { name: '講座', fields: [{ name: '題', kind: 'text' }] }],
    links: [{ from: '受講する人', to: '講座', label: '申し込む', kind: 'many-to-many' }, { from: '講座', to: '受講する人', label: '逆向きの重なり', kind: 'many-to-many' }],
  }, []);
  assert.deepEqual(dataDesignProblems(option, { sample: sampleData(option) }), []);
  assert.deepEqual(option.links, [{ from: '受講する人', to: '講座', label: '申し込む', kind: 'many-to-many', through: '受講する人と講座' }]);
  const join = option.entities.find((entity) => entity.name === '受講する人と講座');
  assert.equal(join.by, 'studio');
  assert.equal(join.join, true);
  assert.deepEqual(join.fields.map((field) => [field.name, field.kind, field.to ?? null, field.required]), [
    [KEY_FIELD, 'key', null, true],
    ['受講する人の番号', 'link', '受講する人', true],
    ['講座の番号', 'link', '講座', true],
  ]);
  assert.deepEqual(join.unique, [['受講する人の番号', '講座の番号']]);
  // 両側の表には、つながりの番号を足さない
  for (const name of ['受講する人', '講座']) assert.equal(option.entities.find((entity) => entity.name === name).fields.some((field) => field.kind === 'link'), false);
  // 間の表の架空のデータは、両側の番号を指す
  const data = sampleData(option);
  const rows = data.tables.find((table) => table.name === join.name).rows;
  assert.ok(rows.every((row) => row['受講する人の番号'] >= 1001 && row['受講する人の番号'] <= 1003 && row['講座の番号'] >= 2001 && row['講座の番号'] <= 2003));
  assert.deepEqual(data.links, [{ from: '受講する人', to: '講座', label: '申し込む', kind: 'many-to-many', through: '受講する人と講座' }]);
  // 間の表がなければ止まる
  const broken = structuredClone(option);
  broken.entities = broken.entities.filter((entity) => !entity.join);
  assert.ok(dataDesignProblems(broken).some((problem) => problem.includes('間の表「受講する人と講座」がありません')));
  // 作り直しても同じ
  assert.deepEqual(reshapeDataOption(option, []), option);
});

test('英語の名前の重なりと予約語は、Studio が決まった形で直す。書けなければ table_<順>、field_<順>', () => {
  const raw = {
    title: '架空',
    entities: [
      { name: '注文', physical: 'Order', fields: [{ name: '番号の写し', kind: 'text', physical: 'id' }, { name: '選ぶ', kind: 'text', physical: 'select' }] },
      { name: '荷物', physical: 'parcels', fields: [{ name: '重さ', kind: 'number', physical: 'Weight KG' }, { name: '重さ 2', kind: 'number', physical: 'weight_kg' }] },
      { name: '荷物 2', physical: 'PARCELS', fields: [{ name: '日本語だけ', kind: 'text', physical: 'お届け' }] },
      { name: '名前なし', fields: [] },
    ],
    links: [{ from: '注文', to: '荷物', label: '含む' }],
  };
  const option = shapeDataOption(raw, []);
  assert.deepEqual(dataDesignProblems(option), []);
  assert.deepEqual(option.entities.map((entity) => entity.physical), ['order_2', 'parcels', 'parcels_2', 'table_4']);
  assert.deepEqual(option.entities[0].fields.map((field) => field.physical), ['id', 'id_2', 'select_2']);
  assert.deepEqual(option.entities[1].fields.map((field) => field.physical), ['id', 'order_2_id', 'weight_kg', 'weight_kg_2']);
  assert.deepEqual(option.entities[2].fields.map((field) => field.physical), ['id', 'field_2']);
  for (const entity of option.entities) for (const name of [entity.physical, ...entity.fields.map((field) => field.physical)]) assert.equal(isReservedName(name), false, name);
  // 同じ案からは、いつも同じ名前
  assert.deepEqual(shapeDataOption(structuredClone(raw), []), option);
  assert.deepEqual(reshapeDataOption(option, []), option);
  // 直していない名前は検査で止まる
  const broken = structuredClone(option);
  broken.entities[0].physical = 'user';
  broken.entities[1].fields[2].physical = 'Weight';
  broken.entities[2].physical = 'parcels';
  const problems = dataDesignProblems(broken);
  assert.ok(problems.some((problem) => problem.includes('「user」は予約語です')), problems.join('\n'));
  assert.ok(problems.some((problem) => problem.includes('「Weight」の形が違います')), problems.join('\n'));
  assert.ok(problems.some((problem) => problem.includes('「parcels」が重なっています')), problems.join('\n'));
});

test('選ぶものの候補、型、既定の値、重ならない、索引、持ち主', () => {
  const option = shapeDataOption({
    title: '架空',
    entities: [{
      name: '荷物',
      owner: 'external',
      unique: [['伝票'], ['地区', '届ける日'], ['ない項目']],
      indexes: [['届ける日'], ['届ける日']],
      fields: [
        { name: '伝票', kind: 'text', type: { name: 'string', length: 20 } },
        { name: '状態', kind: 'choice', choices: ['持ち戻り', '配達中', '持ち戻り', ''], examples: ['はい'], default: 'empty' },
        { name: '地区', kind: 'text', choices: ['使わない'] },
        { name: '届ける日', kind: 'date', type: 'integer', default: 'now' },
        { name: '重さ', kind: 'number', type: { name: 'decimal', precision: 6, scale: 2 }, default: 'now' },
      ],
    }],
    links: [],
  }, []);
  assert.deepEqual(dataDesignProblems(option, { sample: sampleData(option) }), []);
  const [entity] = option.entities;
  const field = (name) => entity.fields.find((item) => item.name === name);
  assert.equal(entity.owner, 'external');
  assert.equal(field('伝票').unique, true);
  assert.deepEqual(entity.unique, [['地区', '届ける日']]);
  assert.deepEqual(entity.indexes, [['届ける日']]);
  assert.deepEqual(field('伝票').type, { name: 'string', length: 20 });
  assert.deepEqual(field('状態').choices, ['持ち戻り', '配達中']);
  assert.equal(field('状態').default, 'empty');
  assert.equal(field('地区').choices, null, '選ぶものでない項目に候補は付けない');
  assert.equal(field('届ける日').type, null, '種類に合わない型は捨てる');
  assert.equal(field('届ける日').default, 'now');
  assert.deepEqual(field('重さ').type, { name: 'decimal', precision: 6, scale: 2 });
  assert.equal(field('重さ').default, null, '型に合わない既定の値は捨てる');
  // 架空のデータは候補の中から選ぶ
  const rows = sampleData(option).tables[0].rows;
  assert.deepEqual(rows.map((row) => row['状態']), ['持ち戻り', '配達中', '持ち戻り']);
  // 候補にない値、重なる値は止まる
  const sample = sampleData(option);
  sample.tables[0].rows[0]['状態'] = 'はい';
  sample.tables[0].rows[1]['伝票'] = sample.tables[0].rows[0]['伝票'];
  const problems = sampleDataProblems(option, sample);
  assert.ok(problems.some((problem) => problem.includes('選ぶものの候補にありません')), problems.join('\n'));
  assert.ok(problems.some((problem) => problem.includes('重なっています(UNIQUE)')), problems.join('\n'));
  // 形の違う語は止まる
  const broken = structuredClone(option);
  broken.entities[0].owner = 'someone';
  broken.entities[0].fields[1].required = 'はい';
  broken.entities[0].fields[1].default = 'tomorrow';
  broken.entities[0].fields[2].type = { name: 'date' };
  broken.entities[0].indexes = [['ない項目']];
  broken.entities[0].fields[0].required = false;
  const messages = dataDesignProblems(broken).join('\n');
  for (const word of ['持ち主(owner)', 'required は true、false、null', '既定の値「tomorrow」', '型が分からないか', '索引に、ない項目', '番号(主キー)なので']) assert.ok(messages.includes(word), `${word}\n${messages}`);
});

test('作り直しても、つながりの番号に決めた語(必ず入る、英語の名前)は残る', () => {
  const option = shapeDataOption({ title: '架空', entities: [{ name: 'お届け先', fields: [] }, { name: '荷物', fields: [] }], links: [{ from: 'お届け先', to: '荷物', label: '受け取る' }] }, []);
  const decided = structuredClone(option);
  const link = decided.entities[1].fields.find((field) => field.kind === 'link');
  link.required = true;
  link.physical = 'recipient_id';
  const again = reshapeDataOption(decided, []);
  assert.deepEqual(again, decided);
  assert.deepEqual(dataDesignProblems(again), []);
});

test('設計の案内は、.studio/design.json の形 1 のデータの案を、読むときに形 2 に直す。選んだ案はそのまま', () => {
  const designs = new ProjectDesigns({ home: '/架空のフォルダー', store: null, ai: null, consent: null, aiMode: () => null });
  const record = { formatVersion: 1, gen: 1, steps: { data: { options: [structuredClone(FORM1)], source: 'ai', chosen: 'o1-1', text: null, note: '', decidedAt: null, stale: false } }, scenes: [] };
  const read = designs.withDataStep('p1', record);
  assert.equal(read.steps.data.chosen, 'o1-1');
  assert.deepEqual(read.steps.data.options[0], toDataModel(FORM1));
  assert.deepEqual(record.steps.data.options[0], FORM1, '読んだ元は書き換えない');
});
