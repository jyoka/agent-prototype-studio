// 見せる: お客さんと 1 つの画面を見ながら、今の流れ、穴、これからの流れ、並べて見る、を順に出す(docs/vision.md の 11 節)。
// 読むだけの画面。図を直すボタンも欄もない。→、←、Space で場面を動かし、Esc で直す画面に戻る。
// 決まりは present.js。言葉はお客さんに見せる画面の決まり(vision.md の 7 節)に合わせる
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapCanvas } from './MapCanvas.jsx';
import { approvalSteps, changeCounts, compareRows, emphasisOf, fictionNote, gapRows, guessCount, keyAction, moveSlide, SLIDES, slidesOf, unmeasuredText } from './present.js';

function GuessNote({ map }) {
  const count = guessCount(map);
  if (count === 0) return null;
  return <p className="wf-present-legend"><span className="wf-badge wf-badge-guess">推測</span> 点線の段 {count} つは、話に出ていない段です。推測で描きました。合っているかを一緒に確かめてください。</p>;
}

function CurrentSlide({ wf }) {
  return (
    <>
      <div className="wf-present-lead">
        <h3>今は、こう進んでいます</h3>
        <p>役と部署 {wf.current.lanes.length}、段 {wf.current.steps.length}。左から右へ進みます。</p>
        <GuessNote map={wf.current} />
      </div>
      <div className="wf-present-map">
        <MapCanvas key="current" map={wf.current} gaps={[]} readOnly present ariaLabel="今の流れの図" />
      </div>
    </>
  );
}

function GapsSlide({ wf, emphasis }) {
  const rows = gapRows(wf);
  return (
    <>
      <div className="wf-present-lead">
        <h3>ここに穴があります</h3>
        <p>時間がかかる所、待たされる所、写し間違える所です。{rows.length} か所あります。</p>
      </div>
      <div className="wf-present-split">
        <div className="wf-present-map">
          <MapCanvas key="gaps" map={wf.current} gaps={wf.gaps} readOnly present emphasis={emphasis} ariaLabel="穴の図" />
        </div>
        <ol className="wf-present-gaps" aria-label="穴と埋め方">
          {rows.map((row) => (
            <li key={row.id}>
              <p className="wf-present-gap-title">{row.title}{row.lane && <span className="wf-muted">({row.lane})</span>}</p>
              {(row.problem !== row.title || row.guess) && <p>{row.problem !== row.title && row.problem}{row.guess && <span className="wf-badge wf-badge-guess">推測</span>}</p>}
              {row.fill ? (
                <p className="wf-present-fill">埋め方: <strong>{row.fill}</strong>{row.reason && <span>。{row.reason}</span>}</p>
              ) : (
                <p className="wf-muted">埋め方は、まだ決めていません。</p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function FutureSlide({ wf, emphasis, approvals }) {
  const counts = changeCounts(wf.future);
  return (
    <>
      <div className="wf-present-lead">
        <h3>選んだ埋め方で、こう変わります</h3>
        <p>
          <span className="wf-badge wf-badge-changed">変える</span> {counts.changed}
          {' '}<span className="wf-badge wf-badge-new">新しい</span> {counts.added}
          {counts.removed > 0 && <>{' '}<span className="wf-badge">やめる</span> {counts.removed}</>}
          {counts.approvals > 0 && <>。AI エージェントの結果は、人が確かめて承認します(<span className="wf-badge wf-badge-approval">人が承認する</span> {counts.approvals})</>}
        </p>
        <GuessNote map={wf.future} />
      </div>
      <div className="wf-present-map">
        <MapCanvas key="future" map={wf.future} future readOnly present emphasis={emphasis} approvals={approvals} ariaLabel="これからの流れの図" />
      </div>
    </>
  );
}

function CompareSlide({ wf, approvals }) {
  const { now, next, rows } = compareRows(wf);
  return (
    <>
      <div className="wf-present-lead wf-present-lead-row">
        <h3>今とこれからを並べます</h3>
        <table className="wf-present-numbers" aria-label="今とこれからの数">
          <thead>
            <tr><th scope="col"><span className="visually-hidden">数</span></th><th scope="col">今</th><th scope="col">これから</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}><th scope="row">{row.label}</th><td>{row.now}</td><td>{row.next}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="wf-present-unmeasured">
          <p>今: {unmeasuredText(now)}</p>
          {next && <p>これから: {unmeasuredText(next)}</p>}
        </div>
      </div>
      <div className="wf-present-compare">
        <section aria-label="今の流れ">
          <h4>今の流れ</h4>
          <MapCanvas key="compare-now" map={wf.current} gaps={wf.gaps} readOnly present ariaLabel="今の流れの図" />
        </section>
        <section aria-label="これからの流れ">
          <h4>これからの流れ</h4>
          <MapCanvas key="compare-next" map={wf.future} future readOnly present approvals={approvals} ariaLabel="これからの流れの図" />
        </section>
      </div>
    </>
  );
}

export function Present({ wf, onExit }) {
  const slides = useMemo(() => slidesOf(wf), [wf]);
  const [index, setIndex] = useState(0);
  const root = useRef(null);
  const slide = slides[Math.min(index, slides.length - 1)];
  const emphasis = useMemo(() => emphasisOf(wf, slide), [wf, slide]);
  const approvals = useMemo(() => new Set(approvalSteps(wf.future)), [wf.future]);
  const fiction = fictionNote(wf);

  useEffect(() => {
    root.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      const action = keyAction(event.key);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'exit') onExit();
      else setIndex((current) => moveSlide(current, action === 'next' ? 1 : -1, slides.length));
    };
    // 直す画面の Esc(流れ図を閉じる)より先に受ける
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onExit, slides.length]);

  if (!slide) return null;
  const at = slides.indexOf(slide);
  return (
    <section ref={root} className="wf-present" role="dialog" aria-modal="true" aria-labelledby="wf-present-heading" tabIndex={-1} data-slide={slide}>
      <header className="wf-present-head">
        <h2 id="wf-present-heading">業務の流れ: {SLIDES[slide]}</h2>
        <ol className="wf-present-steps" aria-label="場面">
          {slides.map((key, i) => (
            <li key={key} aria-current={i === at ? 'step' : undefined} className={i === at ? 'is-current' : ''}>{i + 1}. {SLIDES[key]}</li>
          ))}
        </ol>
      </header>
      {fiction && (
        <p className="wf-present-fiction" role="note">
          <strong>架空の例</strong> {fiction.title}。{fiction.text}
        </p>
      )}
      <div className="wf-present-body">
        {slide === 'current' && <CurrentSlide wf={wf} />}
        {slide === 'gaps' && <GapsSlide wf={wf} emphasis={emphasis} />}
        {slide === 'future' && <FutureSlide wf={wf} emphasis={emphasis} approvals={approvals} />}
        {slide === 'compare' && <CompareSlide wf={wf} approvals={approvals} />}
      </div>
      <footer className="wf-present-foot">
        <button type="button" onClick={() => setIndex(moveSlide(at, -1, slides.length))} disabled={at === 0}>← 前へ</button>
        <span aria-live="polite">{at + 1} / {slides.length}</span>
        <button type="button" onClick={() => setIndex(moveSlide(at, 1, slides.length))} disabled={at === slides.length - 1}>次へ →</button>
        <span className="wf-muted">→ と ← で動かす。Esc で直す画面に戻る</span>
        <button type="button" className="wf-present-exit" onClick={onExit}>直す画面に戻る</button>
      </footer>
    </section>
  );
}
