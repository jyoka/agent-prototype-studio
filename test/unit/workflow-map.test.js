import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { STUDIO_ROOT } from '../../src/server/config.js';
import { AGENT_LANE, applyDrafted, checkMap, emptyWorkflow, makeFuture, mapStats, ProjectWorkflows, WORKFLOW_FILE } from '../../src/server/workflow-map.js';
import { buildWorkflowArgs, createWorkflowMapAi, workflowInput, workflowOutputProblem } from '../../src/server/workflow-map-ai.js';

// 業務の流れ図(src/server/workflow-map.js、ADR-0006 の前半)。実モデルは呼ばない。
const FAKE = path.join(STUDIO_ROOT, 'test', 'fixtures', 'fake-claude.js');
const posixOnly = { skip: process.platform === 'win32' ? '偽の claude を直接起動するため' : false };

const board = (texts) => ({ points: texts.map((text, index) => ({ n: index + 1, text })), items: [] });

async function workflows(t, { hearing = board(['応募を kintone に入れる', '応募者に日程のメールを送る']), mode = 'real', consent = { require() {} } } = {}) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-workflow-unit-'));
  const ai = createWorkflowMapAi({ connection: { command: FAKE, prefixArgs: [], kind: 'claude' }, env: { PATH: process.env.PATH, HOME: home } });
  const boards = new Map([['p', hearing]]);
  const flows = new ProjectWorkflows({ home, store: { requireProject: async () => ({}) }, ai, consent, aiMode: () => mode, organizeOf: (id) => boards.get(id) ?? null });
  t.after(async () => {
    await flows.close();
    await fs.rm(home, { recursive: true, force: true });
  });
  return { flows, home, boards };
}

// 今の図の小さな例(帯 2 つ、段 3 つ、つなぎ 2 つ)
const sample = () => ({
  lanes: [{ id: 'l1', name: '採用担当', kind: 'person' }, { id: 'l2', name: '面接官', kind: 'team' }],
  steps: [
    { id: 's1', lane: 'l1', col: 0, title: '応募を Excel に写す', tool: 'Excel', input: '応募のメール', output: '応募者の一覧', frequency: '毎日', minutes: 20, pain: '手で写す', sources: [1], by: 'ai', checkedAt: null },
    { id: 's2', lane: 'l1', col: 1, title: '書類を読んでまとめる', tool: 'メール', input: '履歴書', output: 'まとめ', frequency: '毎日', minutes: 30, pain: '', sources: [2], by: 'ai', checkedAt: null },
    { id: 's3', lane: 'l2', col: 2, title: '面接するか決める', tool: 'Slack', input: 'まとめ', output: '決めたこと', frequency: '', minutes: 0, pain: '', sources: [], by: 'ai', checkedAt: null },
  ],
  links: [{ id: 'k1', from: 's1', to: 's2', kind: 'manual', note: '' }, { id: 'k2', from: 's2', to: 's3', kind: 'chat', note: '' }],
});

test('偽の claude の下書き: 帯のない段、同じ key、ない段を指すつなぎと穴を捨て、元の要点のない段に「推測」を付ける', posixOnly, async (t) => {
  const { flows } = await workflows(t);
  const view = await flows.draft('p');

  assert.deepEqual(view.current.lanes.map((lane) => lane.name), ['採用担当', '応募者']);
  assert.deepEqual(view.current.steps.map((step) => step.title), ['応募を kintone に入れる', '応募者に日程のメールを送る', '偽の話に出ていない段']);
  assert.deepEqual(view.current.steps.map((step) => step.id), ['s1', 's2', 's3']);
  assert.equal(view.current.steps.find((step) => step.title === '偽の話に出ていない段').guess, true);
  assert.equal(view.current.steps[0].guess, false);
  assert.deepEqual(view.current.steps[0].sources, [1]);
  assert.equal(view.current.steps[0].minutes, 15);
  // ない段を指すつなぎは捨てる。残るのは段どうしのつなぎだけ
  assert.ok(view.current.links.every((link) => ['s1', 's2', 's3'].includes(link.from) && ['s1', 's2', 's3'].includes(link.to)));
  // 穴は案だけ。埋め方は人が選ぶまで空
  assert.equal(view.gaps.length, 1);
  assert.equal(view.gaps[0].step, 's1');
  assert.equal(view.gaps[0].suggested, 'connect');
  assert.equal(view.gaps[0].fill, null);
  assert.equal(view.status, 'draft');
  assert.equal(view.stats.current.gapsWithoutFill, 1);
});

test('記録らしいものを含む段は、図に入れない', posixOnly, async (t) => {
  const { flows } = await workflows(t, { hearing: board(['応募を受ける', '[記録を返す] 連絡する']) });
  const view = await flows.draft('p');
  assert.ok(view.current.steps.every((step) => !step.title.includes('090')));
});

test('形が 1 回壊れたらやり直し、2 回とも壊れたら図を変えずに知らせる', posixOnly, async (t) => {
  const once = await workflows(t, { hearing: board(['[流れ図が一度壊れる] 応募を受ける']) });
  const view = await once.flows.draft('p');
  assert.ok(view.current.steps.length > 0);

  const twice = await workflows(t, { hearing: board(['[流れ図が壊れる] 応募を受ける']) });
  const broken = await twice.flows.draft('p');
  assert.equal(broken.current.steps.length, 0);
  assert.match(broken.note, /使えませんでした/);
});

test('描く前の決まり: 要点がなければ断る。AI がなければ断る。本物の AI は同意の前に断る', posixOnly, async (t) => {
  const empty = await workflows(t, { hearing: board([]) });
  await assert.rejects(empty.flows.draft('p'), { code: 'no-hearing' });
  const none = await workflows(t, { mode: null });
  await assert.rejects(none.flows.draft('p'), { code: 'no-ai' });
  const refused = await workflows(t, { consent: { require(use) { throw Object.assign(new Error(use), { code: 'consent-required' }); } } });
  await assert.rejects(refused.flows.draft('p'), { code: 'consent-required', message: 'workflow' });
});

test('人が直した段があれば、描き直しは replace を付けたときだけ', posixOnly, async (t) => {
  const { flows } = await workflows(t);
  let view = await flows.draft('p');
  const edited = { ...view.current, steps: view.current.steps.map((step, index) => (index === 0 ? { ...step, title: '人が直した段', by: 'person' } : step)) };
  view = await flows.save('p', { rev: view.rev, current: edited });
  await assert.rejects(flows.draft('p'), { code: 'has-edits' });
  view = await flows.draft('p', { replace: true });
  assert.ok(!view.current.steps.some((step) => step.title === '人が直した段'));
});

test('直した図を置く: 読んだ版が古ければ断る。記録らしいものと、ない帯やない段を指すものは断る。ファイルに残り、読み直せる', async (t) => {
  const { flows, home } = await workflows(t);
  let view = await flows.save('p', { rev: 0, current: sample(), gaps: [{ id: 'g1', step: 's2', problem: '読むのに時間がかかる', reason: '', suggested: 'agent', fill: 'agent', sources: [2], by: 'person' }] });
  assert.equal(view.rev, 1);
  await assert.rejects(flows.save('p', { rev: 0, current: sample() }), { code: 'stale-map' });
  await assert.rejects(flows.save('p', { rev: 1, current: { ...sample(), steps: [...sample().steps, { ...sample().steps[0], id: 's9', title: '090-1234-5678 に電話する' }] } }), { code: 'record' });
  await assert.rejects(flows.save('p', { rev: 1, current: { ...sample(), steps: [{ ...sample().steps[0], lane: 'nope' }] } }), { code: 'invalid' });
  await assert.rejects(flows.save('p', { rev: 1, current: { ...sample(), links: [{ id: 'k9', from: 's1', to: 'nope', kind: 'manual', note: '' }] } }), { code: 'invalid' });
  await assert.rejects(flows.save('p', { rev: 1, gaps: [{ id: 'g2', step: 'nope', problem: '穴', reason: '' }] }), { code: 'invalid' });

  const saved = JSON.parse(await fs.readFile(path.join(home, 'projects', 'p', '.studio', WORKFLOW_FILE), 'utf8'));
  assert.equal(saved.current.steps.length, 3);
  assert.equal(saved.gaps[0].fill, 'agent');

  const again = new ProjectWorkflows({ home, store: { requireProject: async () => ({}) }, ai: { close: async () => {} }, consent: {}, aiMode: () => null });
  // load は projects/ の一覧を読む。ここではファイルを直接読めることだけを確かめる
  again.records.set('p', saved);
  view = await again.view('p');
  assert.equal(view.current.steps[2].guess, true);
  assert.equal(view.stats.current.minutesKnown, 50);
  assert.equal(view.stats.current.stepsWithoutMinutes, 1);
});

test('これからの図: つなぐ所は自動に、AI エージェントの段は帯を移して承認の段を足し、新しい画面は道具を替える', () => {
  const current = sample();
  const gaps = [
    { id: 'g1', step: 's1', problem: '手で写す', reason: '', suggested: 'connect', fill: 'connect', sources: [], by: 'ai' },
    { id: 'g2', step: 's2', problem: '読むのに時間がかかる', reason: '', suggested: 'agent', fill: 'agent', sources: [], by: 'ai' },
    { id: 'g3', step: 's3', problem: '決めた結果を探す', reason: '', suggested: 'app', fill: null, sources: [], by: 'ai' },
  ];
  const future = makeFuture(current, gaps);

  assert.ok(future.lanes.some((lane) => lane.id === AGENT_LANE.id));
  const s1 = future.steps.find((step) => step.id === 's1');
  assert.equal(s1.change, 'changed');
  assert.equal(s1.fill, 'connect');
  const s2 = future.steps.find((step) => step.id === 's2');
  assert.equal(s2.lane, AGENT_LANE.id);
  const ok = future.steps.find((step) => step.id === 's2-ok');
  assert.equal(ok.change, 'new');
  assert.equal(ok.lane, 'l1');
  assert.match(ok.title, /承認/);
  // 埋め方を選んでいない穴の段は変えない
  assert.equal(future.steps.find((step) => step.id === 's3').change, 'same');
  // 写していた所と AI に渡す所は自動のつなぎ。AI の段から出ていたつなぎは、承認の段から出る
  assert.equal(future.links.find((link) => link.id === 'k1').kind, 'auto');
  assert.equal(future.links.find((link) => link.id === 'k2').from, 's2-ok');
  assert.ok(future.links.some((link) => link.from === 's2' && link.to === 's2-ok'));
  // 作った図は、画面から置くときの検査も通る
  assert.doesNotThrow(() => checkMap(future, { future: true }));
  assert.equal(mapStats(future).steps, 4);
});

test('これからの図を作る口と、確かめる口: 読んだ版でだけ。確かめた印は直すと外れる', async (t) => {
  const { flows } = await workflows(t);
  let view = await flows.save('p', { rev: 0, current: sample(), gaps: [{ id: 'g1', step: 's1', problem: '手で写す', reason: '', fill: 'connect' }] });
  await assert.rejects(flows.future('p', { rev: 0 }), { code: 'stale-map' });
  view = await flows.future('p', { rev: view.rev });
  assert.equal(view.future.steps.find((step) => step.id === 's1').fill, 'connect');
  view = await flows.confirm('p', { rev: view.rev });
  assert.equal(view.status, 'confirmed');
  view = await flows.save('p', { rev: view.rev, current: sample() });
  assert.equal(view.status, 'draft');
  assert.equal(view.confirmedAt, null);
});

test('流れ図を描く AI の起動と材料: 道具を渡さず、要点を 1 行ずつ渡す', () => {
  const args = buildWorkflowArgs();
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(args.includes('--restricted') && args.includes('--safe-mode'));
  const input = workflowInput({ points: [{ n: 1, text: '応募を\n受ける' }], items: [{ column: 'user', text: '採用担当', sources: [1] }] });
  assert.match(input, /\[要点 1\] 応募を 受ける/);
  assert.match(input, /\[使う人\] 採用担当\(元の要点 1\)/);
  assert.equal(workflowOutputProblem({ lanes: [], steps: [], links: [], gaps: [] }), '帯に載った段がなかった');
  assert.equal(applyDrafted(emptyWorkflow(), { lanes: [], steps: [], links: [], gaps: [] }).current.steps.length, 0);
});
