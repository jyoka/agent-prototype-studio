// 仕組みの引き出し(ui-ux-v2.md の 2.2、10.4)。「仕組みを見る」か . のキーで開き、もう一度で閉じる。作業台を隠さず、横に並べる。
// 開発者向けの詳細(接続、試験用の依頼、ビルド、プロダクト内 AI、構成と前提、実行の記録、試作品からの知らせ)を置く。
// 開け閉めは store の drawer を描く(studio.js の setDrawer が書く)。中身は、まだ studio.js が書く
import { useFrame } from '../store.js';

export function MechanismDrawer() {
  const open = useFrame((frame) => frame.drawer) === 'mechanism';
  return (
    <aside id="mechanism" className="drawer mechanism" aria-labelledby="mechanism-heading" tabIndex={-1} hidden={!open}>
      <div className="drawer-head">
        <h2 id="mechanism-heading">仕組み</h2>
        <button type="button" id="mechanism-close" className="drawer-close" aria-label="仕組みを閉じる" title="閉じる(. か Esc)">×</button>
      </div>
      <p className="muted">本当はどう動いているかです。プロンプト、記録、接続を、作業台の横で読めます。</p>
      <div id="dev-details" className="dev-details">
        {/* 試作品の中の AI と作る前の審査のプロンプトの全文(AI 構成の審査の harness から読む) */}
        <section id="mechanism-prompts" aria-labelledby="prompts-heading">
          <h3 id="prompts-heading">プロンプト</h3>
          <div id="mechanism-prompts-body"></div>
        </section>
        <section aria-labelledby="agent-heading">
          <h3 id="agent-heading">作る AIの接続</h3>
          <div id="agent-status" className="agent-status"></div>
        </section>
        {/* 偽接続(STUDIO_AGENT=fake)で試せる依頼。利用者の画面には出さない(ux-redesign.md 5 節、U4) */}
        <section id="test-requests" hidden>
          <h3 id="test-requests-heading">試験用の依頼</h3>
          <p className="muted">偽の作る AI が扱える依頼です。押すと「作る AI」の欄の依頼に入ります。</p>
          <ul id="test-request-list" className="test-request-list" aria-label="偽の作る AI で試せる例"></ul>
        </section>
        <section aria-labelledby="build-heading">
          <h3 id="build-heading">ビルド</h3>
          <div id="build-status" className="build-status"></div>
          <button type="button" id="rebuild" className="detail-button" disabled title="app/ のファイルから試作品を作り直します。作る AI の変更の後は自動で作り直されます">ファイルから作り直す</button>
        </section>
        <section aria-labelledby="ai-heading">
          <h3 id="ai-heading">プロダクト内 AI</h3>
          <div id="ai-status" className="ai-status"></div>
        </section>
        {/* 構成(app/composition.json と app/compositions/)と前提の選び方。構成のない試作品では出さない(agent-simulation.md の sim-10) */}
        <section id="sim-choice" aria-labelledby="sim-choice-heading" hidden>
          <h3 id="sim-choice-heading">構成と前提</h3>
          <div id="sim-choice-body" className="sim-choice"></div>
        </section>
        <section aria-labelledby="trace-heading">
          <h3 id="trace-heading">AI の実行の記録</h3>
          <div id="ai-trace" className="ai-trace"></div>
        </section>
        <section aria-labelledby="events-heading">
          <h3 id="events-heading">試作品からの知らせ</h3>
          <p id="events-empty" className="muted">まだありません</p>
          <ul id="events" className="events"></ul>
        </section>
        <section aria-labelledby="reopen-heading">
          <h3 id="reopen-heading">画面を読み込み直す</h3>
          <button type="button" id="reopen" className="detail-button" disabled title="画面だけを読み直します。会話と状態はそのまま">画面を読み込み直す</button>
          <p className="muted">試作品が止まったように見えるときに使います。会話と状態はそのままです。</p>
        </section>
      </div>
    </aside>
  );
}
