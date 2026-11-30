// 段の道筋(ui-ux-v2.md の 2.2、2.3、10.4)。左に試作品の名前のメニュー、真ん中に 9 つの段、右に保存、素材、表示。
// 段の道筋と、素材の引き出しが開いているかは store を描く。メニューの中身と一覧は、まだ studio.js が id とクラスで探して書く(docs/design/react-migration.md の 5 節)
import { StageRail } from './StageRail.jsx';
import { useFrame } from '../store.js';
import { OPEN_EVENT } from '../workflow/WorkflowView.jsx';

function ProjectSwitch() {
  return (
    <div className="project-switch">
      <button type="button" id="project-menu-button" className="menu-button" aria-haspopup="true" aria-expanded="false" aria-controls="project-menu">
        試作品: <span id="project-title">読み込んでいます…</span><span aria-hidden="true"> ▾</span>
      </button>
      {/* 試作品の名前のメニュー。切り替え、新しく作る、お客さんとの会を始める、版と「この状態に戻す」(13 節) */}
      <div id="project-menu" className="project-menu" hidden>
        <nav aria-label="試作品の一覧">
          <ul id="project-list"></ul>
          <button type="button" id="new-project" className="new-project">新しく作る</button>
          <button type="button" id="new-meeting" className="new-project">お客さんとの会を始める</button>
        </nav>
        <section className="versions" aria-labelledby="versions-heading">
          <h2 id="versions-heading">保存した状態</h2>
          <p id="working-status" className="working-status"></p>
          <form id="save-form" className="save-form">
            <label htmlFor="version-name">名前(なくてもよい)</label>
            <input id="version-name" type="text" maxLength={60} autoComplete="off" disabled />
            <button type="submit" id="save-version" disabled>保存</button>
          </form>
          <p id="versions-message" className="versions-message" role="status" hidden></p>
          <ol id="version-list" className="version-list" aria-label="保存した状態の一覧"></ol>
          <p className="muted">保存すると、試作品のファイルと、試作品の中の AI との会話と状態を残します。今の会話は Studio を止めると消えますが、保存したものは残ります。</p>
        </section>
      </div>
    </div>
  );
}

// 表示のメニュー(2.2)。色、動きを止める、会議室の大きさ、案内をもう一度出す。選んだものは、このブラウザが覚える
function DisplaySwitch() {
  return (
    <div className="display-switch">
      <button type="button" id="display-button" aria-controls="display-menu" aria-expanded="false">表示<span aria-hidden="true"> ▾</span></button>
      <div id="display-menu" className="display-menu" role="group" aria-label="表示" hidden>
        <fieldset>
          <legend>色</legend>
          <label><input type="radio" name="display-theme" value="light" /> ライト</label>
          <label><input type="radio" name="display-theme" value="dark" /> ダーク</label>
          <label><input type="radio" name="display-theme" value="system" defaultChecked /> OS に従う</label>
        </fieldset>
        <label><input type="checkbox" id="display-motion-off" /> 動きを止める</label>
        <label><input type="checkbox" id="display-room" /> 会議室の大きさ</label>
        {/* 覚えて出さなくなった「その場で」の 1 行を、全部もう一度出す(5.1) */}
        <button type="button" id="hints-reset" className="hints-reset">案内をもう一度出す</button>
        <p id="hints-reset-note" className="muted" role="status" hidden></p>
      </div>
    </div>
  );
}

export function TopBar() {
  const drawer = useFrame((frame) => frame.drawer);
  return (
    <header className="topbar">
      <div className="topbar-row">
        <h1>LiveBuild</h1>
        <ProjectSwitch />
        <div className="topbar-end">
          <span id="connection" className="connection" data-state="checking" hidden></span>
          <span id="save-mark" className="save-mark" hidden>保存していない変更があります</span>
          <button type="button" id="save-now" disabled>保存</button>
          <button type="button" className="workflow-button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))} aria-label="業務の流れ図"><span className="wide-only">業務の</span>流れ図</button>
          <button type="button" id="materials-button" aria-controls="materials" aria-expanded={String(drawer === 'materials')}>素材</button>
          <DisplaySwitch />
        </div>
      </div>
      <StageRail />
    </header>
  );
}
