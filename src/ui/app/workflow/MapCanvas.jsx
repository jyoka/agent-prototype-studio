// 業務の流れ図の絵(React Flow)。帯は横に長い帯、段はカード、つなぎは矢印。
// 図の正は model(サーバーの workflow-map.json)。ここでは絵に直して出し、動かした、つないだ、消したを onChange で返す。
// 外から来た文字(段の名前など)は、React の {} で文字として出す
import { useEffect, useMemo, useState } from 'react';
import { applyNodeChanges, Background, Controls, Handle, MarkerType, Position, ReactFlow, useReactFlow, useStore } from '@xyflow/react';
import { CHANGES, COL_W, FILLS, LABEL_W, LANE_H, LANE_KINDS, LINK_KINDS, addLink, lastCol, mapWidth, laneY, moveStep, NODE_W, placeAt, removeLinks, removeSteps, stepPosition } from './model.js';

function LaneNode({ data }) {
  return (
    <div className={`wf-lane wf-lane-${data.lane.kind}${data.selected ? ' is-selected' : ''}`} style={{ width: data.width, height: LANE_H }}>
      <div className="wf-lane-label">
        <span className="wf-lane-name">{data.lane.name}</span>
        <span className="wf-lane-kind">{LANE_KINDS[data.lane.kind]}</span>
      </div>
    </div>
  );
}

function StepNode({ data, selected }) {
  const { step, gap, future, dim, approval, present } = data;
  const change = future ? step.change : null;
  const classes = ['wf-step', selected ? 'is-selected' : '', step.guess ? 'is-guess' : '', gap ? 'has-gap' : '', change ? `change-${change}` : '', step.fill ? `fill-${step.fill}` : '', dim ? 'is-dim' : '', approval ? 'is-approval' : ''].filter(Boolean).join(' ');
  // 見せるときは、直す人への案内(「確かめた」を押す、埋め方を選ぶ)を出さない
  const guessTitle = present ? '話に出ていない段です。推測で描きました' : '話に出ていない段です。合っていれば「確かめた」を押してください';
  const gapText = gap?.fill ? `穴: ${FILLS[gap.fill]}` : present ? '穴' : '穴: 埋め方を選ぶ';
  return (
    <div className={classes} style={{ width: NODE_W }}>
      <Handle type="target" position={Position.Left} />
      <div className="wf-step-badges">
        {step.guess && <span className="wf-badge wf-badge-guess" title={guessTitle}>推測</span>}
        {!future && gap && <span className="wf-badge wf-badge-gap">{gapText}</span>}
        {future && approval && <span className="wf-badge wf-badge-approval">人が承認する</span>}
        {future && change && change !== 'same' && <span className={`wf-badge wf-badge-${change}`}>{CHANGES[change]}</span>}
        {future && step.fill && step.fill !== 'human' && <span className="wf-badge wf-badge-fill">{FILLS[step.fill]}</span>}
      </div>
      <div className="wf-step-title">{step.title}</div>
      <div className="wf-step-meta">
        {step.tool && <span className="wf-chip">{step.tool}</span>}
        {step.minutes > 0 && <span className="wf-minutes">{step.minutes} 分</span>}
        {step.frequency && <span className="wf-frequency">{step.frequency}</span>}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { lane: LaneNode, step: StepNode };

// 読むだけの図は、枠の大きさが変わったら(窓を広げた、全画面にした)全体を入れ直す
function FitOnResize() {
  const { fitView } = useReactFlow();
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  useEffect(() => {
    if (width > 0 && height > 0) fitView({ padding: 0.08 });
  }, [fitView, width, height]);
  return null;
}

// tight は、帯をいちばん右の段のすぐ後で終える(右の空きを作らない)。紙に刷るとき、図を大きく入れるため
function toNodes(map, gaps, { future, selection, emphasis, approvals, present, tight }) {
  const width = tight ? Math.max(LABEL_W + lastCol(map) * COL_W + NODE_W + 24, 600) : Math.max(mapWidth(map), 900);
  const laneIndex = new Map(map.lanes.map((lane, index) => [lane.id, index]));
  const gapOf = new Map((gaps ?? []).map((gap) => [gap.step, gap]));
  const lanes = map.lanes.map((lane, index) => ({
    id: `lane:${lane.id}`,
    type: 'lane',
    position: { x: 0, y: laneY(index) },
    data: { lane, width, selected: selection?.type === 'lane' && selection.id === lane.id },
    draggable: false,
    selectable: false,
    deletable: false,
    connectable: false,
    zIndex: -1,
  }));
  const steps = map.steps.map((step) => ({
    id: step.id,
    type: 'step',
    position: stepPosition(laneIndex.get(step.lane) ?? 0, step.col),
    data: { step, gap: gapOf.get(step.id) ?? null, future, dim: Boolean(emphasis) && !emphasis.has(step.id), approval: approvals.has(step.id), present },
    selected: selection?.type === 'step' && selection.id === step.id,
  }));
  return [...lanes, ...steps];
}

function toEdges(map, selection) {
  return map.links.map((link) => ({
    id: link.id,
    source: link.from,
    target: link.to,
    type: 'smoothstep',
    label: link.note ? `${LINK_KINDS[link.kind]}: ${link.note}` : LINK_KINDS[link.kind],
    className: `wf-link wf-link-${link.kind}`,
    animated: link.kind === 'auto',
    markerEnd: { type: MarkerType.ArrowClosed },
    selected: selection?.type === 'link' && selection.id === link.id,
  }));
}

const NO_APPROVALS = new Set();

// readOnly は並べて見るときと、見せるとき。動かせず、つなげず、消せない。
// 見せるとき(present)は、emphasis の段だけを目立たせ、ほかを薄く出す。approvals は人が承認する段の id。
// tight はまとめを書き出すとき(帯の右の空きを作らない)
export function MapCanvas({ map, gaps, future = false, readOnly = false, present = false, tight = false, emphasis = null, approvals = NO_APPROVALS, selection = null, onSelect = () => {}, onChange = () => {}, ariaLabel }) {
  const built = useMemo(() => toNodes(map, gaps, { future, selection, emphasis, approvals, present, tight }), [map, gaps, future, selection, emphasis, approvals, present, tight]);
  const [nodes, setNodes] = useState(built);
  // 図が変わったら絵を置き直す(動かしている途中の位置は、離したときに図へ入る)
  useEffect(() => setNodes(built), [built]);
  const edges = useMemo(() => toEdges(map, selection), [map, selection]);

  return (
    <div className="wf-canvas" aria-label={ariaLabel} role="region">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        // 直すときは読める大きさで左上から。全体は右下の「全体を見る」で。並べて見るときは全体を出す
        fitView={readOnly}
        fitViewOptions={{ padding: 0.08 }}
        defaultViewport={{ x: 16, y: 16, zoom: 0.85 }}
        minZoom={0.2}
        maxZoom={1.5}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable={!readOnly}
        deleteKeyCode={readOnly ? null : ['Backspace', 'Delete']}
        onNodesChange={(changes) => setNodes((current) => applyNodeChanges(changes.filter((change) => change.type !== 'remove'), current))}
        onNodeDragStop={(_, node) => {
          if (node.type !== 'step') return;
          const place = placeAt(node.position, map.lanes);
          if (place) onChange({ map: moveStep(map, node.id, place) });
        }}
        onConnect={({ source, target }) => onChange({ map: addLink(map, source, target) })}
        onNodesDelete={(deleted) => {
          const ids = deleted.filter((node) => node.type === 'step').map((node) => node.id);
          if (ids.length > 0) onChange({ map: removeSteps(map, ids), removedSteps: ids });
        }}
        onEdgesDelete={(deleted) => onChange({ map: removeLinks(map, deleted.map((edge) => edge.id)) })}
        onNodeClick={(_, node) => onSelect(node.type === 'lane' ? { type: 'lane', id: node.data.lane.id } : { type: 'step', id: node.id })}
        onEdgeClick={(_, edge) => onSelect({ type: 'link', id: edge.id })}
        onPaneClick={() => onSelect(null)}
      >
        <Background gap={24} size={1} />
        {!readOnly && <Controls showInteractive={false} />}
        {readOnly && <FitOnResize />}
      </ReactFlow>
    </div>
  );
}
