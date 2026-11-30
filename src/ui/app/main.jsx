// Studio の画面の入口(docs/design/react-migration.md)。/studio.bundle.js に、この 1 つから束ねる。
// 1. mount.jsx が React で枠を描き終える
// 2. 前からの画面のコード(../studio.js。案内の言葉の ../guide.js も)が動き、枠の状態を store に書く。作業台の中身は、まだ studio.js が DOM に書く
// import は書いた順に動く。studio.js は読み込んだときに id で要素を探すので、この順番が要る
import './mount.jsx';
import '../studio.js';
