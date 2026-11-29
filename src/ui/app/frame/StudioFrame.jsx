// 画面の枠(ui-ux-v2.md の 2.2)。上から「段の道筋」「今の行」「作業台」「次の一手の帯」。右に「仕組みの引き出し」と「素材」。
// どの段でも、この枠の中で作業台だけが入れ替わる。作業台の中身と素材は、まだ前からの画面(LegacyMount)
import { LegacyMount } from './LegacyMount.jsx';
import { MechanismDrawer } from './MechanismDrawer.jsx';
import { NextBand } from './NextBand.jsx';
import { NowLine } from './NowLine.jsx';
import { TopBar } from './TopBar.jsx';
import { WorkflowView } from '../workflow/WorkflowView.jsx';

export function StudioFrame() {
  return (
    <>
      <TopBar />
      <NowLine />
      <div className="frame-body">
        {/* 作業台(2.2、2.4)。段ごとに中身が入れ替わる。横幅の上限は --bench-max */}
        <LegacyMount as="main" template="legacy-bench" id="bench" className="bench" aria-labelledby="bench-heading" />
        <MechanismDrawer />
        {/* 素材(2.2)。上の帯の「素材」で開く。自分のトークンと、部品と指針をつなぐ画面。作業台の横に並べる */}
        <LegacyMount as="aside" template="legacy-materials" id="materials" className="drawer" aria-labelledby="materials-heading" tabIndex={-1} hidden />
      </div>
      <NextBand />
      {/* 結果の帯のスクリーンショットを大きく見る */}
      <LegacyMount as="dialog" template="legacy-shot-dialog" id="shot-dialog" className="shot-dialog" aria-labelledby="shot-dialog-caption" />
      {/* 業務の流れ図(ADR-0006 の前半)。上の帯の「業務の流れ図」で開く。React だけで描く画面 */}
      <WorkflowView />
    </>
  );
}
