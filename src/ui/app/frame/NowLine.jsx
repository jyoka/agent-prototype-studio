// 今の行(ui-ux-v2.md の 2.5、2.6)。4 者を、形と名前と今の文の組で、いつも同じ位置に出す。働いている者は data-active。
// 右に、お試しか本物か。開発で起動したときだけ「開発用: 偽の作る AI」の印。文と印は store の now を描く(studio.js の renderNowLine が書く)。
// 本物の AI の中身(同意のカード)は、まだ studio.js が #real-ai-now-info の中に書く
import { useRef } from 'react';
import { StateLine } from '../parts/StateLine.jsx';
import { setTrialOpen, useFrame } from '../store.js';

export const ACTORS = [
  { id: 'you', shape: '●', name: 'あなた' },
  { id: 'maker', shape: '■', name: '作る AI' },
  { id: 'product', shape: '▲', name: '試作品の中の AI' },
  { id: 'gate', shape: '⬢', name: '関門と守り' },
];

export function NowLine() {
  const now = useFrame((frame) => frame.now);
  const trialOpen = useFrame((frame) => frame.trialOpen);
  const drawer = useFrame((frame) => frame.drawer);
  const aiModeRef = useRef(null);
  // 本物の間は、お試しの中身を出さない。お試しに戻ると、開いていたものをまた出す
  const trialShown = trialOpen && !now.real;
  return (
    <>
      <section id="now-line" className="now-line" aria-label="今の行">
        <ul className="actors" aria-label="4 者">
          {ACTORS.map((actor) => {
            const state = now.actors[actor.id];
            return (
              <li key={actor.id} className="actor" data-actor={actor.id} data-active={state?.active ? 'true' : undefined}>
                <span className="actor-shape" aria-hidden="true">{actor.shape}</span> <span className="actor-name">{actor.name}</span>
                <span className="actor-sep">: </span><span className="actor-text">{state?.text ?? ''}</span>
              </li>
            );
          })}
        </ul>
        {/* 狭い画面で、働いていない者をまとめる(2.8) */}
        <span id="actor-others" className="actor-others">{now.others === null ? '' : `ほか ${now.others} 者`}</span>
        <div className="now-end">
          {/* お客さんの前(5.4)。会の試作品の間、ずっと出す */}
          <span id="fiction-mark" className="fiction-mark" hidden={!now.fiction}>データは架空です</span>
          {/* STUDIO_AGENT=fake で起動したときだけ出す(13 節)。会の試作品の間は出さない(お客さんの前の決まり) */}
          <span id="dev-agent-mark" className="dev-agent-mark" hidden={!now.devAgent}>開発用: 偽の作る AI</span>
          {/* お試しか本物か(2.6)。本物のときは、押すと同意の中身をもう一度見られる */}
          <button
            type="button"
            id="ai-mode"
            ref={aiModeRef}
            className="ai-mode"
            data-mode="trial"
            aria-expanded={String(trialShown)}
            aria-controls="ai-mode-info"
            hidden={now.real}
            onClick={() => setTrialOpen(!trialOpen)}
          >
            ○ お試しの AI・料金なし
          </button>
          <button type="button" id="real-ai-now" className="ai-mode" data-mode="real" aria-expanded={String(now.realOpen)} aria-controls="real-ai-now-info" hidden={!now.real}>◉ 本物の AI・あなたの Claude Code</button>
          <button type="button" id="mechanism-button" className="mechanism-button" aria-controls="mechanism" aria-expanded={String(drawer === 'mechanism')} aria-keyshortcuts=".">仕組みを見る <kbd aria-hidden="true">.</kbd></button>
        </div>
      </section>
      {/* 本物の AI の中身(同意のカード)。中身は studio.js が書く */}
      <div id="real-ai-now-info" className="real-ai-info now-info" hidden={!now.realOpen}></div>
      {/* お試しのとき、今の行の「○ お試しの AI・料金なし」を押すと開く中身(5.4 の「お試しか本物か」) */}
      <div id="ai-mode-info" className="real-ai-info now-info" role="group" aria-label="お試しの AI" hidden={!trialShown}>
        {trialShown && (
          <>
            <StateLine kind="mode-trial" />
            <button
              type="button"
              onClick={() => {
                setTrialOpen(false);
                aiModeRef.current?.focus();
              }}
            >
              閉じる
            </button>
          </>
        )}
      </div>
      {/* 知らせの帯と会の予定の知らせ。まだ studio.js が書く(React はこの 2 つの hidden を変えない) */}
      <div id="banner" className="banner" role="alert" hidden>
        <p id="banner-text"></p>
      </div>
      <div id="meeting-due" className="meeting-due" role="status" hidden></div>
    </>
  );
}
