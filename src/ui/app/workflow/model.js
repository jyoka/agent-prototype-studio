// 業務の流れ図の画面の決まり: 言葉、置き方、図の直し方。React に依存しない(test/unit/workflow-ui-model.test.js で確かめる)。
// 言葉の正は src/server/workflow-map-ai.js と workflow-map.js。サーバーの部品は Node の部品を読むので、画面には写しを置く

export const LANE_KINDS = { person: '人', team: '部署', external: '外の人', system: '仕組み' };
export const LINK_KINDS = { manual: '手で写す', email: 'メール', file: 'ファイル', chat: 'チャット', meeting: '会って話す', auto: '自動' };
export const FILLS = { connect: '道具をつなぐ', agent: '新しい AI エージェント', app: '新しい app か画面', human: '人のまま' };
export const CHANGES = { same: '変えない', changed: '変える', new: '新しい', removed: 'やめる' };

// 置き方(px)。帯は横に長い帯、段は帯の中で左から右へ
export const LANE_H = 150;
export const LABEL_W = 150;
export const COL_W = 240;
export const NODE_W = 210;
export const NODE_TOP = 24;

export const laneY = (index) => index * LANE_H;
export const stepPosition = (laneIndex, col) => ({ x: LABEL_W + col * COL_W, y: laneY(laneIndex) + NODE_TOP });

// 置いた場所から、帯と列を決める(帯の外に落としたら、いちばん近い帯)
export function placeAt(position, lanes) {
  if (lanes.length === 0) return null;
  const laneIndex = Math.max(0, Math.min(lanes.length - 1, Math.floor((position.y - NODE_TOP + LANE_H / 2) / LANE_H)));
  const col = Math.max(0, Math.min(99, Math.round((position.x - LABEL_W) / COL_W)));
  return { lane: lanes[laneIndex].id, col };
}

export const lastCol = (map) => map.steps.reduce((max, step) => Math.max(max, step.col), -1);

// 次の id。prefix の後の数のいちばん大きいものの次
export function nextId(list, prefix) {
  const highest = list.reduce((max, entry) => {
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(entry.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${prefix}${highest + 1}`;
}

export function addLane(map, name = '新しい帯', kind = 'person') {
  const id = nextId(map.lanes, 'l');
  return { map: { ...map, lanes: [...map.lanes, { id, name, kind }] }, id };
}

export function addStep(map, laneId, { future = false } = {}) {
  const id = nextId(map.steps, future ? 'f' : 's');
  const step = { id, lane: laneId, col: lastCol(map) + 1, title: '新しい段', tool: '', input: '', output: '', frequency: '', minutes: 0, pain: '', sources: [], by: 'person', checkedAt: null, ...(future ? { change: 'new', fill: null, from: null } : {}) };
  return { map: { ...map, steps: [...map.steps, step] }, id };
}

export function updateStep(map, id, patch) {
  return { ...map, steps: map.steps.map((step) => (step.id === id ? { ...step, ...patch, by: 'person' } : step)) };
}

// 段を動かす。同じ帯の同じ列に別の段があれば、場所を入れ替える
export function moveStep(map, id, { lane, col }) {
  const moving = map.steps.find((step) => step.id === id);
  if (!moving || (moving.lane === lane && moving.col === col)) return map;
  const other = map.steps.find((step) => step.id !== id && step.lane === lane && step.col === col);
  return {
    ...map,
    steps: map.steps.map((step) => {
      if (step.id === id) return { ...step, lane, col, by: 'person' };
      if (other && step.id === other.id) return { ...step, lane: moving.lane, col: moving.col };
      return step;
    }),
  };
}

export function removeSteps(map, ids) {
  const gone = new Set(ids);
  return { ...map, steps: map.steps.filter((step) => !gone.has(step.id)), links: map.links.filter((link) => !gone.has(link.from) && !gone.has(link.to)) };
}

export function addLink(map, from, to) {
  if (from === to || map.links.some((link) => link.from === from && link.to === to)) return map;
  return { ...map, links: [...map.links, { id: nextId(map.links, 'k'), from, to, kind: 'manual', note: '' }] };
}

export function updateLink(map, id, patch) {
  return { ...map, links: map.links.map((link) => (link.id === id ? { ...link, ...patch } : link)) };
}

export function removeLinks(map, ids) {
  const gone = new Set(ids);
  return { ...map, links: map.links.filter((link) => !gone.has(link.id)) };
}

export function updateLane(map, id, patch) {
  return { ...map, lanes: map.lanes.map((lane) => (lane.id === id ? { ...lane, ...patch } : lane)) };
}

// 段のない帯だけを消せる(段を黙って消さない)
export function removeLane(map, id) {
  if (map.steps.some((step) => step.lane === id)) return map;
  return { ...map, lanes: map.lanes.filter((lane) => lane.id !== id) };
}

// 穴の印。1 つの段に 1 つ
export function markGap(gaps, step) {
  if (gaps.some((gap) => gap.step === step.id)) return gaps;
  return [...gaps, { id: nextId(gaps, 'g'), step: step.id, problem: step.pain || step.title, reason: '', suggested: null, fill: null, sources: step.sources ?? [], by: 'person' }];
}

export function updateGap(gaps, id, patch) {
  return gaps.map((gap) => (gap.id === id ? { ...gap, ...patch, by: 'person' } : gap));
}

export const removeGap = (gaps, id) => gaps.filter((gap) => gap.id !== id);
export const gapsWithoutSteps = (gaps, map) => gaps.filter((gap) => map.steps.some((step) => step.id === gap.step));

// 数え方(サーバーの mapStats と同じ。直している間も画面ですぐ出す)
export function stats(map, gaps = []) {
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

// 図の幅(いちばん右の段の列まで)
export const mapWidth = (map) => LABEL_W + (lastCol(map) + 2) * COL_W;
