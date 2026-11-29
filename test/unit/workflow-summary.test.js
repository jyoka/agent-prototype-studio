import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_HEARINGS, demoHearingOf } from '../../src/server/demo-hearings.js';
import { makeFuture } from '../../src/server/workflow-map.js';
import { mapStrips, openLines, summaryFileName, summaryMarkdown, summaryOf } from '../../src/ui/app/workflow/summary.js';

// まとめを書き出す(src/ui/app/workflow/summary.js)の Markdown。題材とデータはすべて架空

const DATE = new Date(2026, 10, 29, 10, 0);

const current = () => ({
  lanes: [{ id: 'l1', name: '担当', kind: 'person' }, { id: 'l2', name: '上長', kind: 'person' }],
  steps: [
    { id: 's1', lane: 'l1', col: 0, title: '届いた書類を写す', tool: '表計算', input: '', output: '', frequency: '毎日', minutes: 8, pain: '手で写す', sources: [1], by: 'ai', checkedAt: null },
    { id: 's2', lane: 'l1', col: 1, title: '一覧と見比べる', tool: '', input: '', output: '', frequency: '', minutes: 5, pain: '', sources: [2], by: 'ai', checkedAt: null },
    { id: 's3', lane: 'l2', col: 2, title: '承認する', tool: '', input: '', output: '', frequency: '', minutes: 0, pain: '', sources: [], by: 'ai', checkedAt: null },
  ],
  links: [{ id: 'k1', from: 's1', to: 's2', kind: 'manual', note: '' }, { id: 'k2', from: 's2', to: 's3', kind: 'email', note: '' }],
});
const gaps = () => [
  { id: 'g1', step: 's2', problem: '見比べるのに時間がかかる', reason: '読んで照らす仕事', suggested: 'agent', fill: 'agent', sources: [2], by: 'person' },
  { id: 'g2', step: 's3', problem: '承認待ちが分からない', reason: '案の理由', suggested: 'app', fill: null, sources: [], by: 'ai' },
];
const board = ({ confirmed = false } = {}) => ({
  status: confirmed ? 'confirmed' : 'draft',
  confirmedAt: confirmed ? '2026-11-29T01:00:00.000Z' : null,
  points: [{ n: 1, text: '書類がメールで届く' }, { n: 2, text: '一覧と見比べるのに時間がかかる' }],
  items: [
    { id: 'i1', column: 'scene', text: '書類が届いたとき', sources: [1], checkedAt: null },
    { id: 'i2', column: 'rule', text: '上長が承認する', sources: [], checkedAt: null },
    { id: 'i3', column: 'data', text: '一覧の表', sources: [2], checkedAt: '2026-11-29T00:00:00.000Z' },
  ],
});
const workflow = ({ withFuture = true, status = 'draft', demo = null } = {}) => {
  const map = current();
  const list = gaps();
  return { status, current: map, gaps: list, future: withFuture ? makeFuture(map, list) : null, hearing: { points: 2, items: 3, demo } };
};

// Markdown の 1 つの節(## から次の ## まで)
const section = (md, title) => {
  const start = md.indexOf(`## ${title}`);
  assert.ok(start >= 0, `節がある: ${title}`);
  const end = md.indexOf('\n## ', start + 1);
  return md.slice(start, end < 0 ? undefined : end);
};

test('節は決めた順に出る: 題と日付、架空か、要点、今、穴、これから、数、決まっていないこと', () => {
  const md = summaryMarkdown(summaryOf({ wf: workflow(), board: board(), date: DATE }));
  assert.match(md, /^# 業務の流れのまとめ\n\n2026年11月29日\n/);
  const order = ['## 聞き取った要点', '## 今の流れ', '## 穴と埋め方', '## これからの流れ', '## 数', '## まだ決まっていないこと'].map((head) => md.indexOf(head));
  assert.ok(order.every((at) => at > 0), '全部の節がある');
  assert.deepEqual([...order].sort((a, b) => a - b), order, '順が決めたとおり');
  assert.equal(summaryFileName(summaryOf({ wf: workflow(), date: DATE })), '業務の流れのまとめ-2026-11-29.md');
});

test('架空のヒアリングの題材: 題に題材を出し、架空の例だと必ず書く', () => {
  const key = demoHearingOf(DEMO_HEARINGS.support.points.map((text, i) => ({ n: i + 1, text })));
  assert.equal(key, 'support');
  const md = summaryMarkdown(summaryOf({ wf: workflow({ demo: key }), board: board(), date: DATE }));
  assert.ok(md.startsWith(`# 業務の流れのまとめ: ${DEMO_HEARINGS.support.title}\n`));
  assert.match(md, /> \*\*架空の例\*\* この流れ図は架空の例です。会社も人も架空で、実在の会社とは関係ありません。/);
  const plain = summaryMarkdown(summaryOf({ wf: workflow(), board: board(), date: DATE }));
  assert.doesNotMatch(plain, /架空/, '架空のヒアリングでなければ、架空とは書かない');
});

test('聞き取った要点と、確かめたもの: 要点は番号つき。項目は確かめた、推測、まだ確かめていない、を分ける', () => {
  const md = section(summaryMarkdown(summaryOf({ wf: workflow(), board: board(), date: DATE })), '聞き取った要点');
  assert.match(md, /^1\. 書類がメールで届く$/m);
  assert.match(md, /^2\. 一覧と見比べるのに時間がかかる$/m);
  assert.match(md, /まだ決める人がまとめて確かめていません/);
  assert.match(md, /^\| 場面 \| 書類が届いたとき \| 1 \| まだ確かめていない \|$/m);
  assert.match(md, /^\| 決まりごと \| 上長が承認する \|  \| 推測 \|$/m);
  assert.match(md, /^\| データ \| 一覧の表 \| 2 \| 確かめた \|$/m);
  const confirmed = section(summaryMarkdown(summaryOf({ wf: workflow(), board: board({ confirmed: true }), date: DATE })), '聞き取った要点');
  assert.match(confirmed, /決める人が「この理解で合っている」と確かめました/);
  assert.doesNotMatch(confirmed, /\| (推測|まだ確かめていない) \|$/m, '板を確かめたら、どの項目も確かめた');
});

test('推測と埋めていない穴: 段の表に推測の印、穴の表に「まだ決めていません」、決まっていないことに両方', () => {
  const summary = summaryOf({ wf: workflow({ withFuture: false }), board: board(), date: DATE });
  const md = summaryMarkdown(summary);
  const now = section(md, '今の流れ');
  assert.match(now, /^\| 順 \| 役と部署 \| 段 \| 道具 \| 時間 \| 頻度 \| 印 \|$/m);
  assert.match(now, /^\| 1 \| 担当 \| 届いた書類を写す \| 表計算 \| 8 分 \| 毎日 \|  \|$/m);
  assert.match(now, /^\| 3 \| 上長 \| 承認する \|  \| まだ測っていません \|  \| 推測 \|$/m, '時間のない段は 0 分と書かない');
  assert.match(now, /話に出ていない段です。推測で描きました/);
  const holes = section(md, '穴と埋め方');
  assert.match(holes, /^\| 一覧と見比べる \| 担当 \| 見比べるのに時間がかかる \| 新しい AI エージェント \| 読んで照らす仕事 \|$/m);
  assert.match(holes, /^\| 承認する \| 上長 \| 承認待ちが分からない\(推測\) \| まだ決めていません \|  \|$/m, '選んでいない AI の案と理由は出さない');
  assert.match(section(md, 'これからの流れ'), /まだこれからの流れを作っていません/);
  const numbers = section(md, '数');
  assert.match(numbers, /^\| 分かっている時間 \| 13 分 \| まだありません \|$/m);
  assert.match(numbers, /時間が分からない段が 1 あります。その段の時間は、まだ測っていないので足していません。/);
  assert.match(numbers, /推測の段で、まだ確かめていないもの: 1/);
  assert.ok(numbers.includes('- 穴: 2(埋め方を決めていない 1)'));
  const open = section(md, 'まだ決まっていないこと');
  for (const text of ['推測の段(今の流れ): 承認する', '埋め方を決めていない穴: 承認する', '話に出ていない整理の項目: 上長が承認する', '流れ図を、決める人がまだ確かめていません。', '聞き取った要点の整理を、決める人がまだ確かめていません。']) {
    assert.ok(open.includes(`- ${text}`), text);
  }
});

test('これからの流れ: 変わり方、埋め方、人が承認する段を表に出す', () => {
  const md = section(summaryMarkdown(summaryOf({ wf: workflow(), board: board(), date: DATE })), 'これからの流れ');
  assert.match(md, /^\| 順 \| 役と部署 \| 段 \| 変わり方 \| 埋め方 \| 時間 \| 印 \|$/m);
  assert.match(md, /^\| \d \| AI エージェント \| 一覧と見比べる \| 変える \| 新しい AI エージェント \| 5 分 \|  \|$/m);
  assert.match(md, /^\| \d \| 担当 \| AI エージェントの結果を確かめて承認する \| 新しい \|  \| まだ測っていません \| 人が承認する \|$/m);
  assert.match(md, /AI エージェントの結果を、人が確かめて承認します/);
});

test('日本語と表の記号: | と改行で表が崩れない。開発の言葉を出さない', () => {
  const wf = workflow({ status: 'confirmed' });
  wf.current.steps[0].title = '請求書|見積書を\n写す';
  const md = summaryMarkdown(summaryOf({ wf, board: board({ confirmed: true }), date: DATE }));
  assert.match(md, /\| 請求書\\\|見積書を 写す \|/);
  for (const line of md.split('\n').filter((row) => row.startsWith('|'))) assert.match(line, /\|$/, `表の行が閉じている: ${line}`);
  assert.match(md, /流れ図は、決める人が「この流れで合っている」と確かめました。/);
  assert.doesNotMatch(md, /\b(id|rev|json|null|undefined|fill|agent|connect|s\d|g\d|l\d)\b/i, '開発の言葉や中の名前を出さない');
  assert.doesNotMatch(md, /[–—]/, 'em ダッシュと en ダッシュを使わない');
});

test('記録がない: 整理の板も穴も段もなくても、書き出せて、まだないと言う', () => {
  const empty = { status: 'none', current: { lanes: [], steps: [], links: [] }, gaps: [], future: null, hearing: { points: 0, items: 0, demo: null } };
  const summary = summaryOf({ wf: empty, board: null, date: DATE });
  const md = summaryMarkdown(summary);
  assert.match(md, /まだ聞き取った要点がありません。/);
  assert.match(md, /まだ要点を整理していません。/);
  assert.match(md, /まだ今の流れを描いていません。/);
  assert.match(md, /穴の印はありません。/);
  assert.match(md, /まだこれからの流れを作っていません。/);
  assert.match(md, /^\| 段 \| 0 \| まだありません \|$/m);
  assert.match(md, /まだ段がありません/);
  assert.deepEqual(openLines(summary), ['流れ図を、決める人がまだ確かめていません。'], '要点がなければ、整理を確かめていないとは言わない');
});

test('個人の記録らしいものは、まとめに出さない', () => {
  const wf = workflow();
  wf.current.steps[1].title = '090-1234-5678 に電話する';
  const notes = { ...board(), points: [{ n: 1, text: '担当の連絡先は taro@example.com' }], items: [] };
  const md = summaryMarkdown(summaryOf({ wf, board: notes, date: DATE }));
  assert.doesNotMatch(md, /090-1234-5678|taro@example\.com/);
  assert.match(md, /個人の記録らしいので省きました/);
});

test('紙の図: 横に長い図は列で切り、上から下へ並べる。短い図と帯の多い図は切らない', () => {
  const lane = (id) => ({ id, name: `帯${id}`, kind: 'person' });
  const wide = { lanes: [lane('l1'), lane('l2'), lane('l3')], steps: Array.from({ length: 9 }, (_, i) => ({ id: `s${i + 1}`, lane: `l${(i % 3) + 1}`, col: i })), links: Array.from({ length: 8 }, (_, i) => ({ id: `k${i + 1}`, from: `s${i + 1}`, to: `s${i + 2}` })) };
  const strips = mapStrips(wide);
  assert.equal(strips.length, 2);
  assert.deepEqual(strips.map((strip) => [strip.from, strip.to]), [[0, 4], [5, 8]]);
  assert.deepEqual(strips[1].map.steps.map((step) => step.col), [0, 1, 2, 3], '列は 0 から数え直す');
  assert.equal(strips.reduce((sum, strip) => sum + strip.map.steps.length, 0), 9, '段はどれか 1 つに出る');
  assert.ok(strips.every((strip) => strip.map.lanes.length === 3), '帯の名前は、どの切れ目にも出す');
  assert.equal(strips.reduce((sum, strip) => sum + strip.map.links.length, 0), 7, '切れ目をまたぐつなぎは出さない');
  assert.equal(mapStrips({ ...wide, steps: wide.steps.slice(0, 3), links: [] }).length, 1, '短い図は切らない');
  const tall = { ...wide, lanes: Array.from({ length: 10 }, (_, i) => lane(`l${i + 1}`)) };
  assert.equal(mapStrips(tall).length, 1, '帯が多くて縦が足りないときは切らない');
  assert.equal(mapStrips({ lanes: [], steps: [], links: [] }).length, 1);
});
