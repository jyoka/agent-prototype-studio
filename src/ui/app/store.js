// 画面の枠の状態(docs/design/react-migration.md の 6 節)。決まった形の状態を 1 つ持ち、変える関数を置く。
// studio.js が変える関数を呼んで書き、React の枠(src/ui/app/frame/)が useSyncExternalStore で読む。状態のライブラリは足さない。
// 変えたら、その場で描き終える(flushSync)。studio.js は描いた直後に、枠の要素にフォーカスを移したり、見えるかを読んだりするため
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

// 状態の形。どのキーも、ここにあるものだけを使う
// - projectId: 選んでいる試作品の id(業務の流れ図が、開くときに読む)
// - rail: 段の道筋(9 つの段、今の段、まとめたボタン、会の帯か 9 段か)。段ごとの中身は { num, name, human, state, mark, word, disabled }
// - compactOpen: 狭い画面で、まとめた段の道筋を開いているか
// - now: 今の行(4 者の文、ほかの数、架空の印、開発用の印、本物の AI か、その中身を開いているか)
// - trialOpen: 今の行の「○ お試しの AI」の中身を開いているか(本物の間は閉じて見せ、お試しに戻ると開いて見せる)
// - next: 次の一手の帯(1 文か 12 の状態、文の色、結果、帯の自前のボタン go = { label, run }、止める stop = 関数)
// - drawer: 開いている引き出し(mechanism か materials。閉じていれば null)
export const INITIAL_FRAME = Object.freeze({
  projectId: null,
  rail: Object.freeze({
    stages: Object.freeze({}),
    current: null,
    locked: false,
    count: '',
    compact: Object.freeze({ text: '', label: null, controls: 'stage-list' }),
    mode: 'stages',
    toggle: Object.freeze({ shown: false, nineStages: false }),
  }),
  compactOpen: false,
  now: Object.freeze({ actors: Object.freeze({}), others: null, fiction: false, devAgent: false, real: false, realOpen: false }),
  trialOpen: false,
  next: Object.freeze({ text: '', state: null, words: Object.freeze({}), tone: '', outcome: '', go: null, stop: null }),
  drawer: null,
});

let state = INITIAL_FRAME;
const listeners = new Set();
let flushing = false;

function commit(patch) {
  const changed = Object.keys(patch).some((key) => patch[key] !== state[key]);
  if (!changed) return;
  state = { ...state, ...patch };
  // 描いている最中(描いたことで起きた focus の出来事など)に呼ばれたら、知らせるだけにする。今の描き終わりの中で描かれる
  if (flushing) {
    for (const listener of listeners) listener();
    return;
  }
  flushing = true;
  try {
    flushSync(() => {
      for (const listener of listeners) listener();
    });
  } finally {
    flushing = false;
  }
}

export function getFrame() {
  return state;
}

export function subscribeFrame(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setProject(projectId) {
  commit({ projectId: projectId ?? null });
}

export function setRail(rail) {
  commit({ rail });
}

export function setCompactOpen(open) {
  commit({ compactOpen: Boolean(open) });
}

export function setNowLine(now) {
  commit({ now });
}

export function setTrialOpen(open) {
  commit({ trialOpen: Boolean(open) });
}

export function setNext(next) {
  commit({ next });
}

export function setDrawer(name) {
  commit({ drawer: name ?? null });
}

// 状態の一部を読む。select は状態の中のものをそのまま返す(新しいものを作ると、描き直しが止まらない)
export function useFrame(select) {
  return useSyncExternalStore(
    subscribeFrame,
    () => select(state),
    () => select(INITIAL_FRAME),
  );
}

// テストだけが使う。状態をはじめに戻す
export function resetFrameForTest() {
  state = INITIAL_FRAME;
}
