// まとめを書き出す画面: 会の後にお客さんへ渡す、業務の流れのまとめ。読むだけで、図も欄も直せない。
// 「印刷して PDF にする」はブラウザの印刷(A4 横)。「Markdown で保存する」は同じ文を .md で保存する。
// 印刷のときは、この画面だけを出す(body の直下に置き、ほかを studio.css の @media print で隠す)。
// 決まりと文は summary.js。言葉はお客さんに見せる画面の決まり(vision.md の 7 節)に合わせる
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MapCanvas } from './MapCanvas.jsx';
import { approvalSteps, isGuess } from './present.js';
import { mapStrips, CURRENT_HEAD, currentCells, FUTURE_HEAD, futureCells, GAP_HEAD, gapCells, ITEM_HEAD, itemCells, NUMBER_HEAD, openLines, SECTIONS, summaryFileName, summaryMarkdown, summaryOf, TEXT } from './summary.js';

const marked = (map) => (map ? { ...map, steps: map.steps.map((step) => ({ ...step, guess: isGuess(step) })) } : map);

function Table({ head, rows, label }) {
  return (
    <table className="wf-summary-table" aria-label={label}>
      <thead>
        <tr>{head.map((text, i) => <th key={i} scope="col">{text}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((cells, i) => (
          <tr key={i}>{cells.map((text, j) => <td key={j}>{text}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

// 紙の図。横に長い図は、列で切って上から下へ並べる(summary.js の mapStrips)。切ったときは、続きがあると書く
function PrintMap({ map, label, ...props }) {
  const strips = useMemo(() => mapStrips(map), [map]);
  return (
    <div className="wf-summary-map" data-strips={strips.length}>
      {strips.map((strip, i) => (
        <div key={strip.from} className="wf-summary-strip">
          {strips.length > 1 && <p className="wf-summary-strip-note">{i + 1} / {strips.length}{i < strips.length - 1 ? '(右の端から、下に続きます)' : ''}</p>}
          <MapCanvas map={strip.map} readOnly present tight ariaLabel={strips.length > 1 ? `${label} ${i + 1} / ${strips.length}` : label} {...props} />
        </div>
      ))}
    </div>
  );
}

function download(summary) {
  const blob = new Blob([summaryMarkdown(summary)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = summaryFileName(summary);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Summary({ wf, board, onExit }) {
  const summary = useMemo(() => summaryOf({ wf, board }), [wf, board]);
  const approvals = useMemo(() => new Set(approvalSteps(wf.future)), [wf.future]);
  const current = useMemo(() => marked(wf.current), [wf.current]);
  const future = useMemo(() => marked(wf.future), [wf.future]);
  const root = useRef(null);
  const open = openLines(summary);

  useEffect(() => {
    // 印刷のとき、この画面だけを出す印(studio.css の @media print)
    document.documentElement.dataset.print = 'summary';
    root.current?.focus();
    return () => {
      delete document.documentElement.dataset.print;
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onExit();
    };
    // 直す画面の Esc(流れ図を閉じる)より先に受ける
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onExit]);

  return createPortal(
    <section ref={root} className="wf-summary" role="dialog" aria-modal="true" aria-labelledby="wf-summary-heading" tabIndex={-1}>
      <div className="wf-summary-bar">
        <span className="wf-summary-bar-title">まとめを書き出す</span>
        <button type="button" className="wf-primary" onClick={() => window.print()}>印刷して PDF にする</button>
        <button type="button" onClick={() => download(summary)}>Markdown で保存する</button>
        <span className="wf-muted">印刷では、用紙を A4 の横にしてください。</span>
        <button type="button" className="wf-summary-exit" onClick={onExit}>直す画面に戻る</button>
      </div>
      <article className="wf-summary-doc">
        <header className="wf-summary-page wf-summary-cover">
          <h1 id="wf-summary-heading">{summary.title}{summary.subject && <span>: {summary.subject}</span>}</h1>
          <p className="wf-summary-date">{summary.date}</p>
          {summary.fiction && (
            <p className="wf-summary-fiction" role="note"><strong>架空の例</strong> {TEXT.fiction(summary)}</p>
          )}
          <p>{TEXT.mapStatus(summary)}</p>
          <section aria-labelledby="wf-summary-hearing">
            <h2 id="wf-summary-hearing">{SECTIONS.hearing}</h2>
            {summary.hearing.points.length === 0 ? <p>{TEXT.noPoints}</p> : (
              <ol className="wf-summary-points">
                {summary.hearing.points.map((point) => <li key={point.n} value={point.n}>{point.text}</li>)}
              </ol>
            )}
            {summary.hearing.items.length === 0 ? <p>{TEXT.noItems}</p> : (
              <>
                <p>{TEXT.hearingStatus(summary.hearing)}</p>
                <Table head={ITEM_HEAD} rows={summary.hearing.items.map(itemCells)} label="整理した項目" />
              </>
            )}
          </section>
        </header>

        <section className="wf-summary-page" aria-labelledby="wf-summary-current">
          <h2 id="wf-summary-current">{SECTIONS.current}</h2>
          {summary.current.length === 0 ? <p>{TEXT.noSteps}</p> : (
            <>
              {summary.current.some((row) => row.marks.includes('推測')) && <p className="wf-summary-legend"><span className="wf-badge wf-badge-guess">推測</span> {TEXT.guessLegend}</p>}
              <PrintMap map={current} gaps={wf.gaps} label="今の流れの図" />
              <Table head={CURRENT_HEAD} rows={summary.current.map(currentCells)} label="今の流れの段" />
            </>
          )}
        </section>

        <section className="wf-summary-page" aria-labelledby="wf-summary-gaps">
          <h2 id="wf-summary-gaps">{SECTIONS.gaps}</h2>
          {summary.gaps.length === 0 ? <p>{TEXT.noGaps}</p> : <Table head={GAP_HEAD} rows={summary.gaps.map(gapCells)} label="穴と埋め方" />}
        </section>

        <section className="wf-summary-page" aria-labelledby="wf-summary-future">
          <h2 id="wf-summary-future">{SECTIONS.future}</h2>
          {!summary.future ? <p>{TEXT.noFuture}</p> : (
            <>
              {summary.future.some((row) => row.marks.includes('人が承認する')) && <p className="wf-summary-legend"><span className="wf-badge wf-badge-approval">人が承認する</span> {TEXT.approvalLegend}</p>}
              {summary.future.some((row) => row.marks.includes('推測')) && <p className="wf-summary-legend"><span className="wf-badge wf-badge-guess">推測</span> {TEXT.guessLegend}</p>}
              <PrintMap map={future} future approvals={approvals} label="これからの流れの図" />
              <Table head={FUTURE_HEAD} rows={summary.future.map(futureCells)} label="これからの流れの段" />
            </>
          )}
        </section>

        <section className="wf-summary-page" aria-labelledby="wf-summary-numbers">
          <h2 id="wf-summary-numbers">{SECTIONS.numbers}</h2>
          <Table head={NUMBER_HEAD} rows={summary.numbers.rows.map((row) => [row.label, row.now, row.next])} label="今とこれからの数" />
          <ul>
            <li>今: {summary.numbers.now}</li>
            {summary.numbers.next && <li>これから: {summary.numbers.next}</li>}
            <li>推測の段で、まだ確かめていないもの: {summary.numbers.guesses}</li>
            <li>穴: {summary.numbers.gaps}(埋め方を決めていない {summary.numbers.gapsWithoutFill})</li>
          </ul>
          <h2 id="wf-summary-open">{SECTIONS.open}</h2>
          {open.length === 0 ? <p>{TEXT.nothingOpen}</p> : <ul aria-labelledby="wf-summary-open">{open.map((text, i) => <li key={i}>{text}</li>)}</ul>}
        </section>
      </article>
    </section>,
    document.body,
  );
}
