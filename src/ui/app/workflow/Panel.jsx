// 業務の流れ図の横の欄。選んだ段、帯、つなぎを直す。何も選んでいなければ、穴の一覧と数を出す。
// 文の欄は、離れたとき(と、変換の確定ではない Enter)に図へ入れる。打つたびには送らない
import { useEffect, useState } from 'react';
import { CHANGES, FILLS, LANE_KINDS, LINK_KINDS, markGap, removeGap, removeLane, removeSteps, updateGap, updateLane, updateLink, updateStep, removeLinks } from './model.js';

function TextField({ label, value, onCommit, multiline = false, maxLength = 120, type = 'text' }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const commit = () => {
    const next = type === 'number' ? Math.max(0, Math.min(10_000, Number.parseInt(draft, 10) || 0)) : draft;
    if (next !== value) onCommit(next);
  };
  const props = {
    value: draft,
    maxLength,
    onChange: (event) => setDraft(event.target.value),
    onBlur: commit,
    onKeyDown: (event) => {
      // 日本語の変換を確定する Enter では入れない
      if (event.key === 'Enter' && !multiline && !event.nativeEvent.isComposing) event.currentTarget.blur();
    },
  };
  return (
    <label className="wf-field">
      <span>{label}</span>
      {multiline ? <textarea rows={2} {...props} /> : <input type={type === 'number' ? 'number' : 'text'} min={type === 'number' ? 0 : undefined} {...props} />}
    </label>
  );
}

function Select({ label, value, options, onCommit }) {
  return (
    <label className="wf-field">
      <span>{label}</span>
      <select value={value ?? ''} onChange={(event) => onCommit(event.target.value)}>
        {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

function GapEditor({ gap, onGaps, gaps }) {
  return (
    <section className="wf-gap" aria-label="穴">
      <h3>穴</h3>
      <TextField label="何が困るか" value={gap.problem} multiline onCommit={(problem) => onGaps(updateGap(gaps, gap.id, { problem }))} />
      {gap.suggested && <p className="wf-suggested">AI の案: {FILLS[gap.suggested]}{gap.reason ? `。${gap.reason}` : ''}</p>}
      <fieldset className="wf-fills">
        <legend>埋め方(決めるのは人)</legend>
        {Object.entries(FILLS).map(([key, text]) => (
          <label key={key}>
            <input type="radio" name={`fill-${gap.id}`} checked={gap.fill === key} onChange={() => onGaps(updateGap(gaps, gap.id, { fill: key }))} /> {text}
          </label>
        ))}
        <label>
          <input type="radio" name={`fill-${gap.id}`} checked={!gap.fill} onChange={() => onGaps(updateGap(gaps, gap.id, { fill: null }))} /> まだ決めない
        </label>
      </fieldset>
      <TextField label="埋め方の理由" value={gap.reason} multiline onCommit={(reason) => onGaps(updateGap(gaps, gap.id, { reason }))} />
      <button type="button" className="wf-quiet" onClick={() => onGaps(removeGap(gaps, gap.id))}>穴の印を外す</button>
    </section>
  );
}

function StepEditor({ step, map, gaps, future, onMap, onGaps, onSelect }) {
  const gap = future ? null : gaps.find((entry) => entry.step === step.id);
  const set = (patch) => onMap(updateStep(map, step.id, patch));
  return (
    <div className="wf-panel-body">
      <h2>段</h2>
      {step.guess && (
        <p className="wf-note wf-note-guess">
          話に出ていない段です(推測)。
          <button type="button" onClick={() => set({ checkedAt: new Date().toISOString() })}>合っている(確かめた)</button>
        </p>
      )}
      {future && step.change && <p className="wf-note">これからの図: {CHANGES[step.change]}{step.fill ? `(${FILLS[step.fill]})` : ''}</p>}
      <TextField label="すること" value={step.title} maxLength={60} onCommit={(title) => set({ title })} />
      <Select label="誰が(帯)" value={step.lane} options={Object.fromEntries(map.lanes.map((lane) => [lane.id, lane.name]))} onCommit={(lane) => set({ lane })} />
      <TextField label="使う道具" value={step.tool} maxLength={40} onCommit={(tool) => set({ tool })} />
      <TextField label="受け取るもの" value={step.input} maxLength={80} onCommit={(input) => set({ input })} />
      <TextField label="渡すもの" value={step.output} maxLength={80} onCommit={(output) => set({ output })} />
      <div className="wf-row">
        <TextField label="頻度" value={step.frequency} maxLength={40} onCommit={(frequency) => set({ frequency })} />
        <TextField label="1 回の分" value={step.minutes} type="number" onCommit={(minutes) => set({ minutes })} />
      </div>
      <TextField label="困りごと" value={step.pain} multiline onCommit={(pain) => set({ pain })} />
      {step.sources?.length > 0 && <p className="wf-muted">元の要点: {step.sources.join('、')}</p>}
      {!future && (gap ? <GapEditor gap={gap} gaps={gaps} onGaps={onGaps} /> : <button type="button" onClick={() => onGaps(markGap(gaps, step))}>ここに穴の印を付ける</button>)}
      <button
        type="button"
        className="wf-danger"
        onClick={() => {
          onMap(removeSteps(map, [step.id]), [step.id]);
          onSelect(null);
        }}
      >
        この段を消す
      </button>
    </div>
  );
}

function LaneEditor({ lane, map, onMap, onSelect }) {
  const used = map.steps.some((step) => step.lane === lane.id);
  return (
    <div className="wf-panel-body">
      <h2>帯</h2>
      <TextField label="名前(役や部署)" value={lane.name} maxLength={40} onCommit={(name) => onMap(updateLane(map, lane.id, { name }))} />
      <Select label="種類" value={lane.kind} options={LANE_KINDS} onCommit={(kind) => onMap(updateLane(map, lane.id, { kind }))} />
      <button
        type="button"
        className="wf-danger"
        disabled={used}
        onClick={() => {
          onMap(removeLane(map, lane.id));
          onSelect(null);
        }}
      >
        この帯を消す
      </button>
      {used && <p className="wf-muted">段のある帯は消せません。先に段を別の帯へ動かすか、消してください。</p>}
    </div>
  );
}

function LinkEditor({ link, map, onMap, onSelect }) {
  const name = (id) => map.steps.find((step) => step.id === id)?.title ?? id;
  return (
    <div className="wf-panel-body">
      <h2>つなぎ</h2>
      <p className="wf-muted">{name(link.from)} → {name(link.to)}</p>
      <Select label="渡し方" value={link.kind} options={LINK_KINDS} onCommit={(kind) => onMap(updateLink(map, link.id, { kind }))} />
      <TextField label="メモ" value={link.note} maxLength={80} onCommit={(note) => onMap(updateLink(map, link.id, { note }))} />
      <button
        type="button"
        className="wf-danger"
        onClick={() => {
          onMap(removeLinks(map, [link.id]));
          onSelect(null);
        }}
      >
        このつなぎを消す
      </button>
    </div>
  );
}

function Overview({ map, gaps, future, counts, onSelect }) {
  return (
    <div className="wf-panel-body">
      <h2>{future ? 'これからの流れ' : '今の流れ'}</h2>
      <p className="wf-muted">段をクリックすると直せます。段の右の丸から次の段の左の丸へ引くと、つなぎができます。段を動かすと、帯と順番が変わります。</p>
      <dl className="wf-counts">
        <dt>段</dt>
        <dd>{counts.steps}</dd>
        <dt>分かっている時間</dt>
        <dd>{counts.minutesKnown} 分{counts.stepsWithoutMinutes > 0 ? `(時間の分からない段 ${counts.stepsWithoutMinutes})` : ''}</dd>
        <dt>手のつなぎ</dt>
        <dd>{counts.manualLinks}</dd>
      </dl>
      {!future && (
        <section aria-label="穴の一覧">
          <h3>穴 {gaps.length}(埋め方を決めていない {gaps.filter((gap) => !gap.fill).length})</h3>
          <ul className="wf-gap-list">
            {gaps.map((gap) => {
              const step = map.steps.find((entry) => entry.id === gap.step);
              return (
                <li key={gap.id}>
                  <button type="button" className="wf-link-button" onClick={() => onSelect({ type: 'step', id: gap.step })}>
                    {step?.title ?? gap.step}
                  </button>
                  <span className="wf-muted">{gap.fill ? FILLS[gap.fill] : '埋め方を選ぶ'}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

// onMap(nextMap, removedSteps) は図を直す。onGaps(nextGaps) は穴を直す(今の図だけ)
export function Panel({ map, gaps, future, selection, counts, onMap, onGaps, onSelect }) {
  const step = selection?.type === 'step' ? map.steps.find((entry) => entry.id === selection.id) : null;
  const lane = selection?.type === 'lane' ? map.lanes.find((entry) => entry.id === selection.id) : null;
  const link = selection?.type === 'link' ? map.links.find((entry) => entry.id === selection.id) : null;
  return (
    <aside className="wf-panel" aria-label="直す欄">
      {step && <StepEditor key={step.id} step={step} map={map} gaps={gaps} future={future} onMap={onMap} onGaps={onGaps} onSelect={onSelect} />}
      {lane && <LaneEditor key={lane.id} lane={lane} map={map} onMap={onMap} onSelect={onSelect} />}
      {link && <LinkEditor key={link.id} link={link} map={map} onMap={onMap} onSelect={onSelect} />}
      {!step && !lane && !link && <Overview map={map} gaps={gaps} future={future} counts={counts} onSelect={onSelect} />}
    </aside>
  );
}
