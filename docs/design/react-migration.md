# Studio の画面を React に移す

Studio の画面を、手で DOM を組む書き方(`src/ui/studio.js`)から React に移す計画です。1 枚目のカード(task 28)で、束ね方と画面の枠を作りました。この文書は、作りと、残りのカードの順番を書きます。

- 画面、言葉、色の決まりの正は [ui-ux-v2.md](ui-ux-v2.md) のままです。この移行は作り直しではなく、同じ設計を React で書き直すだけです
- サーバー、API、操作は変えません(ui-ux-v2.md の 13 節「今の API と操作は全部残す」)
- ADR 0001 の守り(loopback だけ、トークン、`sandbox` の iframe、CSP)は弱めません

## 1. 結論

- 画面の枠は React が描きます。段の道筋、今の行、作業台の入れ物、次の一手の帯、仕組みの引き出しです(`src/ui/app/frame/`)
- 作業台の中身と素材の引き出しは、まだ前からの画面です。`index.html` の `<template>` に置き、枠が描いたときに決まった場所へ移します
- 束ねるのは Studio のサーバーです。起動の後に esbuild で 1 回だけ束ね、メモリーに持ち、`/studio.bundle.js` で出します。ビルドの手順は増えません
- 束ねた script が枠を描き終えてから、前からの `/studio.js` を読みます。`studio.js` は変えていません
- CSP は変えていません(`studio-server.js` の `studioCsp`。`script-src 'self'`)。束ねたものは 1 つのファイルで、inline の script も eval も使いません

## 2. 今の作り

```mermaid
flowchart LR
  html["index.html<br/>#studio-root と &lt;template&gt;"]
  bundle["/studio.bundle.js<br/>src/ui/app/ を束ねたもの"]
  frame["React の枠<br/>StudioFrame"]
  legacy["/studio.js<br/>前からの画面のコード"]
  server["studio-server.js<br/>ui-bundle.js が esbuild で束ねる"]

  server -- "起動の後に 1 回束ね、メモリーから出す" --> bundle
  html -- "script type=module" --> bundle
  bundle -- "1. flushSync で描く" --> frame
  frame -- "2. LegacyMount が template を移す" --> html
  bundle -- "3. import する" --> legacy
  legacy -- "id とクラスで探して、文と状態を書く" --> frame
```

読み込みの順番は次のとおりです。

1. ブラウザが `index.html` を読みます。中にあるのは、空の `#studio-root` と、前からの画面の `<template>` だけです
2. `/studio.bundle.js`(ES module)が動き、`#studio-root` に枠を描きます。`flushSync` で、同期で描き終えます
3. 枠の `LegacyMount` が、描いたとき(`useLayoutEffect`)に `<template>` の中身を移します。作業台は `#bench`、素材は `#materials`、スクリーンショットの窓は `#shot-dialog` です
4. 束ねた script が `/studio.js` を `import` します。`studio.js` は読み込んだときに id で要素を探すので、枠と中身がそろってから読みます

`studio.js` から見ると、DOM は前と同じです。id、クラス、属性、文は前の `index.html` と同じにしました。違うのは、枠の部品が `body` の直下ではなく `#studio-root` の下にあることだけです。`#studio-root` は `display: contents` なので、見た目と並びは変わりません。`body > …` で書いていた CSS は `.studio-root > …` に直しました。

## 3. 束ね方: 起動のときにメモリーで束ねる

`src/server/ui-bundle.js` が、`src/ui/app/main.jsx` を入口に esbuild で束ねます。

| 決め方 | 中身 |
|---|---|
| いつ束ねるか | 起動の後に 1 回(`index.js` の `warmUiBundle`)。束ね終わる前に画面が頼んだら、終わるのを待って出す |
| どこに置くか | メモリーだけ。ファイルに書かない |
| 失敗したら | `/studio.bundle.js` が 500 になり、ターミナルに esbuild の誤りが出る。次に頼まれたときにもう一度束ねる |
| 形 | 1 つの ES module、minify、React は本番用(`process.env.NODE_ENV` は `production`)。source map は付けない |
| 変えたとき | `src/ui/app/` を変えたら、Studio を起動し直す。見張って束ね直す仕組みは、まだない |

前もって束ねたファイルを置く案と比べて、こちらを選びました。理由は次の 3 つです。

- npm のパッケージとして入れたときも、そのまま動く。入れたフォルダーは読むだけでよい(task 29 の決まり)。esbuild と react はもともと動かすのに要る依存です
- 束ねたファイルを git に入れない。入れると、元の `.jsx` と食い違ったまま配る心配がある。`prepack` で作る手もあるが、clone して `npm start` する人にも同じ手順が要る
- かかる時間が小さい見込み。束ねるのは React と枠だけで、起動の後に先に始めるので、最初の画面はほとんど待たない。測った値は、まだない(このカードの作業の場には依存が入っておらず、測れなかった)

パッケージにするカード(task 29 の続き)で、前もって束ねる方が良いと分かったら、`ui-bundle.js` の中だけを変えます。サーバーの口(`/studio.bundle.js`)は同じにします。

## 4. フォルダーの形

```
src/ui/
  index.html            #studio-root と、まだ React にしていない画面の <template>
  studio.js             前からの画面のコード。画面を 1 つ移すたびに小さくなる
  studio.css            見た目。ui-ux-v2.md の 10.6 の変数を使う。部品ごとに分けるのは最後のカード
  guide.js              案内の言葉(12 の状態と「これは何?」)。studio.js が読む
  app/
    main.jsx            入口。枠を描き、studio.js を読む
    frame/              画面の枠(ui-ux-v2.md の 2.2)
      StudioFrame.jsx   枠の全体。上から段の道筋、今の行、作業台、次の一手の帯
      TopBar.jsx        上の帯(試作品のメニュー、保存、素材、表示)と段の道筋
      StageRail.jsx     9 つの段と、段の下の印
      NowLine.jsx       今の行(4 者、お試しか本物か、仕組みを見る)
      NextBand.jsx      次の一手の帯
      MechanismDrawer.jsx 仕組みの引き出し
      LegacyMount.jsx   前からの画面を枠の中に置く
src/server/ui-bundle.js 束ねる。studio-server.js が /studio.bundle.js で出す
```

これからのカードでは、段ごとの作業台を `src/ui/app/benches/<段>/` に、段をまたいで使う部品を `src/ui/app/parts/` に置きます。名前(ファイル、関数)は英語、画面の文は日本語です。JSX は `.jsx` で書き、TypeScript にはしません(周りのコードに合わせる)。

## 5. 前からの画面との同居

同居の決まりは 3 つです。

1. **枠は React、中身はまだ前から。** React が描く要素に、`studio.js` が文と状態(`hidden`、`data-*`、`textContent`)を書いてよい。今の枠の部品は状態を持たず、1 回描いたら描き直さないので、ぶつからない
2. **前からの画面は `LegacyMount` で置く。** React は、この要素の子を描かない。だから `studio.js` が中身を作り直しても、React は触らない。画面を 1 つ React にしたら、その部分を `<template>` から消す
3. **id とクラスは変えない。** E2E(`test/e2e/*.spec.js`)と `studio.js` の両方が使う。DOM の形を変えないといけないときは、同じカードで spec を直す

`test/unit/ui-frame.test.js` が、`studio.js` が `$('…')` で探す id が、枠か `<template>` に 1 つずつあることを確かめます。

## 6. 状態の持ち方

今(1 枚目)は、状態は全部 `studio.js` が持ちます。React の枠は形だけです。

次のカード(下の 2 枚目)から、状態を React に移します。決め方は次のとおりです。

- **小さな store を 1 つ作る。** `src/ui/app/store.js` に、決まった形の状態(今の段、4 者の文、次の一手、引き出しが開いているか など)と、変える関数を置く。React は `useSyncExternalStore` で読む。Redux などのライブラリは足さない
- **`studio.js` も同じ束に入れる。** 今の `studio.js` は別の script なので、束の中の store と同じものを使えない。2 枚目で `studio.js` と `guide.js` を `main.jsx` から `import` して 1 つに束ね、`studio.js` は store の関数を呼んで状態を書く。サーバーの `/studio.js` は、そのカードで消す
- **サーバーの読み書きは、今の関数をそのまま使う。** API を呼ぶ関数(トークンを付ける、3 秒ごとに読む)は `studio.js` から `src/ui/app/api.js` に移すだけにする。キャッシュのライブラリは足さない
- **外から来た文字は文字として出す。** React の `{}` で出す。`dangerouslySetInnerHTML`、`innerHTML` は使わない(`ui-frame.test.js` が `src/ui/app/` を見る)

## 7. 守り

- CSP は `studioCsp` のまま。束ねたものは `/studio.bundle.js` の 1 つで、`script-src 'self'` の下で読める。inline の script、`on*` の属性、eval、`new Function` は使わない(`ui-frame.test.js` と `server.test.js` が確かめる)
- 束ねたものは Studio の画面と同じ口から出す。Host を確かめ、`nosniff` と CSP を付ける。観察用の親ページの口(`createObserveHostHandler`)からは出さない
- `test/e2e/launch.spec.js` の「画面の枠は React が描き…」が、ブラウザで CSP の違反と script の誤りが出ないことを確かめる

## 8. 残りのカード

ui-ux-v2.md の 9 つの段と画面ごとに分けました。上から順に進めます。どれも 10〜15 分で読める大きさにします。どのカードも「サーバーと API は変えない」「書いてある E2E の spec が通る」「移した部分を `<template>` と `studio.js` から消す」を守ります。

| 順 | カード | 中身(1 行) | 確かめる E2E |
|---|---|---|---|
| 2 | 枠の状態を React に | store を作り、`studio.js` を同じ束に入れる。段の道筋、今の行、次の一手の帯、仕組みの引き出しの開け閉めを store で描く(`renderFrame` を置き換える) | frame、layout、guide、through、session |
| 3 | 上の帯のメニューと素材 | 試作品のメニュー(切り替え、新しく作る、版、この状態に戻す)、表示のメニュー、素材の引き出し(トークン、部品と指針、パッケージ) | versions、appearance、design-tokens、design-guides、design-packages、default-material |
| 4 | 段 1 話す、段 2 目的 | はじめの画面と、目的の聞き出し、目的の文書、本物の AI の同意のカード | onboarding、benches、intent、consent、launch |
| 5 | 会と整理の板 | 会の始めと終わり、会の帯、聞き取りの欄と整理の板、共有 | meeting、field-session、organize、share、share-roles、closing |
| 6 | 段 3 設計、段 4 審査 | 設計の案内(6 つの段の帯、案の比べ、データの棚)と、AI 構成の審査(流れの図、4 つの欄、承認) | design、review |
| 7 | 段 5 作る | 試す欄(試作品の iframe の入れ物、AI の切り替え、試し直す)と、作る AI の欄、結果の帯 | make、make-loop、fixed-flow、failures、improve-ai、mock-ai、claude-code、talk-surface、generality |
| 8 | 段 6 測る、段 7 質 | 測る(この 1 ターン、記録、場面、比べる表、構成と前提)と、質の見直しの表 | build-measure、trace、scene-runs、sim-choice、delegate、rag、quality、observe-human |
| 9 | 段 8 見せる、段 9 渡す | 見せる画面(お客さんと操作役)、コメント、確かめたい問いと、引き継ぎ(渡すものの一覧、本番開発へ渡す) | show、comments、handoff、screenshots |
| 10 | 片付け | `studio.js` と `index.html` の `<template>` を消す。`studio.css` を部品ごとに分ける(変数と `tokens.css` は変えない)。hld.md と CONTRIBUTING を直す | E2E の全体 |

どのカードでも、毎回 isolation と words の spec も回します(守りと言葉は全部の画面にかかるため)。

## 9. 決めていないこと

- 開発のときに、`src/ui/app/` を見張って束ね直すか。今は起動し直す。カードが進んで不便になったら、開発のときだけ esbuild の `context().rebuild()` を使う案を考える
- 束ねたもののキャッシュの仕方。今は `Cache-Control: no-store`(ほかの画面のファイルと同じ)。大きくなったら、名前に中身の hash を入れる
- 前もって束ねるか(3 節)。パッケージにするカードで決める
