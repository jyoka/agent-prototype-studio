// 次の一手の帯(ui-ux-v2.md の 2.2、10.4)。1 文と、強い色のボタン(.primary)を多くて 1 つ。押せないボタンは置かず、何が足りないかを文で言う。
// ボタンは、今の段の作業台にあるものを studio.js がこの帯(#next-slot)に移して出す(同じボタンが 2 つにならないように)
export function NextBand() {
  return (
    <section id="next-band" className="next-band" aria-label="次の一手">
      <span className="next-label">次の一手</span>
      <div className="next-main">
        <p id="next-text" className="next-text"></p>
        {/* 承認を押す人の名前(4.1)。審査の承認を待つ間だけ、帯の 1 文の下に小さく出す。会のときは「声に出した人」も */}
        <div id="review-who" className="next-who review-who" hidden>
          <label htmlFor="review-pressed">承認を押す人の名前(書かなくても進めます。Studio は本人を確かめません)</label>
          <input id="review-pressed" type="text" maxLength={40} autoComplete="off" />
          <label htmlFor="review-spoken" id="review-spoken-label" hidden>声に出した人</label>
          <input id="review-spoken" type="text" maxLength={40} autoComplete="off" hidden />
        </div>
      </div>
      <div id="next-slot" className="next-slot"></div>
    </section>
  );
}
