// 業務の流れ図の画面(docs/adr/0006-tech-stack-for-running-workflows.md の前半)。上の帯の「業務の流れ図」で開く。
// 今の流れ(聞き取りから描き、人が直す)→ 穴と埋め方 → これからの流れ → 並べて見る。
// 直したら、すぐ画面に出し、順にサーバーへ置く(読んでいた版 rev で。ほかで変わっていたら読み直す)
import { useCallback, useEffect, useRef, useState } from 'react';
import { getFrame } from '../store.js';
import { DEMO_HEARINGS } from '../../../server/demo-hearings.js';
import { ApiError, workflowApi } from './api.js';
import { MapCanvas } from './MapCanvas.jsx';
import { addLane, addStep, gapsWithoutSteps, stats } from './model.js';
import { Panel } from './Panel.jsx';
import { Present } from './Present.jsx';
import { slidesOf } from './present.js';
import { Summary } from './Summary.jsx';

export const OPEN_EVENT = 'studio:workflow-open';

const isGuess = (step) => (step.sources ?? []).length === 0 && !step.checkedAt && step.by !== 'person';
const marked = (map) => (map ? { ...map, steps: map.steps.map((step) => ({ ...step, guess: isGuess(step) })) } : map);
// サーバーに送る形(画面だけの印は送らない)
const plain = (map) => (map ? { ...map, steps: map.steps.map(({ guess, ...step }) => step) } : map);

function messageOf(error) {
  if (error instanceof ApiError && error.code === 'consent-required') return `${error.message}。本物の AI を使う前の同意は、Studio の画面の同意のカードで確かめてください。`;
  return error?.message ?? 'うまくいきませんでした';
}

function Toolbar({ tab, setTab, wf, busy, onDraft, onCancel, onDemo, onAddLane, onAddStep, onFuture, onConfirm, onPresent, presentRef, onSummary, summaryRef, onClose }) {
  const [demoOpen, setDemoOpen] = useState(false);
  const hasSteps = wf.current.steps.length > 0;
  const hearingEmpty = wf.hearing.points === 0;
  return (
    <header className="wf-toolbar">
      <h2 id="wf-heading">業務の流れ図</h2>
      <div className="wf-tabs" role="tablist" aria-label="図">
        {[['current', '今の流れ'], ['future', 'これからの流れ'], ['compare', '並べて見る']].map(([key, text]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)}>
            {text}
          </button>
        ))}
      </div>
      <div className="wf-actions">
        {tab !== 'compare' && (
          <>
            <button type="button" onClick={onAddLane} disabled={busy}>帯を足す</button>
            <button type="button" onClick={onAddStep} disabled={busy || (tab === 'current' ? wf.current : wf.future ?? { lanes: [] }).lanes.length === 0}>段を足す</button>
          </>
        )}
        {tab === 'current' && (
          wf.thinking || busy === 'draft' ? (
            <button type="button" onClick={onCancel}>描くのを止める</button>
          ) : (
            <button type="button" onClick={onDraft} disabled={Boolean(busy) || !wf.ai || hearingEmpty} title={!wf.ai ? '今は AI を使えません。手で帯と段を足してください' : hearingEmpty ? '先にヒアリングの要点を整理の板に打ってください' : undefined}>
              {hasSteps ? '聞き取りから描き直す' : '聞き取りから描く'}
            </button>
          )
        )}
        {tab === 'current' && hearingEmpty && !hasSteps && (
          <div className="wf-demo">
            <button type="button" aria-expanded={demoOpen} onClick={() => setDemoOpen(!demoOpen)} disabled={Boolean(busy) || !wf.ai}>架空のヒアリングで試す ▾</button>
            {demoOpen && (
              <ul className="wf-demo-menu">
                {Object.entries(DEMO_HEARINGS).map(([key, demo]) => (
                  <li key={key}>
                    <button type="button" onClick={() => { setDemoOpen(false); onDemo(key); }}>{demo.title}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {tab !== 'compare' && hasSteps && (
          <button type="button" onClick={onFuture} disabled={Boolean(busy)}>{wf.future ? '埋め方からこれからの図を作り直す' : '埋め方からこれからの図を作る'}</button>
        )}
        {hasSteps && (
          wf.status === 'confirmed'
            ? <span className="wf-confirmed">確かめた</span>
            : <button type="button" className="wf-primary" onClick={onConfirm} disabled={Boolean(busy)}>この流れで合っている</button>
        )}
        {hasSteps && (
          <button type="button" ref={presentRef} onClick={onPresent} disabled={Boolean(busy) || wf.thinking || slidesOf(wf).length === 0} title="お客さんに、今とこれからの流れを大きく見せます。図は直せません">見せる</button>
        )}
        {hasSteps && (
          <button type="button" ref={summaryRef} onClick={onSummary} disabled={Boolean(busy) || wf.thinking} title="会の後にお客さんへ渡すまとめを、印刷して PDF にするか、Markdown で保存します">まとめを書き出す</button>
        )}
        <button type="button" onClick={onClose} aria-label="業務の流れ図を閉じる">閉じる</button>
      </div>
    </header>
  );
}

function Footer({ counts, future }) {
  return (
    <footer className="wf-footer" aria-live="polite">
      <span>{future ? 'これから' : '今'}: 段 {counts.steps}</span>
      <span>分かっている時間 {counts.minutesKnown} 分{counts.stepsWithoutMinutes > 0 ? `(分からない段 ${counts.stepsWithoutMinutes})` : ''}</span>
      <span>手のつなぎ {counts.manualLinks}</span>
      {!future && <span>穴 {counts.gaps}(埋め方を決めていない {counts.gapsWithoutFill})</span>}
    </footer>
  );
}

function Compare({ wf }) {
  const now = stats(wf.current, wf.gaps);
  const next = wf.future ? stats(wf.future) : null;
  return (
    <div className="wf-compare">
      <section aria-label="今の流れ">
        <h3>今の流れ <span className="wf-muted">段 {now.steps}・手のつなぎ {now.manualLinks}・穴 {now.gaps}</span></h3>
        <MapCanvas map={marked(wf.current)} gaps={wf.gaps} readOnly ariaLabel="今の流れの図" />
      </section>
      <section aria-label="これからの流れ">
        <h3>これからの流れ {next && <span className="wf-muted">段 {next.steps}・手のつなぎ {next.manualLinks}</span>}</h3>
        {wf.future ? <MapCanvas map={marked(wf.future)} future readOnly ariaLabel="これからの流れの図" /> : <p className="wf-empty">まだありません。今の流れで穴の埋め方を選び、「埋め方からこれからの図を作る」を押してください。</p>}
      </section>
    </div>
  );
}

export function WorkflowView() {
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState(null);
  const [wf, setWf] = useState(null);
  const [tab, setTab] = useState('current');
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [presenting, setPresenting] = useState(false);
  const presentButton = useRef(null);
  // まとめを書き出す画面。開いている間は、整理の板(なければ null)を持つ
  const [summary, setSummary] = useState(null);
  const summaryButton = useRef(null);
  const rev = useRef(0);
  const queue = useRef(Promise.resolve());

  const take = useCallback((next) => {
    rev.current = next.rev;
    setWf(next);
  }, []);

  const reload = useCallback(async (id) => {
    try {
      take(await workflowApi.get(id));
    } catch (error) {
      setMessage(messageOf(error));
    }
  }, [take]);

  useEffect(() => {
    const onOpen = () => {
      const id = getFrame().projectId;
      setProjectId(id);
      setOpen(true);
      setSelection(null);
      setPresenting(false);
      setSummary(null);
      setMessage(id ? null : '先に、試作品を選んでください。');
      if (id) reload(id);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [reload]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
      if (event.key === 'Escape' && !typing) setOpen(false);
    };
    // 見せている間と、まとめの画面の Esc は、その画面が受けて直す画面に戻す
    if (presenting || summary) return undefined;
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, presenting, summary]);

  const exitPresent = useCallback(() => {
    setPresenting(false);
    // 戻ったら「見せる」に焦点を戻す
    requestAnimationFrame(() => presentButton.current?.focus());
  }, []);

  const exitSummary = useCallback(() => {
    setSummary(null);
    requestAnimationFrame(() => summaryButton.current?.focus());
  }, []);

  const openSummary = useCallback(async () => {
    setBusy('summary');
    setMessage(null);
    try {
      await queue.current;
      // 整理の板を読めなくても、流れ図だけでまとめを出す
      const board = await workflowApi.organize(projectId).catch(() => null);
      setSelection(null);
      setSummary({ board });
    } finally {
      setBusy(null);
    }
  }, [projectId]);

  // 直したものを置く。すぐ画面に出し、順に送る
  const persist = useCallback((patch) => {
    setWf((current) => ({ ...current, ...patch }));
    queue.current = queue.current.then(async () => {
      try {
        take(await workflowApi.save(projectId, { rev: rev.current, ...Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, key === 'gaps' ? value : plain(value)])) }));
        setMessage(null);
      } catch (error) {
        setMessage(error.code === 'stale-map' ? 'ほかで流れ図が変わったので、読み直しました。もう一度直してください。' : messageOf(error));
        await reload(projectId);
      }
    });
  }, [projectId, reload, take]);

  const run = useCallback(async (kind, work) => {
    setBusy(kind);
    setMessage(null);
    try {
      await queue.current;
      take(await work());
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setBusy(null);
    }
  }, [take]);

  if (!open) return null;
  // 見せている間は、直す画面を出さない(直すボタンも欄も、画面に置かない)
  if (presenting && wf) return <Present wf={wf} onExit={exitPresent} />;
  // まとめの画面は body の直下に出す(印刷のとき、まとめだけを出すため)。直す画面は出さない
  if (summary && wf) return <Summary wf={wf} board={summary.board} onExit={exitSummary} />;
  const future = tab === 'future';
  const map = wf ? (future ? wf.future : wf.current) : null;
  const counts = map ? stats(map, future ? [] : wf.gaps) : null;

  const onMap = (next, removed = []) => {
    if (future) persist({ future: next });
    else persist({ current: next, gaps: removed.length > 0 ? gapsWithoutSteps(wf.gaps, next) : wf.gaps });
  };

  return (
    <section className="wf-view" role="dialog" aria-modal="true" aria-labelledby="wf-heading">
      {wf ? (
        <>
          <Toolbar
            tab={tab}
            setTab={(next) => {
              setTab(next);
              setSelection(null);
            }}
            wf={wf}
            busy={busy}
            onDraft={() => run('draft', () => workflowApi.draft(projectId, { replace: true }))}
            onCancel={() => workflowApi.cancel(projectId).catch(() => {})}
            onDemo={(key) => run('draft', async () => {
              for (const text of DEMO_HEARINGS[key].points) await workflowApi.addPoint(projectId, text);
              return workflowApi.draft(projectId, { replace: true });
            })}
            onAddLane={() => {
              const target = future ? wf.future : wf.current;
              if (!target) return;
              const { map: next, id } = addLane(target);
              onMap(next);
              setSelection({ type: 'lane', id });
            }}
            onAddStep={() => {
              const target = future ? wf.future : wf.current;
              const laneId = selection?.type === 'lane' ? selection.id : target.steps.find((step) => step.id === selection?.id)?.lane ?? target.lanes[0]?.id;
              if (!laneId) return;
              const { map: next, id } = addStep(target, laneId, { future });
              onMap(next);
              setSelection({ type: 'step', id });
            }}
            onFuture={() => run('future', async () => {
              const next = await workflowApi.future(projectId, rev.current);
              setTab('future');
              return next;
            })}
            onConfirm={() => run('confirm', () => workflowApi.confirm(projectId, rev.current))}
            onPresent={() => {
              setSelection(null);
              setPresenting(true);
            }}
            presentRef={presentButton}
            onSummary={openSummary}
            summaryRef={summaryButton}
            onClose={() => setOpen(false)}
          />
          {message && <p className="wf-message" role="status">{message}</p>}
          {busy === 'draft' && <p className="wf-message" role="status">AI が聞き取りから流れ図を描いています。止めるときは「描くのを止める」を押してください。</p>}
          {wf.note && <p className="wf-message" role="status">{wf.note}</p>}
          {tab === 'compare' ? (
            <Compare wf={wf} />
          ) : map && map.lanes.length > 0 ? (
            <div className="wf-main">
              <MapCanvas map={marked(map)} gaps={future ? [] : wf.gaps} future={future} selection={selection} onSelect={setSelection} onChange={({ map: next, removedSteps = [] }) => onMap(next, removedSteps)} ariaLabel={future ? 'これからの流れの図' : '今の流れの図'} />
              <Panel map={marked(map)} gaps={wf.gaps} future={future} selection={selection} counts={counts} onMap={onMap} onGaps={(gaps) => persist({ gaps })} onSelect={setSelection} />
            </div>
          ) : (
            <div className="wf-empty">
              {future ? (
                <p>まだありません。今の流れで穴の埋め方を選び、「埋め方からこれからの図を作る」を押してください。</p>
              ) : (
                <>
                  <p>まだ流れ図がありません。</p>
                  <ul>
                    <li>ヒアリングの要点がある試作品では、「聞き取りから描く」で、AI が今の流れの下書きを描きます。決めるのは人です。</li>
                    <li>手で描くときは、「帯を足す」で役や部署を足し、「段を足す」で仕事を足します。</li>
                    <li>試すときは、新しい試作品で「架空のヒアリングで試す」を選んでください。題材も人も架空です。</li>
                  </ul>
                </>
              )}
            </div>
          )}
          {counts && tab !== 'compare' && <Footer counts={counts} future={future} />}
        </>
      ) : (
        <div className="wf-empty">
          <p>{message ?? '読み込んでいます…'}</p>
          <button type="button" onClick={() => setOpen(false)}>閉じる</button>
        </div>
      )}
    </section>
  );
}
