import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INITIAL_FRAME,
  getFrame,
  resetFrameForTest,
  setCompactOpen,
  setDrawer,
  setNext,
  setNowLine,
  setProject,
  setRail,
  setTrialOpen,
  subscribeFrame,
} from '../../src/ui/app/store.js';

// 画面の枠の状態(src/ui/app/store.js。docs/design/react-migration.md の 6 節)。studio.js が書き、React の枠が読む

test('はじめは決まった形で、引き出しは閉じ、段の道筋は空', () => {
  resetFrameForTest();
  const frame = getFrame();
  assert.equal(frame, INITIAL_FRAME);
  assert.deepEqual(Object.keys(frame).sort(), ['compactOpen', 'drawer', 'next', 'now', 'projectId', 'rail', 'trialOpen']);
  assert.equal(frame.drawer, null);
  assert.equal(frame.rail.mode, 'stages');
  assert.deepEqual(frame.rail.stages, {});
  assert.equal(frame.next.go, null);
  assert.throws(() => { frame.drawer = 'mechanism'; }, TypeError, '状態は直接書き換えられない');
});

test('変える関数は、変えた部分だけを新しくし、読む側に知らせる', (t) => {
  resetFrameForTest();
  const calls = [];
  const stop = subscribeFrame(() => calls.push(getFrame()));
  t.after(stop);

  setDrawer('mechanism');
  assert.equal(getFrame().drawer, 'mechanism');
  assert.equal(calls.length, 1);
  // ほかの部分は前と同じもの(React は同じものなら描き直さない)
  assert.equal(getFrame().rail, INITIAL_FRAME.rail);

  // 同じ値なら知らせない
  setDrawer('mechanism');
  assert.equal(calls.length, 1);

  setDrawer(undefined);
  assert.equal(getFrame().drawer, null);
  setCompactOpen(1);
  assert.equal(getFrame().compactOpen, true);
  setTrialOpen(true);
  setProject('sample-library');
  assert.equal(getFrame().projectId, 'sample-library');
  setProject(undefined);
  assert.equal(getFrame().projectId, null);
  assert.equal(calls.length, 6);
});

test('段の道筋、今の行、次の一手は、渡したものをそのまま持つ', () => {
  resetFrameForTest();
  const rail = { ...INITIAL_FRAME.rail, current: 'build', count: '5 / 9 段' };
  setRail(rail);
  assert.equal(getFrame().rail, rail);
  const now = { ...INITIAL_FRAME.now, actors: { you: { text: 'あなたの番', active: true } }, others: 3 };
  setNowLine(now);
  assert.equal(getFrame().now, now);
  const run = () => {};
  setNext({ ...INITIAL_FRAME.next, text: '試作品で動きを試せます。', go: { label: '試す', run } });
  assert.equal(getFrame().next.go.run, run);
  assert.equal(getFrame().rail, rail, '別の部分を変えても、前のものは変わらない');
});

test('知らせを受けている間に変えても、知らせが重なって止まらない', (t) => {
  resetFrameForTest();
  let calls = 0;
  const stop = subscribeFrame(() => {
    calls += 1;
    // 描いたことで起きた出来事から、もう一度書く(引き出しを閉じたらまとめた道筋も閉じる、など)
    if (getFrame().drawer === 'materials') setCompactOpen(true);
  });
  t.after(stop);
  setDrawer('materials');
  assert.equal(getFrame().compactOpen, true);
  assert.equal(calls, 2);
});
