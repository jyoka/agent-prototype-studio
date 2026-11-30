// 次の一手の帯(ui-ux-v2.md の 2.2、10.4)。1 文と、強い色のボタン(.primary)を多くて 1 つ。押せないボタンは置かず、何が足りないかを文で言う。
// 1 文(12 の状態のときは 3 つの文)、帯の自前のボタン(#next-go)、弱いボタン「止める」(#next-stop)は、store の next を描く(studio.js の renderBand が書く)。
// 作業台のボタンを出すときは、まだ studio.js がその要素を #next-slot に移す(同じボタンが 2 つにならないように)。帯の自前のボタンとは同時に出さない
import { StateLine } from '../parts/StateLine.jsx';
import { useFrame } from '../store.js';

export function NextBand() {
  const next = useFrame((frame) => frame.next);
  return (
    <section id="next-band" className="next-band" aria-label="次の一手" data-outcome={next.outcome}>
      <span className="next-label">次の一手</span>
      <div className="next-main">
        <StateLine id="next-text" className="next-text" kind={next.state} words={next.words} text={next.text} data-tone={next.tone} />
        {/* 承認を押す人の名前(4.1)。審査の承認を待つ間だけ、帯の 1 文の下に小さく出す。会のときは「声に出した人」も。まだ studio.js が出し分ける */}
        <div id="review-who" className="next-who review-who" hidden>
          <label htmlFor="review-pressed">承認を押す人の名前(書かなくても進めます。Studio は本人を確かめません)</label>
          <input id="review-pressed" type="text" maxLength={40} autoComplete="off" />
          <label htmlFor="review-spoken" id="review-spoken-label" hidden>声に出した人</label>
          <input id="review-spoken" type="text" maxLength={40} autoComplete="off" hidden />
        </div>
      </div>
      <div id="next-slot" className="next-slot">
        {/* 段を移るだけの操作(作業台のボタンと名前が重ならないようにする) */}
        {next.go && <button type="button" id="next-go" className="primary" onClick={() => next.go.run()}>{next.go.label}</button>}
        {/* 作っている間だけ(4.3)。作る AI の欄の「止める」と同じ操作 */}
        {next.stop && <button type="button" id="next-stop" className="quiet" onClick={() => next.stop()}>止める</button>}
      </div>
    </section>
  );
}
