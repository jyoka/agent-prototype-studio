import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IntentError } from './intent.js';
import { isValidProjectId, listProjects, projectPaths } from './projects.js';
import { findRecords } from './redact.js';
import { BusyError, NotFoundError } from './store.js';
import { demoHearingOf } from './demo-hearings.js';
import { FILLS, LANE_KINDS, LINK_KINDS } from './workflow-map-ai.js';

// 業務の流れ図(docs/adr/0006-tech-stack-for-running-workflows.md の前半)。
// 置き場所は .studio/workflow-map.json。.studio/ は Studio だけが書く場所で、作る AI は読み書きできない。
// 図の正はデータ: 帯(lanes)、段(steps)、つなぎ(links)、穴(gaps)。今の図(current)とこれからの図(future)は同じ形の 2 つの版。
// 「推測」の印は Studio が決める。元の要点のない段に付き、人が確かめる(checkedAt)まで外れない。AI の返事では消せない。
// 穴の埋め方(fill)は人が選ぶ。AI が出すのは案(suggested)だけ。これからの図は、今の図と選んだ埋め方から Studio が作り、人が直す。
// 記録らしいもの(名前や電話番号の形。redact.js の findRecords)は、図に入れない(整理の板と同じ)。

export const WORKFLOW_FILE = 'workflow-map.json';
const FORMAT = 1;
const LIMITS = { lanes: 12, steps: 80, links: 160, gaps: 40, col: 99, minutes: 10_000 };
const TEXT = { name: 40, title: 60, tool: 40, input: 80, output: 80, frequency: 40, pain: 120, note: 80, problem: 120, reason: 120 };
const ID = /^[a-z][a-z0-9-]{0,31}$/;
// これからの図の段の変わり方
export const CHANGES = { same: '変えない', changed: '変える', new: '新しい', removed: 'やめる' };
export const AGENT_LANE = { id: 'lane-agent', name: 'AI エージェント', kind: 'system' };

const clip = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const ints = (value, known) => (Array.isArray(value) ? [...new Set(value.filter((n) => Number.isInteger(n) && known.has(n)))] : []);

export function emptyWorkflow() {
  return { formatVersion: FORMAT, status: 'draft', rev: 0, current: emptyMap(), future: null, gaps: [], nextGap: 1, note: null, draftedAt: null, confirmedAt: null };
}

export function emptyMap() {
  return { lanes: [], steps: [], links: [] };
}

// 話に出ていない段か。元の要点を指していない段で、人が確かめていないもの
export const isGuess = (step) => (step.sources ?? []).length === 0 && !step.checkedAt && step.by !== 'person';

function refuseRecord(...texts) {
  const kinds = [...new Set(texts.flatMap((text) => findRecords(text ?? '')))];
  if (kinds.length > 0) throw new IntentError(422, 'record', `${kinds.join('や')}らしいものは省きます。流れ図には、役の名前と仕事の中身だけを書いてください。`);
}

// AI の返事を、今の図にする。形に合わないもの、帯のない段、ない段を指すつなぎと穴は捨てる。記録らしいものを含むものも捨てる。
// key は AI の名前なので、Studio が自分の id に付け替える(l1、s1 など)。「推測」と「確かめた」を AI が書く口はない
export function applyDrafted(workflow, output, knownPoints = new Set()) {
  const clean = (entry, fields) => Object.fromEntries(fields.map((field) => [field, clip(entry?.[field], TEXT[field])]));
  const laneIds = new Map();
  const lanes = [];
  for (const lane of output.lanes ?? []) {
    if (lanes.length >= LIMITS.lanes || typeof lane?.key !== 'string' || laneIds.has(lane.key) || !Object.hasOwn(LANE_KINDS, lane.kind)) continue;
    const { name } = clean(lane, ['name']);
    if (!name || findRecords(name).length > 0) continue;
    const id = `l${lanes.length + 1}`;
    laneIds.set(lane.key, id);
    lanes.push({ id, name, kind: lane.kind });
  }
  const stepIds = new Map();
  const steps = [];
  for (const step of output.steps ?? []) {
    if (steps.length >= LIMITS.steps || typeof step?.key !== 'string' || stepIds.has(step.key) || !laneIds.has(step.lane)) continue;
    const fields = clean(step, ['title', 'tool', 'input', 'output', 'frequency', 'pain']);
    if (!fields.title || findRecords(Object.values(fields).join(' ')).length > 0) continue;
    const id = `s${steps.length + 1}`;
    stepIds.set(step.key, id);
    const minutes = Number.isInteger(step.minutes) && step.minutes >= 0 ? Math.min(step.minutes, LIMITS.minutes) : 0;
    steps.push({ id, lane: laneIds.get(step.lane), col: steps.length, ...fields, minutes, sources: ints(step.sources, knownPoints), by: 'ai', checkedAt: null });
  }
  const links = [];
  const seen = new Set();
  for (const link of output.links ?? []) {
    const from = stepIds.get(link?.from);
    const to = stepIds.get(link?.to);
    if (!from || !to || from === to || seen.has(`${from}>${to}`) || links.length >= LIMITS.links) continue;
    const note = clip(link.note, TEXT.note);
    if (findRecords(note).length > 0) continue;
    seen.add(`${from}>${to}`);
    links.push({ id: `k${links.length + 1}`, from, to, kind: Object.hasOwn(LINK_KINDS, link.kind) ? link.kind : 'manual', note });
  }
  const gaps = [];
  for (const gap of output.gaps ?? []) {
    const step = stepIds.get(gap?.step);
    if (!step || gaps.length >= LIMITS.gaps) continue;
    const fields = clean(gap, ['problem', 'reason']);
    if (!fields.problem || findRecords(`${fields.problem} ${fields.reason}`).length > 0) continue;
    gaps.push({ id: `g${gaps.length + 1}`, step, ...fields, suggested: Object.hasOwn(FILLS, gap.suggested) ? gap.suggested : null, fill: null, sources: ints(gap.sources, knownPoints), by: 'ai' });
  }
  return { ...workflow, current: { lanes, steps, links }, future: null, gaps, nextGap: gaps.length + 1, draftedAt: new Date().toISOString(), note: null };
}

// 画面から届いた図を確かめる。id、帯、段、つなぎの指す先、数と長さ、記録らしいもの。直さずに断る(黙って捨てると、人が直した所が消える)
export function checkMap(map, { future = false } = {}) {
  if (!map || !Array.isArray(map.lanes) || !Array.isArray(map.steps) || !Array.isArray(map.links)) throw new IntentError(400, 'invalid', '流れ図の形が違います');
  if (map.lanes.length > LIMITS.lanes || map.steps.length > LIMITS.steps || map.links.length > LIMITS.links) throw new IntentError(409, 'too-many', `帯は ${LIMITS.lanes}、段は ${LIMITS.steps}、つなぎは ${LIMITS.links} までです`);
  const unique = (list, what) => {
    const ids = new Set();
    for (const entry of list) {
      if (typeof entry?.id !== 'string' || !ID.test(entry.id) || ids.has(entry.id)) throw new IntentError(400, 'invalid', `${what}の id が正しくありません`);
      ids.add(entry.id);
    }
    return ids;
  };
  const laneIds = unique(map.lanes, '帯');
  const stepIds = unique(map.steps, '段');
  unique(map.links, 'つなぎ');
  const lanes = map.lanes.map((lane) => {
    const name = clip(lane.name, TEXT.name);
    if (!name) throw new IntentError(400, 'invalid', '帯の名前を書いてください');
    if (!Object.hasOwn(LANE_KINDS, lane.kind)) throw new IntentError(400, 'invalid', `帯の種類は ${Object.values(LANE_KINDS).join('、')} のどれかです`);
    refuseRecord(name);
    return { id: lane.id, name, kind: lane.kind };
  });
  const steps = map.steps.map((step) => {
    if (!laneIds.has(step.lane)) throw new IntentError(400, 'invalid', '段の帯がありません');
    const fields = Object.fromEntries(['title', 'tool', 'input', 'output', 'frequency', 'pain'].map((field) => [field, clip(step[field], TEXT[field])]));
    if (!fields.title) throw new IntentError(400, 'invalid', '段の名前を書いてください');
    refuseRecord(...Object.values(fields));
    const col = Number.isInteger(step.col) ? Math.max(0, Math.min(step.col, LIMITS.col)) : 0;
    const minutes = Number.isInteger(step.minutes) && step.minutes >= 0 ? Math.min(step.minutes, LIMITS.minutes) : 0;
    const base = {
      id: step.id,
      lane: step.lane,
      col,
      ...fields,
      minutes,
      sources: Array.isArray(step.sources) ? step.sources.filter(Number.isInteger).slice(0, 20) : [],
      by: step.by === 'ai' ? 'ai' : 'person',
      checkedAt: typeof step.checkedAt === 'string' ? step.checkedAt : null,
    };
    if (!future) return base;
    return {
      ...base,
      change: Object.hasOwn(CHANGES, step.change) ? step.change : 'same',
      fill: Object.hasOwn(FILLS, step.fill) ? step.fill : null,
      from: typeof step.from === 'string' ? step.from : null,
    };
  });
  const links = map.links.map((link) => {
    if (!stepIds.has(link.from) || !stepIds.has(link.to) || link.from === link.to) throw new IntentError(400, 'invalid', 'つなぎの先の段がありません');
    const note = clip(link.note, TEXT.note);
    refuseRecord(note);
    return { id: link.id, from: link.from, to: link.to, kind: Object.hasOwn(LINK_KINDS, link.kind) ? link.kind : 'manual', note };
  });
  return { lanes, steps, links };
}

export function checkGaps(gaps, map) {
  if (!Array.isArray(gaps) || gaps.length > LIMITS.gaps) throw new IntentError(400, 'invalid', `穴は ${LIMITS.gaps} までです`);
  const stepIds = new Set(map.steps.map((step) => step.id));
  const ids = new Set();
  return gaps.map((gap) => {
    if (typeof gap?.id !== 'string' || !ID.test(gap.id) || ids.has(gap.id)) throw new IntentError(400, 'invalid', '穴の id が正しくありません');
    ids.add(gap.id);
    if (!stepIds.has(gap.step)) throw new IntentError(400, 'invalid', '穴の段がありません');
    const problem = clip(gap.problem, TEXT.problem);
    const reason = clip(gap.reason, TEXT.reason);
    if (!problem) throw new IntentError(400, 'invalid', '穴の中身を書いてください');
    refuseRecord(problem, reason);
    return {
      id: gap.id,
      step: gap.step,
      problem,
      reason,
      suggested: Object.hasOwn(FILLS, gap.suggested) ? gap.suggested : null,
      fill: gap.fill === null || gap.fill === undefined ? null : Object.hasOwn(FILLS, gap.fill) ? gap.fill : null,
      sources: Array.isArray(gap.sources) ? gap.sources.filter(Number.isInteger).slice(0, 20) : [],
      by: gap.by === 'ai' ? 'ai' : 'person',
    };
  });
}

// 今の図と、人が選んだ埋め方から、これからの図を作る。人が直す前の下書き。
// connect: 段は残し、手で受け渡していたつなぎを自動にする。agent: 段を AI エージェントの帯に移し、元の帯に「確かめて承認する」段を足す(原則 11)。
// app: 段の道具を新しい画面にする。human と埋め方のない穴: 変えない
export function makeFuture(current, gaps) {
  const fillOf = new Map(gaps.filter((gap) => gap.fill).map((gap) => [gap.step, gap.fill]));
  const needsAgent = [...fillOf.values()].includes('agent');
  const lanes = [...current.lanes.map((lane) => ({ ...lane })), ...(needsAgent && !current.lanes.some((lane) => lane.id === AGENT_LANE.id) ? [{ ...AGENT_LANE }] : [])];
  const steps = [];
  const approvals = new Map();
  for (const step of current.steps) {
    const fill = fillOf.get(step.id) ?? null;
    const base = { ...step, from: step.id, fill, change: 'same' };
    if (fill === 'connect') steps.push({ ...base, change: 'changed', pain: '', input: step.input, tool: step.tool ? `${step.tool}(つなぐ)` : 'つなぐ' });
    else if (fill === 'app') steps.push({ ...base, change: 'changed', pain: '', tool: '新しい画面' });
    else if (fill === 'agent') {
      steps.push({ ...base, change: 'changed', pain: '', lane: AGENT_LANE.id, tool: 'AI エージェント', by: 'person', checkedAt: null });
      const okId = `${step.id}-ok`.slice(0, 32);
      approvals.set(step.id, okId);
      steps.push({ id: okId, lane: step.lane, col: step.col, title: 'AI エージェントの結果を確かめて承認する', tool: 'Studio', input: `AI エージェントの結果(${step.title.slice(0, 40)})`.slice(0, 80), output: step.output, frequency: step.frequency, minutes: 0, pain: '', sources: [], by: 'person', checkedAt: null, change: 'new', fill: null, from: null });
    } else steps.push(base);
  }
  const links = [];
  for (const link of current.links) {
    const fromFill = fillOf.get(link.from);
    const toFill = fillOf.get(link.to);
    // 承認の段を足した段から出るつなぎは、承認の段から出す
    const from = approvals.get(link.from) ?? link.from;
    const kind = fromFill === 'connect' || toFill === 'connect' || toFill === 'agent' ? 'auto' : link.kind;
    links.push({ ...link, from, kind });
  }
  for (const [stepId, okId] of approvals) links.push({ id: `${okId}-k`.slice(0, 32), from: stepId, to: okId, kind: 'auto', note: '結果を渡す' });
  return { lanes, steps, links };
}

// 数え方。分かっている時間だけを足す(分からない段は 0 で、足していないと言う)
export function mapStats(map, gaps = []) {
  const known = map.steps.filter((step) => step.minutes > 0);
  return {
    steps: map.steps.length,
    minutesKnown: known.reduce((sum, step) => sum + step.minutes, 0),
    stepsWithoutMinutes: map.steps.length - known.length,
    manualLinks: map.links.filter((link) => link.kind !== 'auto').length,
    gaps: gaps.length,
    gapsWithoutFill: gaps.filter((gap) => !gap.fill).length,
  };
}

export function workflowView(workflow) {
  const mark = (map) => ({ ...map, steps: map.steps.map((step) => ({ ...step, guess: isGuess(step) })) });
  return {
    ...workflow,
    current: mark(workflow.current),
    future: workflow.future ? mark(workflow.future) : null,
    stats: { current: mapStats(workflow.current, workflow.gaps), future: workflow.future ? mapStats(workflow.future) : null },
  };
}

export class ProjectWorkflows {
  // ai は流れ図を描く AI(workflow-map-ai.js)。organizeOf(id) は整理の板(organize.js)。aiMode と consent と talkGate は整理の板と同じ
  constructor({ home, store, ai, consent, aiMode, organizeOf = () => null, talkGate = () => {}, onWrite = () => {}, log = () => {} }) {
    this.home = home;
    this.store = store;
    this.ai = ai;
    this.consent = consent;
    this.aiMode = aiMode;
    this.organizeOf = organizeOf;
    this.talkGate = talkGate;
    this.onWrite = onWrite;
    this.log = log;
    this.records = new Map();
    this.calling = new Map();
    this.queues = new Map();
    this.closed = false;
  }

  file(id) {
    return path.join(projectPaths(this.home, id).studio, WORKFLOW_FILE);
  }

  async load() {
    for (const project of await listProjects(this.home)) {
      try {
        const workflow = JSON.parse(await fs.readFile(this.file(project.id), 'utf8'));
        if (workflow?.formatVersion !== FORMAT) continue;
        // 読めない図は使わない(次に書くと置き換わる)
        checkMap(workflow.current);
        if (workflow.future) checkMap(workflow.future, { future: true });
        checkGaps(workflow.gaps, workflow.current);
        this.records.set(project.id, workflow);
      } catch (error) {
        if (error.code !== 'ENOENT') this.log(`流れ図を読めませんでした: ${project.id}(${error.message})`);
      }
    }
  }

  async write(id, workflow) {
    if (this.closed) return;
    await this.store.requireProject(id);
    const file = this.file(id);
    workflow.updatedAt = new Date().toISOString();
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmp, `${JSON.stringify(workflow, null, 2)}\n`);
    await fs.rename(tmp, file);
    this.records.set(id, workflow);
    this.onWrite(id);
  }

  summary(id) {
    const workflow = this.records.get(id);
    return { status: workflow?.status ?? 'none', steps: workflow?.current.steps.length ?? 0, future: Boolean(workflow?.future), updatedAt: workflow?.updatedAt ?? null };
  }

  async requireProject(id) {
    if (!isValidProjectId(id)) throw new NotFoundError(`プロジェクトがありません: ${id}`);
    return this.store.requireProject(id);
  }

  viewOf(id) {
    const workflow = this.records.get(id);
    const base = workflow ? workflowView(workflow) : { ...workflowView(emptyWorkflow()), status: 'none' };
    const board = this.organizeOf(id);
    return { ...base, thinking: this.calling.has(id), ai: this.aiMode(id), hearing: { points: board?.points?.length ?? 0, items: board?.items?.length ?? 0, demo: demoHearingOf(board?.points) } };
  }

  async view(id) {
    await this.requireProject(id);
    return this.viewOf(id);
  }

  // 書き換えを 1 つずつ通す。keepMark でなければ「確かめた」の印を外す
  async change(id, work, { keepMark = false } = {}) {
    await this.requireProject(id);
    this.talkGate(id);
    const run = async () => {
      await this.requireProject(id);
      const workflow = this.records.get(id) ?? emptyWorkflow();
      const next = work(workflow);
      next.rev = workflow.rev + 1;
      if (!keepMark) {
        next.status = 'draft';
        next.confirmedAt = null;
      }
      await this.write(id, next);
      return this.viewOf(id);
    };
    const result = (this.queues.get(id) ?? Promise.resolve()).then(run, run);
    this.queues.set(id, result.catch(() => {}));
    return result;
  }

  // 画面で直した図を置く。rev は読んでいた版。読んだ後に図が変わっていたら断る(人の直しを黙って上書きしない)
  save(id, { rev, current, future, gaps } = {}) {
    return this.change(id, (workflow) => {
      if (this.calling.has(id)) throw new BusyError('流れ図を描いているところです。終わってから直してください');
      if (rev !== workflow.rev) throw new IntentError(409, 'stale-map', '読んだ後に流れ図が変わりました。読み直してから直してください');
      const nextCurrent = current === undefined ? workflow.current : checkMap(current);
      const nextGaps = gaps === undefined ? workflow.gaps : checkGaps(gaps, nextCurrent);
      const nextFuture = future === undefined ? workflow.future : future === null ? null : checkMap(future, { future: true });
      const highest = nextGaps.reduce((max, gap) => Math.max(max, Number(/^g(\d+)$/.exec(gap.id)?.[1] ?? 0)), 0);
      return { ...workflow, current: nextCurrent, gaps: nextGaps, future: nextFuture, nextGap: Math.max(workflow.nextGap, highest + 1), note: null };
    });
  }

  // 今の図と選んだ埋め方から、これからの図を作り直す。前のこれからの図は置き換わる(rev で、読んだ版に対してだけ)
  future(id, { rev } = {}) {
    return this.change(id, (workflow) => {
      if (rev !== workflow.rev) throw new IntentError(409, 'stale-map', '読んだ後に流れ図が変わりました。読み直してから押してください');
      if (workflow.current.steps.length === 0) throw new IntentError(409, 'no-steps', '先に、今の流れ図を描いてください');
      return { ...workflow, future: makeFuture(workflow.current, workflow.gaps), note: null };
    });
  }

  // 決める人が「この流れで合っている」を押したときだけ呼ぶ。「確かめた」の印を付ける唯一の所
  confirm(id, { rev } = {}) {
    return this.change(id, (workflow) => {
      if (rev !== workflow.rev) throw new IntentError(409, 'stale-map', '読んだ後に流れ図が変わりました。読み直してから押してください');
      if (workflow.current.steps.length === 0) throw new IntentError(409, 'no-steps', '流れ図に段がありません');
      return { ...workflow, status: 'confirmed', confirmedAt: new Date().toISOString(), note: null };
    }, { keepMark: true });
  }

  // 整理の板から、今の図の下書きを描く。1 回押すと 1 回呼ぶ。人が直した段があれば、replace を付けたときだけ置き換える
  async draft(id, { replace = false } = {}) {
    await this.requireProject(id);
    if (this.calling.has(id)) throw new BusyError('流れ図を描いているところです。終わるか止めるまで待ってください');
    this.talkGate(id);
    const mode = this.aiMode(id);
    if (!mode) throw new IntentError(409, 'no-ai', '今は AI を使えません。流れ図に、手で帯と段を足してください');
    if (mode === 'real') this.consent.require('workflow');
    const board = this.organizeOf(id);
    if (!board || (board.points?.length ?? 0) === 0) throw new IntentError(400, 'no-hearing', '先に、ヒアリングの要点を整理の板に打ってください');
    const existing = this.records.get(id);
    if (!replace && existing?.current.steps.some((step) => step.by === 'person')) throw new IntentError(409, 'has-edits', '人が直した段があります。置き換えるときは、もう一度「描き直す」を押してください');
    const controller = new AbortController();
    this.calling.set(id, controller);
    try {
      let output = null;
      let note = null;
      try {
        output = await this.ai.draft({ points: board.points, items: board.items ?? [], signal: controller.signal });
      } catch (error) {
        this.log(`流れ図を描く AI の返事を使えませんでした: ${id}(${error.code ?? 'failed'})`);
        note = error.code === 'cancelled' ? '止めました。流れ図は、そのまま残っています。' : 'AI の返事を使えませんでした。流れ図は、そのまま残っています。もう一度押すか、手で段を足してください。';
      }
      const known = new Set(board.points.map((point) => point.n));
      await this.change(id, (current) => (output ? applyDrafted(current, output, known) : { ...current, note }), { keepMark: !output });
    } finally {
      this.calling.delete(id);
    }
    return this.viewOf(id);
  }

  cancel(id) {
    const controller = this.calling.get(id);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  async forget(id) {
    await this.queues.get(id);
    this.queues.delete(id);
    this.records.delete(id);
  }

  async close() {
    this.closed = true;
    for (const controller of this.calling.values()) controller.abort();
    await this.ai.close();
  }
}
