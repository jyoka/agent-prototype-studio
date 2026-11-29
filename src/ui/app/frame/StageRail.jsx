// 9 つの段(ui-ux-v2.md の 2.3)。段の名前と状態は studio.js が書く。
// 目的、整理、設計、審査、会の印(*-mark)は、その段の下に小さく出す(13 節)
export const STAGES = ['talk', 'goal', 'design', 'review', 'build', 'measure', 'quality', 'show', 'handoff'];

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
  return (
    <nav className="stage-rail" aria-label="段の道筋">
      {/* 1024px より狭いときは、9 段を「4 / 9 審査 ▾」の 1 つのボタンにまとめる(2.8) */}
      <button type="button" id="stage-compact" className="stage-compact" aria-expanded="false" aria-controls="stage-list"></button>
      <ol id="stage-list" className="stage-list">
        {STAGES.map((stage) => (
          <li key={stage} data-stage={stage}>
            <button type="button" className="stage" data-stage={stage}></button>
            <StageMarks stage={stage} />
          </li>
        ))}
      </ol>
      {/* 会の帯(2.7)。会の試作品では、9 段の道筋の代わりに 7 つの帯と予定の分を出す。帯の中身は studio.js が作る */}
      <ol id="meeting-band" className="meeting-band" aria-label="会の帯" hidden></ol>
      <span id="stage-count" className="stage-count"></span>
      {/* 会の試作品だけに出す。9 段の道筋と会の帯を切り替える */}
      <button type="button" id="rail-toggle" className="rail-toggle quiet" hidden></button>
    </nav>
  );
}
