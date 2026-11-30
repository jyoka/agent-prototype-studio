// 画面の枠(ui-ux-v2.md の 2.2)。上から「段の道筋」「今の行」「作業台」「次の一手の帯」。右に「仕組みの引き出し」と「素材」。
// どの段でも、この枠の中で作業台だけが入れ替わる。枠の状態は store(../store.js)を描く。作業台の中身と素材は、まだ前からの画面(LegacyMount)
import { useLayoutEffect } from 'react';
import { LegacyMount } from './LegacyMount.jsx';
import { MechanismDrawer } from './MechanismDrawer.jsx';
import { NextBand } from './NextBand.jsx';
import { NowLine } from './NowLine.jsx';
import { TopBar } from './TopBar.jsx';
import { useFrame } from '../store.js';
import { WorkflowView } from '../workflow/WorkflowView.jsx';

// 枠の状態のうち、CSS が body の属性で見るもの。開いている引き出し(data-drawer)、まとめた段の道筋を開いているか(data-compact-open)、
// 会の帯か 9 段か(data-rail)。body は React の外なので、描いたとき(useLayoutEffect)に書く
function BodyAttributes() {
  const drawer = useFrame((frame) => frame.drawer);
  const compactOpen = useFrame((frame) => frame.compactOpen);
  const rail = useFrame((frame) => frame.rail.mode);
  useLayoutEffect(() => {
    const { dataset } = document.body;
    if (drawer) dataset.drawer = drawer;
    else delete dataset.drawer;
    dataset.compactOpen = String(compactOpen);
    dataset.rail = rail;
  }, [drawer, compactOpen, rail]);
  return null;
}

// 素材の引き出し。開け閉めは store の drawer。中身は前からの画面
function MaterialsDrawer() {
  const open = useFrame((frame) => frame.drawer) === 'materials';
  return <LegacyMount as="aside" template="legacy-materials" id="materials" className="drawer" aria-labelledby="materials-heading" tabIndex={-1} hidden={!open} />;
}

export function StudioFrame() {
  return (
    <>
      <BodyAttributes />
      <TopBar />
      <NowLine />
      <div className="frame-body">
        {/* 作業台(2.2、2.4)。段ごとに中身が入れ替わる。横幅の上限は --bench-max */}
        <LegacyMount as="main" template="legacy-bench" id="bench" className="bench" aria-labelledby="bench-heading" />
        <MechanismDrawer />
        {/* 素材(2.2)。上の帯の「素材」で開く。自分のトークンと、部品と指針をつなぐ画面。作業台の横に並べる */}
        <MaterialsDrawer />
      </div>
      <NextBand />
      {/* 結果の帯のスクリーンショットを大きく見る */}
      <LegacyMount as="dialog" template="legacy-shot-dialog" id="shot-dialog" className="shot-dialog" aria-labelledby="shot-dialog-caption" />
      {/* 業務の流れ図(ADR-0006 の前半)。上の帯の「業務の流れ図」で開く。React だけで描く画面 */}
      <WorkflowView />
    </>
  );
}
