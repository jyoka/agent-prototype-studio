import assert from 'node:assert/strict';
import test from 'node:test';
import { addLane, addLink, addStep, COL_W, gapsWithoutSteps, LABEL_W, LANE_H, markGap, moveStep, nextId, placeAt, removeLane, removeSteps, stats, stepPosition, updateGap, updateStep } from '../../src/ui/app/workflow/model.js';
import { checkGaps, checkMap } from '../../src/server/workflow-map.js';

// 業務の流れ図の画面の決まり(src/ui/app/workflow/model.js)。画面で直した図は、サーバーの検査(workflow-map.js)を通る

const base = () => ({
  lanes: [{ id: 'l1', name: '経理担当', kind: 'person' }, { id: 'l2', name: '部長', kind: 'person' }],
  steps: [
    { id: 's1', lane: 'l1', col: 0, title: '請求書を写す', tool: '会計ソフト', input: '', output: '', frequency: '', minutes: 8, pain: '手で写す', sources: [1], by: 'ai', checkedAt: null },
    { id: 's2', lane: 'l2', col: 1, title: '承認する', tool: '', input: '', output: '', frequency: '', minutes: 0, pain: '', sources: [], by: 'ai', checkedAt: null },
  ],
  links: [{ id: 'k1', from: 's1', to: 's2', kind: 'manual', note: '' }],
});

test('置いた場所から帯と列を決める。帯の外はいちばん近い帯', () => {
  const lanes = base().lanes;
  assert.deepEqual(placeAt(stepPosition(1, 3), lanes), { lane: 'l2', col: 3 });
  assert.deepEqual(placeAt({ x: LABEL_W + COL_W * 2 + 30, y: LANE_H * 9 }, lanes), { lane: 'l2', col: 2 });
  assert.deepEqual(placeAt({ x: -500, y: -500 }, lanes), { lane: 'l1', col: 0 });
  assert.equal(placeAt({ x: 0, y: 0 }, []), null);
});

test('段を動かす: 同じ帯の同じ列に段があれば入れ替える。動かした段は人が直した段になる', () => {
  let map = addStep(base(), 'l1').map;
  map = moveStep(map, 's3', { lane: 'l1', col: 0 });
  assert.deepEqual(map.steps.find((step) => step.id === 's3'), { ...map.steps.find((step) => step.id === 's3'), lane: 'l1', col: 0, by: 'person' });
  assert.equal(map.steps.find((step) => step.id === 's1').col, 2);
});

test('足す、つなぐ、消す: id は重ならず、消した段のつなぎと穴も消える', () => {
  let map = base();
  const lane = addLane(map, '取引先', 'external');
  map = lane.map;
  assert.equal(lane.id, 'l3');
  const step = addStep(map, 'l3');
  map = step.map;
  assert.equal(step.id, 's3');
  assert.equal(step.map.steps.at(-1).col, 2);
  map = addLink(map, 's3', 's1');
  assert.equal(map.links.at(-1).id, 'k2');
  assert.equal(addLink(map, 's3', 's1'), map, '同じつなぎは足さない');
  assert.equal(addLink(map, 's1', 's1'), map, '自分へのつなぎは足さない');
  let gaps = markGap([], map.steps[0]);
  assert.equal(gaps[0].problem, '手で写す');
  gaps = updateGap(gaps, gaps[0].id, { fill: 'connect' });
  map = removeSteps(map, ['s1']);
  assert.ok(map.links.every((link) => link.from !== 's1' && link.to !== 's1'));
  assert.deepEqual(gapsWithoutSteps(gaps, map), []);
  assert.equal(removeLane(map, 'l3').lanes.length, 3, '段のある帯は消さない');
  assert.equal(removeLane(removeSteps(map, ['s3']), 'l3').lanes.length, 2);
});

test('画面で直した図と穴は、サーバーの検査を通る', () => {
  let map = addStep(addLane(base(), '取引先', 'external').map, 'l3').map;
  map = updateStep(addLink(map, 's3', 's1'), 's3', { title: '請求書を送る', minutes: 5 });
  const gaps = updateGap(markGap([], map.steps[0]), 'g1', { fill: 'agent', reason: '読んで写す仕事' });
  assert.doesNotThrow(() => checkMap(map));
  assert.doesNotThrow(() => checkGaps(gaps, map));
  const future = addStep(map, 'l1', { future: true });
  assert.equal(future.id, 'f1');
  assert.doesNotThrow(() => checkMap({ ...future.map, steps: future.map.steps.map((step) => ({ change: 'same', fill: null, from: null, ...step })) }, { future: true }));
  assert.deepEqual(stats(map, gaps), { steps: 3, minutesKnown: 13, stepsWithoutMinutes: 1, manualLinks: 2, gaps: 1, gapsWithoutFill: 0 });
  assert.equal(nextId([{ id: 'g9' }, { id: 'x' }], 'g'), 'g10');
});
