import assert from 'node:assert/strict';
import test from 'node:test';
import { aiDataOptions, dataDesignProblems, fixedDataOptions, isReservedName, KEY_FIELD, PHYSICAL_NAME, SAMPLE_ROWS, sampleData, sampleDataProblems, shapeDataOption } from '../../src/server/data-design.js';
import { DESIGN_SCHEMA, DESIGN_SYSTEM_PROMPT } from '../../src/server/design-ai.js';
import { mergeAiOptions, fixedOptions } from '../../src/server/design.js';

// AI の案を形 2 で(docs/design/data-platform.md の 6 節、カード D2)。偽の AI の返事だけを使い、実モデルは呼ばない。題材はすべて架空

const BOARD = [
  { id: 'i1', column: 'data', text: '荷物の番号と状態' },
  { id: 'i2', column: 'data', text: '再配達の希望の日' },
];
const SOURCES = ['i1', 'i2'];

// 形 2 の返事の項目。足りない語は決めていない(null)
const field = (name, kind, extra = {}) => ({ name, kind, examples: [], sources: [], required: null, unique: null, choices: [], physical: null, ...extra });
const entity = (name, fields, extra = {}) => ({ name, about: '架空', writer: '人', sources: [], physical: null, unique: [], fields, ...extra });
const option = (title, entities, links = []) => ({ title, detail: '架空', reason: '架空', entities, links });

// 英語の名前が重なり、予約語を含む、偽の AI の返事
function collidingReply() {
  return {
    recommended: 0,
    options: [
      option('架空の再配達', [
        entity('お届け先', [field('地区', 'text', { physical: 'Area' }), field('地区の写し', 'text', { physical: 'area' })], { physical: 'Order', sources: SOURCES }),
        entity('荷物', [
          field('番号の写し', 'text', { physical: 'id' }),
          field('選ぶ', 'text', { physical: 'select' }),
          field('つながりの写し', 'text', { physical: 'table_1_id' }),
          field('状態', 'choice', { physical: 'status', choices: ['配達中', '持ち戻り'], required: true }),
        ], { physical: 'order' }),
        entity('講座', [field('題', 'text', { physical: 'title' })], { physical: 'user' }),
      ], [
        { from: 'お届け先', to: '荷物', label: '受け取る', kind: 'one-to-many' },
        { from: '荷物', to: '講座', label: '申し込む', kind: 'many-to-many' },
      ]),
      option('架空の小さな案', [entity('荷物', [field('状態', 'text')], { sources: SOURCES })]),
    ],
  };
}

test('偽の AI の返事: 重なる英語の名前と予約語を、Studio が決まった形で直す。何度でも同じ名前になる', () => {
  const shaped = aiDataOptions(collidingReply(), BOARD);
  assert.ok(shaped, 'AI の案を使う');
  const [first] = shaped.options;
  assert.deepEqual(dataDesignProblems(first, { sample: sampleData(first) }), []);
  // 表: Order は小文字にし、予約語の order は _2、order_2 と重なる 2 つ目は _3。user も予約語
  assert.deepEqual(first.entities.map((item) => [item.name, item.physical]), [
    ['お届け先', 'order_2'],
    ['荷物', 'order_3'],
    ['講座', 'user_2'],
    // 多対多の間の表は Studio が足し、両側の英語の名前をつなぐ
    ['荷物と講座', 'order_3_user_2'],
  ]);
  const physicalOf = (name) => first.entities.find((item) => item.name === name).fields.map((item) => [item.name, item.physical]);
  assert.deepEqual(physicalOf('お届け先'), [[KEY_FIELD, 'id'], ['地区', 'area'], ['地区の写し', 'area_2']]);
  // 番号は id、つながりの番号は <先の表>_id。AI の id と select と、つながりの番号と重なる名前には _2 を付ける
  assert.deepEqual(physicalOf('荷物'), [[KEY_FIELD, 'id'], ['お届け先の番号', 'order_2_id'], ['番号の写し', 'id_2'], ['選ぶ', 'select_2'], ['つながりの写し', 'table_1_id'], ['状態', 'status']]);
  assert.deepEqual(physicalOf('荷物と講座'), [[KEY_FIELD, 'id'], ['荷物の番号', 'order_3_id'], ['講座の番号', 'user_2_id']]);
  for (const item of first.entities) {
    assert.match(item.physical, PHYSICAL_NAME);
    assert.equal(isReservedName(item.physical), false);
    for (const column of item.fields) assert.equal(isReservedName(column.physical), false, column.physical);
  }
  // 多対多は 1 対 多のつながりの番号を両側に足さず、間の表で持つ
  assert.deepEqual(first.links.map((link) => [link.from, link.to, link.kind, link.through ?? null]), [
    ['お届け先', '荷物', 'one-to-many', null],
    ['荷物', '講座', 'many-to-many', '荷物と講座'],
  ]);
  // 同じ返事からは同じ案
  assert.deepEqual(aiDataOptions(collidingReply(), BOARD), shaped);
});

test('偽の AI の返事: 必ず入る、重ならない、選ぶもの、組の重ならないが案に残る。番号は Studio が必ず入る、重ならないにする', () => {
  const reply = collidingReply();
  reply.options[1] = option('架空の注文', [entity('注文', [
    field('注文の番号', 'text', { required: true, unique: true, physical: 'order_code' }),
    field('店', 'text', { required: false }),
    field('日', 'date', { unique: false }),
    field('支払い', 'choice', { choices: ['現金', 'カード', '現金'], examples: ['現金'] }),
    field('メモ', 'text', { choices: ['候補は選ぶものだけ'] }),
  ], { sources: SOURCES, unique: [['店', '日'], ['ない項目', '日']] })]);
  const shaped = aiDataOptions(reply, BOARD);
  const order = shaped.options[1].entities[0];
  const attrs = (name) => {
    const found = order.fields.find((item) => item.name === name);
    return [found.required, found.unique, found.choices];
  };
  assert.deepEqual(attrs(KEY_FIELD), [true, true, null]);
  assert.deepEqual(attrs('注文の番号'), [true, true, null]);
  assert.deepEqual(attrs('店'), [false, null, null]);
  assert.deepEqual(attrs('日'), [null, false, null]);
  assert.deepEqual(attrs('支払い'), [null, null, ['現金', 'カード']]);
  // 選ぶものでない項目の候補は持たない
  assert.deepEqual(attrs('メモ'), [null, null, null]);
  // ない項目を含む組は丸ごと捨てる(縮めて「日」だけを重ならないにはしない)
  assert.deepEqual(order.unique, [['店', '日']]);
  assert.equal(order.fields.find((item) => item.name === '日').unique, false);
});

test('禁止の語は、新しい語(選ぶものの候補、英語の名前)にあっても、ほかの文と同じく案を捨てる', () => {
  const withChoices = collidingReply();
  withChoices.options[1].entities[0].fields[0] = field('状態', 'choice', { choices: ['配達中', '理想の状態'] });
  assert.equal(aiDataOptions(withChoices, BOARD), null, '候補に禁止の語');
  const withFieldPhysical = collidingReply();
  withFieldPhysical.options[1].entities[0].fields[0].physical = 'state_最適';
  assert.equal(aiDataOptions(withFieldPhysical, BOARD), null, '項目の英語の名前に禁止の語(Studio が整えると消える文も確かめる)');
  const withTablePhysical = collidingReply();
  withTablePhysical.options[1].entities[0].physical = 'ベストプラクティス';
  assert.equal(aiDataOptions(withTablePhysical, BOARD), null, '表の英語の名前に禁止の語');
  // 選ぶものでない項目の候補(Studio が捨てる)も確かめる
  const hidden = collidingReply();
  hidden.options[1].entities[0].fields[0] = field('状態', 'text', { choices: ['最新の正解'] });
  assert.equal(aiDataOptions(hidden, BOARD), null);
  // 禁止の語がなければ使う
  assert.ok(aiDataOptions(collidingReply(), BOARD));
});

test('英語の名前の下書きに記録らしい文(メールアドレスなど)があれば使わず、Studio が名前を付ける', () => {
  const reply = collidingReply();
  reply.options[1].entities[0].physical = 'taro@example.com';
  reply.options[1].entities[0].fields[0].physical = '090-1234-5678';
  const second = aiDataOptions(reply, BOARD).options[1];
  assert.equal(second.entities[0].physical, 'table_1');
  assert.equal(second.entities[0].fields[1].physical, 'field_2');
});

test('架空のデータ: 選ぶものの候補から選び、必ず入るなら空にせず、重ならないなら行ごとに違う値にする', () => {
  const shaped = shapeDataOption(option('架空', [entity('注文', [
    field('支払い', 'choice', { choices: ['現金', 'カード', '振り込み'], examples: ['ポイント'], required: true }),
    field('受け取り', 'choice', { choices: ['店', '家'], unique: true }),
    field('受付の番号', 'text', { examples: ['A-1', 'A-1', 'A-2'], unique: true, required: true }),
    field('重さ', 'number', { examples: ['2'], unique: true }),
    field('届ける日', 'date', { examples: ['2030-01-02'], unique: true }),
    field('店の名前', 'text', { examples: ['みほん青果'] }),
    field('メモ', 'text', { required: true }),
  ])]), []);
  const data = sampleData(shaped);
  const rows = data.tables[0].rows;
  assert.equal(rows.length, SAMPLE_ROWS);
  const column = (name) => rows.map((row) => row[name]);
  // 例が候補になくても、候補の中から選ぶ
  assert.deepEqual(column('支払い'), ['現金', 'カード', '振り込み']);
  // 候補が行より少なく、重ならないなら、残りの行は空(必ず入るではないので)
  assert.deepEqual(column('受け取り'), ['店', '家', null]);
  // 重なる例は、決まった形の値に替える
  assert.deepEqual(column('受付の番号'), ['A-1', 'A-2', '受付の番号の例 3(架空)']);
  assert.equal(new Set(column('重さ')).size, SAMPLE_ROWS);
  assert.equal(new Set(column('届ける日')).size, SAMPLE_ROWS);
  // 重ならないでない項目は、今までどおり例を繰り返す
  assert.deepEqual(column('店の名前'), ['みほん青果', 'みほん青果', 'みほん青果']);
  assert.ok(column('メモ').every((value) => typeof value === 'string' && value.trim() !== ''));
  assert.deepEqual(sampleDataProblems(shaped, data), []);
  assert.deepEqual(dataDesignProblems(shaped, { sample: data }), []);
});

test('架空のデータ: 表の重ならない組(項目 2 つ以上)も、行ごとに違う組にする。その AI の案は捨てない', () => {
  const pairs = (rows, set) => rows.map((row) => JSON.stringify(set.map((name) => row[name])));
  // 組の項目が例を 1 つずつしか持たない(どの行も同じ組になる)
  const single = option('架空の予約', [entity('予約', [
    field('店', 'text', { examples: ['みほん青果'], required: true }),
    field('日', 'date', { examples: ['2030-01-02'], required: true }),
  ], { sources: SOURCES, unique: [['店', '日']] })]);
  const shapedSingle = shapeDataOption(single, BOARD);
  const rowsSingle = sampleData(shapedSingle).tables[0].rows;
  assert.equal(new Set(pairs(rowsSingle, ['店', '日'])).size, SAMPLE_ROWS);
  assert.ok(rowsSingle.every((row) => row['店'] && row['日']));
  assert.deepEqual(dataDesignProblems(shapedSingle, { sample: sampleData(shapedSingle) }), []);
  // 例が 2 つずつ(3 行目で組が戻る)。選ぶものの候補の項目は替えず、候補のない項目を替える
  const double = option('架空の当番', [entity('当番', [
    field('係', 'choice', { choices: ['受付', '配達'], required: true }),
    field('名前', 'text', { examples: ['架空の人 A', '架空の人 B'] }),
  ], { sources: SOURCES, unique: [['係', '名前']] })]);
  const shapedDouble = shapeDataOption(double, BOARD);
  const rowsDouble = sampleData(shapedDouble).tables[0].rows;
  assert.deepEqual(rowsDouble.map((row) => row['係']), ['受付', '配達', '受付']);
  assert.equal(new Set(pairs(rowsDouble, ['係', '名前'])).size, SAMPLE_ROWS);
  assert.deepEqual(dataDesignProblems(shapedDouble, { sample: sampleData(shapedDouble) }), []);
  // 組が選ぶものの候補だけなら、重ならない候補の組を選ぶ
  const choices = option('架空の枠', [entity('枠', [
    field('曜日', 'choice', { choices: ['月', '火'], required: true }),
    field('時間', 'choice', { choices: ['朝', '昼'], required: true }),
  ], { sources: SOURCES, unique: [['曜日', '時間']] })]);
  const shapedChoices = shapeDataOption(choices, BOARD);
  assert.deepEqual(dataDesignProblems(shapedChoices, { sample: sampleData(shapedChoices) }), []);
  // 何度でも同じ値になる
  assert.deepEqual(sampleData(shapedSingle), sampleData(shapedSingle));
  // こういう案を含む AI の返事も、案を捨てない
  const reply = collidingReply();
  reply.options[1] = single;
  const shaped = aiDataOptions(reply, BOARD);
  assert.ok(shaped);
  assert.deepEqual(shaped.options.map((item) => item.title), ['架空の再配達', '架空の予約']);
});

test('架空のデータ: 必ず入り重ならない選ぶものの候補が行より少なければ、検査で止まり、その AI の案は使わない', () => {
  const contradiction = option('架空の食い違い', [entity('荷物', [field('状態', 'choice', { choices: ['配達中', '持ち戻り'], required: true, unique: true })], { sources: SOURCES })]);
  const shaped = shapeDataOption(contradiction, BOARD);
  assert.ok(dataDesignProblems(shaped, { sample: sampleData(shaped) }).some((problem) => problem.includes('重なっています(UNIQUE)')));
  const reply = collidingReply();
  reply.options[1] = contradiction;
  assert.equal(aiDataOptions(reply, BOARD), null);
});

test('形 1 の形の AI の返事(新しい語がない)も、今までどおり形 2 の正しい案になる', () => {
  const form1 = {
    recommended: 1,
    options: [
      { title: '形 1 の案 1', detail: '架空', reason: '架空', entities: [{ name: 'お届け先', about: '', writer: '', sources: [], fields: [{ name: '地区', kind: 'text', examples: ['みほん区'], sources: [] }] }, { name: '荷物', about: '', writer: '', sources: SOURCES, fields: [{ name: '状態', kind: 'choice', examples: ['持ち戻り'], sources: ['i1'] }] }], links: [{ from: 'お届け先', to: '荷物', label: '受け取る' }] },
      { title: '形 1 の案 2', detail: '架空', reason: '架空', entities: [{ name: '荷物', about: '', writer: '', sources: SOURCES, fields: [{ name: '状態', kind: 'text', examples: [], sources: [] }] }], links: [] },
    ],
  };
  const shaped = aiDataOptions(form1, BOARD);
  assert.equal(shaped.options.length, 2);
  assert.equal(shaped.recommended, 1);
  for (const item of shaped.options) {
    assert.deepEqual(dataDesignProblems(item, { sample: sampleData(item) }), [], item.title);
    for (const table of item.entities) {
      assert.equal(table.owner, 'new');
      assert.match(table.physical, PHYSICAL_NAME);
      for (const column of table.fields) {
        assert.equal(column.required, column.kind === 'key' ? true : null);
        assert.equal(column.choices, null);
        assert.match(column.physical, PHYSICAL_NAME);
      }
    }
  }
  assert.deepEqual(shaped.options[0].links, [{ from: 'お届け先', to: '荷物', label: '受け取る', kind: 'one-to-many' }]);
  // 架空のデータは前と同じ(候補がないので例を使う)
  assert.deepEqual(sampleData(shaped.options[0]).tables[1].rows.map((row) => row['状態']), ['持ち戻り', '持ち戻り', '持ち戻り']);
  // 設計の案内でも、AI の案として使う
  const merged = mergeAiOptions(fixedOptions({ sentence: '架空', doc: null, board: BOARD }), { data: form1 }, 1, BOARD);
  assert.deepEqual(merged.data.map((item) => item.title), ['形 1 の案 1', '形 1 の案 2']);
});

test('返事の形: 項目に必ず入る、重ならない、選ぶもの、英語の名前、表に英語の名前と組、つながりに種類。呼ぶのは 1 回のまま', () => {
  const data = DESIGN_SCHEMA.properties.data.properties.options.items;
  const entities = data.properties.entities.items;
  const fields = entities.properties.fields.items;
  for (const key of ['required', 'unique', 'choices', 'physical']) assert.ok(fields.required.includes(key), key);
  assert.deepEqual(fields.properties.required.type, ['boolean', 'null']);
  for (const key of ['physical', 'unique']) assert.ok(entities.required.includes(key), key);
  assert.deepEqual(data.properties.links.items.properties.kind.enum, ['one-to-many', 'many-to-many']);
  // 番号とつながりの番号は Studio が付けるので、AI の種類にない
  assert.deepEqual(fields.properties.kind.enum, ['text', 'number', 'date', 'choice']);
  assert.match(DESIGN_SYSTEM_PROMPT, /many-to-many/);
  assert.match(DESIGN_SYSTEM_PROMPT, /physical/);
});

test('Studio の決まった案も形 2 の語(必ず入る、選ぶもの、英語の名前)を持ち、検査を通る', () => {
  const board = [...BOARD, { id: 'i3', column: 'user', text: '荷物を受け取る人(架空)' }];
  for (const options of [fixedDataOptions([]), fixedDataOptions(board)]) {
    for (const item of options) {
      assert.deepEqual(dataDesignProblems(item, { sample: sampleData(item) }), [], item.title);
      const record = item.entities.find((table) => table.name === '相談の記録');
      assert.equal(record.physical, 'consultations');
      assert.equal(record.fields.find((column) => column.name === '受けた日').required, true);
    }
  }
  const handed = fixedDataOptions([])[0].entities[0].fields.find((column) => column.name === '人に渡したか');
  assert.deepEqual(handed.choices, ['渡した', '渡していない']);
  assert.equal(handed.physical, 'handed_over');
  const split = fixedDataOptions(BOARD)[0];
  assert.deepEqual(split.entities.map((table) => table.physical), ['consultations', 'item_1', 'item_2']);
});
