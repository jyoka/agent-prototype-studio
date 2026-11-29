import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_HEARINGS, demoHearingOf } from '../../src/server/demo-hearings.js';
import { makeFuture } from '../../src/server/workflow-map.js';
import { approvalSteps, changeCounts, compareRows, emphasisOf, fictionNote, gapRows, guessCount, keyAction, moveSlide, slidesOf, unmeasuredText } from '../../src/ui/app/workflow/present.js';

// 見せる(src/ui/app/workflow/present.js)の決まり。題材は架空

const current = () => ({
  lanes: [{ id: 'l1', name: '担当', kind: 'person' }, { id: 'l2', name: '上長', kind: 'person' }],
  steps: [
    { id: 's1', lane: 'l1', col: 0, title: '届いた書類を写す', tool: '表計算', input: '', output: '', frequency: '', minutes: 8, pain: '手で写す', sources: [1], by: 'ai', checkedAt: null },
    { id: 's2', lane: 'l1', col: 1, title: '一覧と見比べる', tool: '', input: '', output: '', frequency: '', minutes: 5, pain: '', sources: [2], by: 'ai', checkedAt: null },
    { id: 's3', lane: 'l2', col: 2, title: '承認する', tool: '', input: '', output: '', frequency: '', minutes: 0, pain: '', sources: [], by: 'ai', checkedAt: null },
  ],
  links: [{ id: 'k1', from: 's1', to: 's2', kind: 'manual', note: '' }, { id: 'k2', from: 's2', to: 's3', kind: 'email', note: '' }],
});
const gaps = () => [
  { id: 'g1', step: 's2', problem: '見比べるのに時間がかかる', reason: '読んで照らす仕事', suggested: 'agent', fill: 'agent', sources: [2], by: 'person' },
  { id: 'g2', step: 's1', problem: '写し間違える', reason: 'AI の案の理由', suggested: 'agent', fill: 'connect', sources: [1], by: 'person' },
  { id: 'g3', step: 's3', problem: '承認待ちが分からない', reason: '案の理由', suggested: 'app', fill: null, sources: [], by: 'ai' },
];
const workflow = ({ withGaps = true, withFuture = true } = {}) => {
  const map = current();
  const list = withGaps ? gaps() : [];
  return { current: map, gaps: list, future: withFuture ? makeFuture(map, list) : null, hearing: { points: 7, items: 0, demo: null } };
};

test('出す場面: 段がなければ出さない。穴がなければ穴を飛ばす。これからの図がなければ後の 2 つを飛ばす', () => {
  assert.deepEqual(slidesOf(null), []);
  assert.deepEqual(slidesOf({ current: { lanes: [], steps: [], links: [] }, gaps: [], future: null }), []);
  assert.deepEqual(slidesOf(workflow({ withFuture: false })), ['current', 'gaps']);
  assert.deepEqual(slidesOf(workflow({ withGaps: false, withFuture: false })), ['current']);
  assert.deepEqual(slidesOf(workflow({ withGaps: false })), ['current', 'future', 'compare']);
  assert.deepEqual(slidesOf(workflow()), ['current', 'gaps', 'future', 'compare']);
  assert.deepEqual(slidesOf({ ...workflow(), future: { lanes: [], steps: [], links: [] } }), ['current', 'gaps']);
});

test('キーと場面の動き: → と Space で次、← で前、Esc で戻る。端で止まる', () => {
  assert.equal(keyAction('ArrowRight'), 'next');
  assert.equal(keyAction(' '), 'next');
  assert.equal(keyAction('PageDown'), 'next');
  assert.equal(keyAction('ArrowLeft'), 'prev');
  assert.equal(keyAction('PageUp'), 'prev');
  assert.equal(keyAction('Escape'), 'exit');
  assert.equal(keyAction('Delete'), null, '消すキーは何もしない');
  assert.equal(keyAction('Enter'), null);
  assert.equal(moveSlide(0, 1, 4), 1);
  assert.equal(moveSlide(3, 1, 4), 3);
  assert.equal(moveSlide(0, -1, 4), 0);
  assert.equal(moveSlide(5, -1, 0), 0);
});

test('穴の行: 選んだ埋め方だけを出す。選ばれていない AI の案と、案と違う埋め方への案の理由は出さない', () => {
  const rows = gapRows(workflow());
  assert.deepEqual(rows.map((row) => row.id), ['g2', 'g1', 'g3'], '図の左から');
  const [copy, compare, wait] = rows;
  assert.equal(compare.fill, '新しい AI エージェント');
  assert.equal(compare.reason, '読んで照らす仕事');
  assert.equal(copy.fill, '道具をつなぐ');
  assert.equal(copy.reason, '', '案(agent)と違う埋め方には、案の理由を付けない');
  assert.equal(wait.fill, null);
  assert.equal(wait.reason, '');
  assert.ok(rows.every((row) => !JSON.stringify(row).includes('新しい app か画面')), '選ばれていない案は出さない');
  assert.equal(wait.guess, true, '元の要点のない AI の穴は推測');
  assert.equal(copy.lane, '担当');
});

test('目立たせる段: 穴の場面は穴の段、これからの場面は変わった段と新しい段。人が承認する段がある', () => {
  const wf = workflow();
  assert.equal(emphasisOf(wf, 'current'), null);
  assert.deepEqual([...emphasisOf(wf, 'gaps')].sort(), ['s1', 's2', 's3']);
  const future = [...emphasisOf(wf, 'future')].sort();
  assert.ok(future.includes('s1') && future.includes('s2') && future.includes('s2-ok'));
  assert.ok(!future.includes('s3'), '埋め方のない段は変わらない');
  assert.deepEqual(approvalSteps(wf.future), ['s2-ok']);
  assert.deepEqual(approvalSteps(null), []);
  assert.deepEqual(changeCounts(wf.future), { changed: 2, added: 1, removed: 0, approvals: 1 });
  assert.equal(guessCount(wf.current), 1);
});

test('並べて見る数: 分からない時間は足さず、測っていないと言う', () => {
  const { rows, now, next } = compareRows(workflow());
  assert.deepEqual(rows.map((row) => row.label), ['段', '手のつなぎ', '分かっている時間', '時間が分からない段']);
  assert.deepEqual(rows.find((row) => row.key === 'steps'), { key: 'steps', label: '段', now: '3', next: '4' });
  assert.equal(rows.find((row) => row.key === 'minutes').now, '13 分');
  assert.equal(rows.find((row) => row.key === 'unknown').now, '1');
  assert.match(unmeasuredText(now), /時間が分からない段が 1 あります。その段の時間は、まだ測っていない/);
  assert.match(unmeasuredText(next), /時間が分からない段が 2 あります/);
  assert.equal(unmeasuredText({ steps: 2, stepsWithoutMinutes: 0 }), '全部の段の時間が分かっています。');
  const none = compareRows({ current: { ...current(), steps: current().steps.map((step) => ({ ...step, minutes: 0 })) }, gaps: [], future: null });
  assert.equal(none.rows.find((row) => row.key === 'minutes').now, 'まだ測っていません');
  assert.equal(none.rows.find((row) => row.key === 'minutes').next, '');
});

test('架空の題材: 架空のヒアリングの要点が全部あるときだけ、架空と出す', () => {
  for (const [key, demo] of Object.entries(DEMO_HEARINGS)) {
    assert.equal(demoHearingOf(demo.points.map((text, i) => ({ n: i + 1, text }))), key);
    assert.match(demo.title, /架空/);
  }
  assert.equal(demoHearingOf(DEMO_HEARINGS.invoice.points.slice(1).map((text) => ({ text }))), null);
  assert.equal(demoHearingOf([{ text: '架空の会社で受付をする' }]), null);
  assert.equal(demoHearingOf(undefined), null);
  assert.equal(fictionNote(workflow()), null);
  const note = fictionNote({ ...workflow(), hearing: { demo: 'support' } });
  assert.equal(note.title, DEMO_HEARINGS.support.title);
  assert.match(note.text, /架空/);
  assert.equal(fictionNote({ hearing: { demo: 'unknown' } }), null);
});
