// 見せる(お客さんに今とこれからの流れを見せる)の決まり。React に依存しない(test/unit/workflow-present.test.js で確かめる)。
// 4 つの場面: 今の流れ、穴、これからの流れ、並べて見る。図はどの場面でも読むだけで、直さない。
// お客さんに見せる画面の決まり(docs/vision.md の 7 節): 開発の言葉を出さない。推測には印を付ける。架空の題材なら架空と出す
import { DEMO_HEARINGS } from '../../../server/demo-hearings.js';
import { FILLS, stats } from './model.js';

export const SLIDES = {
  current: '今の流れ',
  gaps: '穴',
  future: 'これからの流れ',
  compare: '並べて見る',
};

// 出せる場面。今の流れに段がなければ見せない。穴がなければ穴の場面を飛ばす。これからの流れがなければ、その後の 2 つを飛ばす
export function slidesOf(wf) {
  if (!wf || wf.current.steps.length === 0) return [];
  const slides = ['current'];
  if (wf.gaps.length > 0) slides.push('gaps');
  if (wf.future && wf.future.steps.length > 0) slides.push('future', 'compare');
  return slides;
}

// 場面を動かす。端では止まる(回り込まない)
export function moveSlide(index, delta, count) {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, index + delta));
}

// 押したキーで、何をするか。→、Space、PageDown は次へ。←、PageUp は前へ。Esc は直す画面に戻る
export function keyAction(key) {
  if (key === 'ArrowRight' || key === ' ' || key === 'Spacebar' || key === 'PageDown') return 'next';
  if (key === 'ArrowLeft' || key === 'PageUp') return 'prev';
  if (key === 'Escape') return 'exit';
  return null;
}

// 話に出ていない段か(サーバーの isGuess と同じ)
export const isGuess = (step) => (step.sources ?? []).length === 0 && !step.checkedAt && step.by !== 'person';

// 穴の場面に出す行。埋め方は人が選んだものだけ。AI の案(suggested)は、選ばれていなければ出さない。
// 理由は AI の案に付いた文なので、選んだ埋め方が案と同じときだけ出す(違う埋め方に、案の理由を付けない)
export function gapRows(wf) {
  const steps = new Map(wf.current.steps.map((step) => [step.id, step]));
  const lanes = new Map(wf.current.lanes.map((lane) => [lane.id, lane]));
  return wf.gaps
    .filter((gap) => steps.has(gap.step))
    .map((gap) => {
      const step = steps.get(gap.step);
      const fill = gap.fill ? FILLS[gap.fill] : null;
      const reason = gap.fill && gap.reason && (!gap.suggested || gap.suggested === gap.fill) ? gap.reason : '';
      return {
        id: gap.id,
        step: step.id,
        title: step.title,
        lane: lanes.get(step.lane)?.name ?? '',
        problem: gap.problem,
        fill,
        reason,
        guess: gap.by === 'ai' && (gap.sources ?? []).length === 0,
      };
    })
    .sort((a, b) => (steps.get(a.step).col - steps.get(b.step).col));
}

// 人が承認する段: これからの図で、AI エージェントにした段の結果を受ける、新しい段
export function approvalSteps(future) {
  if (!future) return [];
  const byId = new Map(future.steps.map((step) => [step.id, step]));
  return future.steps.filter((step) => step.change === 'new' && future.links.some((link) => link.to === step.id && byId.get(link.from)?.fill === 'agent')).map((step) => step.id);
}

// 場面ごとに、図で目立たせる段。null は全部を同じに出す。ほかの段は薄く出す
export function emphasisOf(wf, slide) {
  if (slide === 'gaps') return new Set(wf.gaps.map((gap) => gap.step));
  if (slide === 'future' && wf.future) return new Set(wf.future.steps.filter((step) => step.change && step.change !== 'same').map((step) => step.id));
  return null;
}

// 図に出す推測の段の数(印の説明を、推測があるときだけ出す)
export const guessCount = (map) => (map ? map.steps.filter(isGuess).length : 0);

// これからの場面の数え: 変える段、新しい段、人が承認する段
export function changeCounts(future) {
  const steps = future?.steps ?? [];
  return {
    changed: steps.filter((step) => step.change === 'changed').length,
    added: steps.filter((step) => step.change === 'new').length,
    removed: steps.filter((step) => step.change === 'removed').length,
    approvals: approvalSteps(future).length,
  };
}

// 時間の言い方。分からない段の時間は足さず、測っていないと言う
export function minutesText(counts) {
  if (counts.steps === 0) return 'まだ段がありません';
  if (counts.stepsWithoutMinutes === counts.steps) return 'まだ測っていません';
  return `${counts.minutesKnown} 分`;
}

export function unmeasuredText(counts) {
  if (counts.stepsWithoutMinutes === 0) return '全部の段の時間が分かっています。';
  return `時間が分からない段が ${counts.stepsWithoutMinutes} あります。その段の時間は、まだ測っていないので足していません。`;
}

// 並べて見る場面の数。今とこれからの 2 列
export function compareRows(wf) {
  const now = stats(wf.current, wf.gaps);
  const next = wf.future ? stats(wf.future) : null;
  return {
    now,
    next,
    rows: [
      { key: 'steps', label: '段', now: `${now.steps}`, next: next ? `${next.steps}` : '' },
      { key: 'manualLinks', label: '手のつなぎ', now: `${now.manualLinks}`, next: next ? `${next.manualLinks}` : '' },
      { key: 'minutes', label: '分かっている時間', now: minutesText(now), next: next ? minutesText(next) : '' },
      { key: 'unknown', label: '時間が分からない段', now: `${now.stepsWithoutMinutes}`, next: next ? `${next.stepsWithoutMinutes}` : '' },
    ],
  };
}

// 架空の題材の印。架空のヒアリングから来たときは、どの題材かも言う
export function fictionNote(wf) {
  const key = wf?.hearing?.demo;
  if (!key || !DEMO_HEARINGS[key]) return null;
  return { title: DEMO_HEARINGS[key].title, text: 'この流れ図は架空の例です。会社も人も架空で、実在の会社とは関係ありません。' };
}
