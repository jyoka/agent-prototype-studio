// 9 つの段(ui-ux-v2.md の 2.3)。段の名前、状態、今の段、まとめたボタンの文は、store の rail を描く(studio.js の renderRail が書く)。
// 目的、整理、設計、審査、会の印(*-mark)は、その段の下に小さく出す(13 節)。印の中身と、会の帯の中身は、まだ studio.js が書く
import { setCompactOpen, useFrame } from '../store.js';

export const STAGES = ['talk', 'goal', 'design', 'review', 'build', 'measure', 'quality', 'show', 'handoff'];
// 見せている間(4.6)は、段を移れない
const SHOW_LOCKED_TITLE = '見せている間は使えません。「見せ終わる」で戻ります';

// 段のボタン。番号、人が決める段の印、名前、済みなどの印(読み上げは括弧の文)
function StageButton({ stage, info, current }) {
  return (
    <button type="button" className="stage" data-stage={stage} data-state={info?.state} aria-current={current ? 'step' : undefined} disabled={info?.disabled ?? false}>
      {info && (
        <>
          <span className="stage-num">{info.num}</span>
          {info.human && (
            <>
              <span className="stage-human" aria-hidden="true">●</span>
              <span className="visually-hidden">(人が決める段)</span>
            </>
          )}
          <span className="stage-name">{info.name}</span>
          {info.mark && (
            <>
              <span className="stage-state" aria-hidden="true">{info.mark}</span>
              <span className="visually-hidden">({info.word})</span>
            </>
          )}
          {info.state === 'no-review' && <span className="stage-flag">審査なし</span>}
        </>
      )}
    </button>
  );
}

function StageMarks({ stage }) {
  if (stage === 'goal') {
    return (
      <span className="stage-marks">
        {/* 会の印(field-session.md の段 0)。押すと、会の始めの画面を開く。会の試作品のときだけ出す */}
        <button type="button" id="meeting-mark" className="intent-mark" data-state="none" hidden></button>
        {/* 目的の文書の印(user-journey.md の段 2)。押すと、聞き出しか目的の文書を開く */}
        <button type="button" id="intent-mark" className="intent-mark" data-state="none" hidden>目的なし</button>
        {/* 整理の板の印(field-session.md の段 2)。押すと、聞き取りの欄と整理の板を開く */}
        <button type="button" id="organize-mark" className="intent-mark" data-state="none" hidden>ヒアリングの整理</button>
      </span>
    );
  }
  if (stage === 'design') {
    return (
      <span className="stage-marks">
        {/* 設計の案内の印(user-journey.md の段 3、J2)。押すと、6 つの段の帯と案の比べを開く */}
        <button type="button" id="design-mark" className="intent-mark" data-state="none" hidden>設計なし</button>
      </span>
    );
  }
  if (stage === 'review') {
    return (
      <span className="stage-marks">
        {/* AI 構成の審査の印(ai-architecture-review.md)。審査のある試作品だけに出す。押すと、4 つの承認の画面を開く */}
        <button type="button" id="review-mark" className="intent-mark" data-state="none" hidden></button>
      </span>
    );
  }
  return null;
}

export function StageRail() {
  const rail = useFrame((frame) => frame.rail);
  const compactOpen = useFrame((frame) => frame.compactOpen);
  return (
    <nav className="stage-rail" aria-label="段の道筋">
      {/* 1024px より狭いときは、9 段を「4 / 9 審査 ▾」の 1 つのボタンにまとめる(2.8)。会の試作品では、会の帯をまとめる */}
      <button
        type="button"
        id="stage-compact"
        className="stage-compact"
        aria-expanded={String(compactOpen)}
        aria-controls={rail.compact.controls}
        aria-label={rail.compact.label ?? undefined}
        disabled={rail.locked}
        title={rail.locked ? SHOW_LOCKED_TITLE : undefined}
        onClick={() => setCompactOpen(!compactOpen)}
      >
        {rail.compact.text}
      </button>
      <ol id="stage-list" className="stage-list">
        {STAGES.map((stage) => (
          <li key={stage} data-stage={stage}>
            <StageButton stage={stage} info={rail.stages[stage]} current={rail.current === stage} />
            <StageMarks stage={stage} />
          </li>
        ))}
      </ol>
      {/* 会の帯(2.7)。会の試作品では、9 段の道筋の代わりに 7 つの帯と予定の分を出す。帯の中身は、まだ studio.js が作る(react-migration.md の 8 節の 5 枚目) */}
      <ol id="meeting-band" className="meeting-band" aria-label="会の帯" hidden={rail.mode !== 'meeting'}></ol>
      <span id="stage-count" className="stage-count">{rail.count}</span>
      {/* 会の試作品だけに出す。9 段の道筋と会の帯を切り替える */}
      <button type="button" id="rail-toggle" className="rail-toggle quiet" hidden={!rail.toggle.shown} aria-pressed={String(rail.toggle.nineStages)}>
        {rail.toggle.nineStages ? '会の帯で見る' : '9 段で見る'}
      </button>
    </nav>
  );
}
