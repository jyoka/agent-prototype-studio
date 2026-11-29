// まとめを書き出す: 会の後にお客さんへ渡す、業務の流れのまとめ。React に依存しない(test/unit/workflow-summary.test.js で確かめる)。
// 中身の順: 題と日付、題材が架空か、聞き取った要点と確かめたもの、今の流れ、穴と埋め方、これからの流れ、数、決まっていないこと。
// 印刷する画面(Summary.jsx)と Markdown は、同じ summaryOf の中身から作る(同じ文になる)。
// お客さんに見せる画面の決まり(docs/vision.md の 7 節): 開発の言葉を出さない。推測には印を付ける。架空の題材なら架空と出す
import { findRecords } from '../../../server/redact.js';
import { CHANGES, COL_W, FILLS, LABEL_W, LANE_H, NODE_W, stats } from './model.js';
import { approvalSteps, compareRows, fictionNote, gapRows, isGuess, unmeasuredText } from './present.js';

// 整理の板の欄の名前(正は src/server/organize-ai.js の COLUMNS。サーバーの部品は Node の部品を読むので、画面には写しを置く)
export const COLUMNS = { requirement: '要求', user: '使う人', scene: '場面', rule: '決まりごと', data: 'データ' };

export const TITLE = '業務の流れのまとめ';
export const SECTIONS = {
  hearing: '聞き取った要点',
  current: '今の流れ',
  gaps: '穴と埋め方',
  future: 'これからの流れ',
  numbers: '数',
  open: 'まだ決まっていないこと',
};

// 記録らしいもの(名前や電話番号の形)は、まとめに出さない。サーバーで断っているが、渡す紙なので、ここでも省く
const OMITTED = '(個人の記録らしいので省きました)';
const safe = (text) => {
  const value = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  return value && findRecords(value).length > 0 ? OMITTED : value;
};

const pad = (n) => String(n).padStart(2, '0');
export const dateText = (date) => `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// 段を、図の左から右へ(同じ列なら上の帯から)並べる。同じ列の新しい段(承認する段など)は、元の段の後に置く
function orderedSteps(map) {
  const laneIndex = new Map(map.lanes.map((lane, index) => [lane.id, index]));
  const added = (step) => (step.change === 'new' ? 1 : 0);
  return [...map.steps].sort((a, b) => a.col - b.col || added(a) - added(b) || (laneIndex.get(a.lane) ?? 0) - (laneIndex.get(b.lane) ?? 0));
}

function stepRows(map, { future = false, approvals = new Set() } = {}) {
  const lanes = new Map(map.lanes.map((lane) => [lane.id, lane.name]));
  return orderedSteps(map).map((step, index) => {
    const marks = [];
    if (isGuess(step)) marks.push('推測');
    if (future && approvals.has(step.id)) marks.push('人が承認する');
    return {
      id: step.id,
      order: index + 1,
      lane: safe(lanes.get(step.lane) ?? ''),
      title: safe(step.title),
      tool: safe(step.tool),
      minutes: step.minutes > 0 ? `${step.minutes} 分` : 'まだ測っていません',
      frequency: safe(step.frequency),
      change: future ? CHANGES[step.change] ?? CHANGES.same : '',
      fill: future && step.fill && step.fill !== 'human' ? FILLS[step.fill] : '',
      marks,
    };
  });
}

// 整理の板の要点と項目。確かめたものは、決める人が「この理解で合っている」を押した板か、1 つずつ確かめた項目
function hearingOf(board) {
  const points = (board?.points ?? []).map((point) => ({ n: point.n, text: safe(point.text) }));
  const confirmed = board?.status === 'confirmed';
  const items = (board?.items ?? []).map((item) => {
    const guess = item.sources.length === 0 && !item.checkedAt;
    const mark = confirmed || item.checkedAt ? '確かめた' : guess ? '推測' : 'まだ確かめていない';
    return { id: item.id, column: COLUMNS[item.column] ?? '', text: safe(item.text), sources: item.sources ?? [], mark };
  });
  return { points, items, confirmed, confirmedAt: board?.confirmedAt ?? null };
}

// まとめの中身。wf は流れ図(GET /workflow の形)、board は整理の板(GET /organize の形、なければ null)、date は書き出した日
export function summaryOf({ wf, board = null, date = new Date() }) {
  const fiction = fictionNote(wf);
  const approvals = new Set(approvalSteps(wf.future));
  const gaps = gapRows(wf).map((row) => ({ ...row, title: safe(row.title), lane: safe(row.lane), problem: safe(row.problem), reason: safe(row.reason) }));
  const current = stepRows(wf.current);
  const future = wf.future && wf.future.steps.length > 0 ? stepRows(wf.future, { future: true, approvals }) : null;
  const numbers = compareRows(wf);
  const nowCounts = stats(wf.current, wf.gaps);
  const guesses = [
    ...current.filter((row) => row.marks.includes('推測')).map((row) => ({ map: '今の流れ', title: row.title })),
    ...(future ?? []).filter((row) => row.marks.includes('推測')).map((row) => ({ map: 'これからの流れ', title: row.title })),
  ];
  const hearing = hearingOf(board);
  return {
    title: TITLE,
    subject: fiction?.title ?? '',
    date: dateText(date),
    dateKey: dateKey(date),
    fiction,
    confirmed: wf.status === 'confirmed',
    hearing,
    current,
    gaps,
    future,
    numbers: {
      rows: numbers.rows.map((row) => ({ ...row, next: future ? row.next : 'まだありません' })),
      now: unmeasuredText(numbers.now),
      next: future && numbers.next ? unmeasuredText(numbers.next) : '',
      guesses: guesses.length,
      gaps: nowCounts.gaps,
      gapsWithoutFill: nowCounts.gapsWithoutFill,
    },
    open: {
      guesses,
      gapsWithoutFill: gaps.filter((gap) => !gap.fill).map((gap) => gap.title),
      hearingGuesses: hearing.items.filter((item) => item.mark === '推測').map((item) => item.text),
      mapNotConfirmed: !(wf.status === 'confirmed'),
      hearingNotConfirmed: hearing.points.length > 0 && !hearing.confirmed,
    },
  };
}

// まとめの中の文。印刷する画面も Markdown も、この文を使う
export const TEXT = {
  fiction: (summary) => `この流れ図は架空の例です。会社も人も架空で、実在の会社とは関係ありません。題材: ${summary.fiction.title}`,
  mapStatus: (summary) => (summary.confirmed ? '流れ図は、決める人が「この流れで合っている」と確かめました。' : '流れ図は、まだ決める人が確かめていません。'),
  hearingStatus: (hearing) => (hearing.confirmed ? '整理した項目は、決める人が「この理解で合っている」と確かめました。' : '整理した項目は、まだ決める人がまとめて確かめていません。'),
  noPoints: 'まだ聞き取った要点がありません。',
  noItems: 'まだ要点を整理していません。',
  noSteps: 'まだ今の流れを描いていません。',
  noGaps: '穴の印はありません。',
  noFuture: 'まだこれからの流れを作っていません。穴の埋め方を選んでから作ります。',
  noFill: 'まだ決めていません',
  guessLegend: '「推測」の印の段は、話に出ていない段です。推測で描きました。合っているかを確かめてください。',
  approvalLegend: '「人が承認する」の段では、AI エージェントの結果を、人が確かめて承認します。',
  nothingOpen: '決まっていないことはありません。',
};

// 決まっていないことの行(印刷する画面と Markdown で同じ)
export function openLines(summary) {
  const lines = [];
  const { open } = summary;
  for (const guess of open.guesses) lines.push(`推測の段(${guess.map}): ${guess.title}`);
  for (const title of open.gapsWithoutFill) lines.push(`埋め方を決めていない穴: ${title}`);
  for (const text of open.hearingGuesses) lines.push(`話に出ていない整理の項目: ${text}`);
  if (open.mapNotConfirmed) lines.push('流れ図を、決める人がまだ確かめていません。');
  if (open.hearingNotConfirmed) lines.push('聞き取った要点の整理を、決める人がまだ確かめていません。');
  return lines;
}

export const CURRENT_HEAD = ['順', '役と部署', '段', '道具', '時間', '頻度', '印'];
export const FUTURE_HEAD = ['順', '役と部署', '段', '変わり方', '埋め方', '時間', '印'];
export const GAP_HEAD = ['段', '役と部署', '穴', '埋め方', '理由'];
export const ITEM_HEAD = ['欄', '項目', '元の要点', '確かめ'];
export const NUMBER_HEAD = ['', '今', 'これから'];

export const currentCells = (row) => [`${row.order}`, row.lane, row.title, row.tool, row.minutes, row.frequency, row.marks.join('、')];
export const futureCells = (row) => [`${row.order}`, row.lane, row.title, row.change, row.fill, row.minutes, row.marks.join('、')];
export const gapCells = (row) => [row.title, row.lane, `${row.problem}${row.guess ? '(推測)' : ''}`, row.fill ?? TEXT.noFill, row.reason];
export const itemCells = (item) => [item.column, item.text, item.sources.join('、'), item.mark];

// Markdown の表のます。| と改行で表が崩れないようにする
const cell = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
function table(head, rows) {
  return [`| ${head.map(cell).join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)].join('\n');
}
const line = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

// Markdown のまとめ。資料に貼れるように、段と穴は表にする
export function summaryMarkdown(summary) {
  const out = [];
  out.push(`# ${summary.title}${summary.subject ? `: ${line(summary.subject)}` : ''}`, '', `${summary.date}`, '');
  if (summary.fiction) out.push(`> **架空の例** ${line(TEXT.fiction(summary))}`, '');
  out.push(TEXT.mapStatus(summary), '');

  out.push(`## ${SECTIONS.hearing}`, '');
  if (summary.hearing.points.length === 0) out.push(TEXT.noPoints, '');
  else out.push(...summary.hearing.points.map((point) => `${point.n}. ${line(point.text)}`), '');
  if (summary.hearing.items.length === 0) out.push(TEXT.noItems, '');
  else out.push(TEXT.hearingStatus(summary.hearing), '', table(ITEM_HEAD, summary.hearing.items.map(itemCells)), '');

  out.push(`## ${SECTIONS.current}`, '');
  if (summary.current.length === 0) out.push(TEXT.noSteps, '');
  else {
    if (summary.current.some((row) => row.marks.includes('推測'))) out.push(TEXT.guessLegend, '');
    out.push(table(CURRENT_HEAD, summary.current.map(currentCells)), '');
  }

  out.push(`## ${SECTIONS.gaps}`, '');
  if (summary.gaps.length === 0) out.push(TEXT.noGaps, '');
  else out.push(table(GAP_HEAD, summary.gaps.map(gapCells)), '');

  out.push(`## ${SECTIONS.future}`, '');
  if (!summary.future) out.push(TEXT.noFuture, '');
  else {
    if (summary.future.some((row) => row.marks.includes('人が承認する'))) out.push(TEXT.approvalLegend, '');
    if (summary.future.some((row) => row.marks.includes('推測'))) out.push(TEXT.guessLegend, '');
    out.push(table(FUTURE_HEAD, summary.future.map(futureCells)), '');
  }

  out.push(`## ${SECTIONS.numbers}`, '');
  out.push(table(NUMBER_HEAD, summary.numbers.rows.map((row) => [row.label, row.now, row.next])), '');
  out.push(`- 今: ${summary.numbers.now}`);
  if (summary.numbers.next) out.push(`- これから: ${summary.numbers.next}`);
  out.push(`- 推測の段で、まだ確かめていないもの: ${summary.numbers.guesses}`);
  out.push(`- 穴: ${summary.numbers.gaps}(埋め方を決めていない ${summary.numbers.gapsWithoutFill})`, '');

  out.push(`## ${SECTIONS.open}`, '');
  const open = openLines(summary);
  if (open.length === 0) out.push(TEXT.nothingOpen);
  else out.push(...open.map((text) => `- ${line(text)}`));
  return `${out.join('\n')}\n`;
}

export const summaryFileName = (summary) => `${TITLE}-${summary.dateKey}.md`;

// 紙の図の枠(px)。A4 横の余白の内側の幅(277mm)と、図に使う高さ(160mm。studio.css の .wf-summary-map と同じ)。
// gap は切った図の間(12px)と、続きの書き(1 行)
export const PRINT_MAP = { width: (277 / 25.4) * 96, height: (160 / 25.4) * 96, gap: 32 };

// 横に長い図は、紙の上で字が小さくなる。列で切って、上から下へ何段かに並べる(段の帯の名前は、どの段にも出す)。
// 何段に切るかは、図の倍率がいちばん大きくなる数(1 から 3)。返すのは、列を 0 から数え直した図の一部と、元の列の範囲
export function mapStrips(map, { width = PRINT_MAP.width, height = PRINT_MAP.height, gap = PRINT_MAP.gap } = {}) {
  const cols = map.steps.reduce((max, step) => Math.max(max, step.col), -1) + 1;
  if (cols <= 1) return [{ map, from: 0, to: Math.max(cols - 1, 0) }];
  const mapHeight = Math.max(map.lanes.length, 1) * LANE_H;
  const scaleOf = (count) => {
    const per = Math.ceil(cols / count);
    const stripWidth = LABEL_W + (per - 1) * COL_W + NODE_W + 24;
    return Math.min(width / stripWidth, (height - gap * (count - 1)) / count / mapHeight);
  };
  let count = 1;
  for (const n of [2, 3]) if (n <= cols && scaleOf(n) > scaleOf(count) * 1.1) count = n;
  if (count === 1) return [{ map, from: 0, to: cols - 1 }];
  const per = Math.ceil(cols / count);
  const strips = [];
  for (let from = 0; from < cols; from += per) {
    const to = Math.min(from + per, cols) - 1;
    const steps = map.steps.filter((step) => step.col >= from && step.col <= to).map((step) => ({ ...step, col: step.col - from }));
    const ids = new Set(steps.map((step) => step.id));
    strips.push({ map: { ...map, steps, links: map.links.filter((link) => ids.has(link.from) && ids.has(link.to)) }, from, to });
  }
  return strips;
}
