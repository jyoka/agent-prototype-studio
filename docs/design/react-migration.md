# Studio の画面を React に移す

Studio の画面を、手で DOM を組む書き方(`src/ui/studio.js`)から React に移す計画です。1 枚目のカード(task 28)で、束ね方と画面の枠を作りました。2 枚目のカード(task 45)で、枠の状態を store に移し、`studio.js` を同じ束に入れました。この文書は、作りと、残りのカードの順番を書きます。

- 画面、言葉、色の決まりの正は [ui-ux-v2.md](ui-ux-v2.md) のままです。この移行は作り直しではなく、同じ設計を React で書き直すだけです
- サーバー、API、操作は変えません(ui-ux-v2.md の 13 節「今の API と操作は全部残す」)
- ADR 0001 の守り(loopback だけ、トークン、`sandbox` の iframe、CSP)は弱めません

## 1. 結論

- 画面の枠は React が描きます。段の道筋、今の行、作業台の入れ物、次の一手の帯、仕組みの引き出しです(`src/ui/app/frame/`)
- 枠の状態は、小さな store(`src/ui/app/store.js`)にあります。`studio.js` が store の関数で書き、React が `useSyncExternalStore` で読んで描きます(6 節)
- 作業台の中身と素材の引き出しは、まだ前からの画面です。`index.html` の `<template>` に置き、枠が描いたときに決まった場所へ移します
- 業務の流れ図(`src/ui/app/workflow/`)は、初めから React だけで作った最初の画面です。前からの画面のコードも `<template>` も使いません(5.1 節)
- 枠は前もって束ねます。`npm run build:ui` が esbuild で `dist/ui/studio.bundle.js` を作り、サーバーがそれを `/studio.bundle.js` で出します。`npm pack` と E2E は、先に束ねます(3 節。運営者が 2026-11-29 に決めた)
- ファイルがないときと `STUDIO_UI_DEV=1` のときだけ、サーバーが起動の後にメモリーで束ねます(開発用)
- `studio.js` と `guide.js` も、同じ束に入ります。`main.jsx` が、枠を描き終えてから `studio.js` を読みます。サーバーは `/studio.js` と `/guide.js` を出しません
- CSP は変えていません(`studio-server.js` の `studioCsp`。`script-src 'self'`)。束ねたものは 1 つのファイルで、inline の script も eval も使いません

## 2. 今の作り

```mermaid
flowchart LR
  html["index.html<br/>#studio-root と &lt;template&gt;"]
  bundle["/studio.bundle.js<br/>main.jsx から束ねたもの"]
  frame["React の枠<br/>StudioFrame"]
  store["store.js<br/>枠の状態"]
  legacy["studio.js<br/>前からの画面のコード"]
  dist["dist/ui/studio.bundle.js<br/>npm run build:ui が作る"]
  server["studio-server.js<br/>ui-bundle.js が読む"]

  dist -- "起動のときに 1 回読み、メモリーから出す" --> server
  server --> bundle
  html -- "script type=module" --> bundle
  bundle -- "1. mount.jsx が flushSync で描く" --> frame
  frame -- "2. LegacyMount が template を移す" --> html
  bundle -- "3. main.jsx の次の import" --> legacy
  legacy -- "枠の状態を書く" --> store
  store -- "useSyncExternalStore で読む" --> frame
  legacy -- "作業台の中身は id とクラスで探して書く" --> html
```

読み込みの順番は次のとおりです。

1. ブラウザが `index.html` を読みます。中にあるのは、空の `#studio-root` と、前からの画面の `<template>` と、束ねた script の 1 つだけです
2. `/studio.bundle.js`(ES module)が動きます。入口の `main.jsx` は、`mount.jsx` と `../studio.js` を、この順に `import` するだけです
3. `mount.jsx` が `#studio-root` に枠を描きます。`flushSync` で、同期で描き終えます
4. 枠の `LegacyMount` が、描いたとき(`useLayoutEffect`)に `<template>` の中身を移します。作業台は `#bench`、素材は `#materials`、スクリーンショットの窓は `#shot-dialog` です
5. `studio.js`(と `guide.js`)が動きます。`import` は書いた順に動くので、枠と中身がそろってから動きます。`studio.js` は読み込んだときに id で要素を探すので、この順番が要ります。`test/unit/ui-frame.test.js` が、束の中でこの順番になっていることを確かめます
6. 束は、`DOMContentLoaded` と `load` の前に終わります。前と同じです。`import()` で読むと、`load` の後に `studio.js` が動くことがあり、URL から鍵を消す前に `load` が来ました(launch の E2E で見つけた)。だから `import()` は使いません

`studio.js` から見ると、DOM は前と同じです。id、クラス、属性、文は前の `index.html` と同じにしました。違うのは、枠の部品が `body` の直下ではなく `#studio-root` の下にあることだけです。`#studio-root` は `display: contents` なので、見た目と並びは変わりません。`body > …` で書いていた CSS は `.studio-root > …` に直しました。

## 3. 束ね方: 前もって束ねたファイルを出す

運営者が 2026-11-29 に決めました。利用者は、CI が確かめたのと同じファイルを動かします。そのため、枠は前もって束ね、`npm pack` の tarball に入れます。

| 決め方 | 中身 |
|---|---|
| 束ねるもの | `scripts/build-ui.js`(`npm run build:ui`)が、`src/ui/app/main.jsx` を入口に esbuild で束ね、`dist/ui/studio.bundle.js` に書く。`src/ui/studio.js` と `src/ui/guide.js` も入る |
| いつ束ねるか | `npm pack` の `prepack`、E2E の前(`playwright.config.js` の `globalSetup`、`test/e2e/global-setup.js`)、手で `npm run build:ui` したとき |
| どこに置くか | `dist/ui/`。git には入れない(`.gitignore`)。`package.json` の `files` に入れて配る |
| 出し方 | `src/server/ui-bundle.js` が、起動のときに 1 回読み、メモリーに持って出す。esbuild は呼ばない |
| 開発用の道 | ファイルがないとき(clone したばかり)と、`STUDIO_UI_DEV=1` のときだけ、起動のときにメモリーで束ねる。ファイルには書かない |
| どちらの道か | 起動のときにターミナルに出す(`画面: 前もって束ねたファイルを使います` か `画面: src/ui/app/ をメモリーで束ねました`)。ファイルが `src/ui/app/`、`studio.js`、`guide.js` より古ければ、それも出す |
| 失敗したら | ファイルがなく、束ねるのにも失敗したら、起動のときに理由をターミナルに出す。`/` と `/studio.bundle.js` は、空の枠を出さずに 500 と理由の文を返す。次に頼まれたときに、もう一度束ねる |
| 形 | 1 つの ES module、minify、React は本番用(`process.env.NODE_ENV` は `production`)。source map は付けない。業務の流れ図と React Flow と `studio.js` が入って、今は 850 KB ほど(2026-12-01 に測った。`studio.js` を入れる前は 480 KB)。束ねるのは 0.1 秒かからない |

開発のときの流れは次のとおりです。

- `src/ui/app/`、`studio.js`、`guide.js` を変えながら見るときは、`STUDIO_UI_DEV=1 STUDIO_AGENT=fake npm start`。変えたら起動し直す。2 枚目から `studio.js` も束に入るので、ブラウザで読み込み直すだけでは変わらない
- `STUDIO_UI_DEV` を付けずに見るときは、先に `npm run build:ui`。付けないと、前に束ねた古いファイルを出すことがある(ターミナルに出る)
- E2E は、自分で束ねてから回る。手で束ねなくてよい

確かめるテストは次のとおりです。

- `test/unit/ui-bundle.test.js`: ファイルがあれば esbuild を呼ばない。ないときと開発用は、メモリーで束ねる
- `test/integration/npm-package.test.js`: tarball に `dist/ui/studio.bundle.js` が入り、入れたパッケージは、そのファイルをそのまま出す
- `test/e2e/launch.spec.js`: E2E が、前もって束ねたファイルで動いている

前の版(このカードの初め)は、起動のたびにメモリーで束ねていました。それだと、配るものと CI で確かめたものが、同じだと言えません。

## 4. フォルダーの形

```
src/ui/
  index.html            #studio-root と、まだ React にしていない画面の <template>。script は束ねた 1 つだけ
  studio.js             前からの画面のコード。main.jsx が束に入れる。画面を 1 つ移すたびに小さくなる
  studio.css            見た目。ui-ux-v2.md の 10.6 の変数を使う。部品ごとに分けるのは最後のカード
  guide.js              案内の言葉(12 の状態と「これは何?」)。studio.js と parts/StateLine.jsx が読む
  app/
    main.jsx            入口。mount.jsx の次に studio.js を読む
    mount.jsx           枠を #studio-root に同期で描く
    store.js            枠の状態と、変える関数(6 節)
    api.js              API を呼ぶ関数(鍵を付ける、誤りを ApiError にする)。studio.js から移した
    parts/              段をまたいで使う部品
      StateLine.jsx     12 の状態の 1 行(guide.js の fillState と同じ形)
    frame/              画面の枠(ui-ux-v2.md の 2.2)
      StudioFrame.jsx   枠の全体。上から段の道筋、今の行、作業台、次の一手の帯
      TopBar.jsx        上の帯(試作品のメニュー、保存、素材、表示)と段の道筋
      StageRail.jsx     9 つの段と、段の下の印
      NowLine.jsx       今の行(4 者、お試しか本物か、仕組みを見る)
      NextBand.jsx      次の一手の帯
      MechanismDrawer.jsx 仕組みの引き出し
      LegacyMount.jsx   前からの画面を枠の中に置く
      (StudioFrame.jsx の BodyAttributes が、body の data-drawer、data-compact-open、data-rail を書く)
    workflow/           業務の流れ図(React だけの画面。5.1 節)
      WorkflowView.jsx  画面の全体。タブ、ボタン、直したものを順にサーバーへ置く
      MapCanvas.jsx     帯と段とつなぎの図(React Flow)
      Panel.jsx         右の欄。段、帯、つなぎ、穴を直す
      model.js          図を直す関数(React に依存しない)
      Present.jsx、present.js  見せる(4 つの場面)
      Summary.jsx、summary.js  まとめを書き出す(印刷と Markdown)
      api.js            流れ図の API を呼ぶ(トークンを付ける。鍵の置き場の名前は ../api.js から)
scripts/build-ui.js     npm run build:ui。dist/ui/studio.bundle.js に束ねる
src/server/ui-bundle.js 束ねたファイルを読む(なければメモリーで束ねる)。studio-server.js が /studio.bundle.js で出す
dist/ui/                束ねたもの。git に入れず、npm pack で配る
```

これからのカードでは、段ごとの作業台を `src/ui/app/benches/<段>/` に、段をまたいで使う部品を `src/ui/app/parts/`(2 枚目で作った)に置きます。名前(ファイル、関数)は英語、画面の文は日本語です。JSX は `.jsx` で書き、TypeScript にはしません(周りのコードに合わせる)。

## 5. 前からの画面との同居

同居の決まりは 3 つです。

1. **枠の状態は store、中身はまだ前から。** 枠のうち store で描く部分(下の表)は、`studio.js` が DOM に書かない。store の関数で書く。React は、同じ要素のまま描き直す。ほかの要素(段の印、知らせの帯、引き出しの中身など)は、まだ `studio.js` が文と状態(`hidden`、`data-*`、`textContent`)を書いてよい。React はそれらの属性を初めの値から変えないので、ぶつからない
2. **前からの画面は `LegacyMount` で置く。** React は、この要素の子を描かない。だから `studio.js` が中身を作り直しても、React は触らない。画面を 1 つ React にしたら、その部分を `<template>` から消す
3. **id とクラスは変えない。** E2E(`test/e2e/*.spec.js`)と `studio.js` の両方が使う。DOM の形を変えないといけないときは、同じカードで spec を直す

`test/unit/ui-frame.test.js` が、`studio.js` が `$('…')` で探す id が、枠か `<template>` に 1 つずつあることを確かめます。

2 枚目の後、枠の要素の持ち主は次のとおりです。

| 要素 | 描くもの | 書くもの |
|---|---|---|
| 段のボタン(番号、名前、印、`data-state`、`aria-current`、`disabled`)、`#stage-count`、`#stage-compact`(文、`aria-*`、見せている間の `disabled`)、`#meeting-band` の `hidden`、`#rail-toggle` | React(`StageRail.jsx`) | `studio.js` の `renderRail` が store の `rail` に書く |
| まとめた段の道筋の開け閉め(`aria-expanded`、`body` の `data-compact-open`) | React | React の押す操作と、`studio.js` の `setCompact` が store の `compactOpen` に書く |
| 今の行の 4 者の文と `data-active`、`#actor-others`、`#fiction-mark`、`#dev-agent-mark`、`#ai-mode`、`#real-ai-now`(出すかと `aria-expanded`)、`#ai-mode-info` の中身 | React(`NowLine.jsx`) | `studio.js` の `renderNowLine` が store の `now` に書く。お試しの中身の開け閉めは React が `trialOpen` に書く |
| 次の一手の 1 文(12 の状態の 3 つの文)と `data-tone`、`#next-band` の `data-outcome`、`#next-go`、`#next-stop` | React(`NextBand.jsx`) | `studio.js` の `renderBand` が store の `next` に書く。帯の自前のボタンの動き(`go.run`)も store に入る |
| 仕組みの引き出しと素材の引き出しの `hidden`、2 つのボタンの `aria-expanded`、`body` の `data-drawer` | React | `studio.js` の `setDrawer` が store の `drawer` に書く |
| 作業台のボタンを次の一手の帯に移す(`#next-slot` の中) | `studio.js`(`moveToBand`) | 作業台を React にするカードで、帯の中身も store に移す |
| 会の帯の中身、段の印(`*-mark`)、`#real-ai-now-info` の中身(同意のカード)、引き出しの中身、`#banner`、`#review-who` | `studio.js` | 5 枚目(会)、4 枚目(同意)ほか、その画面のカード |

### 5.1 React だけで作った画面: 業務の流れ図

業務の流れ図([ADR 0006 の前半](../adr/0006-tech-stack-for-running-workflows.md#前半-聞き取りから業務の流れ図へ採用))は、前からの画面を移したのではなく、初めから React で作りました。上の 3 つの決まりの外にあります。

- `StudioFrame` が `WorkflowView` を描きます。`<template>` にも `studio.js` にも、この画面の要素はありません
- 開くのは上の帯の「業務の流れ図」のボタン(`TopBar.jsx`)です。ボタンは window の `studio:workflow-open` の出来事を出し、`WorkflowView` が受けて開きます
- どの試作品かは、開くときに store の `projectId` を読みます(`getFrame()`)。`studio.js` が、試作品を選ぶたびに書きます。前は `body` の `data-workflow-project` でしたが、2 枚目で store に替えました。前からの画面から React の画面へ渡すのは、この 1 つだけです
- 流れ図の中の状態は `WorkflowView` が自分で持ちます(`useState`)。枠の外の画面なので、store には入れません。サーバーの呼び出しは `workflow/api.js` で、トークンは `studio.js` が起動のときに `sessionStorage` に置いたもの(`api.js` の `loadToken`)を使います
- 図は React Flow(`@xyflow/react`)で描きます。見た目の CSS は、束に入れずに `/xyflow.css` で出します(`studio-server.js`。CSP の `style-src 'self'` のまま)。React Flow の名前の表示(attribution)は消しません
- 図を直す関数、見せる場面、まとめの中身は React に依存しないファイルに置き、単体のテストで確かめます(`test/unit/workflow-ui-model.test.js`、`workflow-present.test.js`、`workflow-summary.test.js`)。画面は E2E で確かめます(`test/e2e/workflow-map.spec.js`、`workflow-present.spec.js`、`workflow-summary.spec.js`)

これからの画面も、移すのではなく新しく作るときは、この形に合わせます。

## 6. 状態の持ち方

2 枚目(task 45)で、枠の状態を store に移しました。決め方は次のとおりです。

- **小さな store を 1 つ作る。** `src/ui/app/store.js` に、決まった形の状態と、変える関数を置く。React は `useSyncExternalStore`(`useFrame`)で読む。Redux などのライブラリは足さない
- **状態の形は決まっている。** `projectId`(選んでいる試作品)、`rail`(段の道筋)、`compactOpen`、`now`(今の行)、`trialOpen`、`next`(次の一手の帯)、`drawer`(開いている引き出し)の 7 つ。はじめの値は `INITIAL_FRAME` で、書き換えられないようにしてある。変える関数は `setProject`、`setRail`、`setCompactOpen`、`setNowLine`、`setTrialOpen`、`setNext`、`setDrawer`
- **変えたら、その場で描き終える。** 変える関数は `flushSync` で描く。`studio.js` は、描いた直後に引き出しへフォーカスを移したり、帯が見えるかを読んだりするため。描いている最中に呼ばれたら(描いたことで起きた focus の出来事など)、知らせるだけにして、今の描き終わりの中で描く
- **`studio.js` も同じ束に入れる。** `main.jsx` が `studio.js` と `guide.js` を `import` して 1 つに束ねる。`studio.js` は store の関数を呼んで状態を書く。サーバーの `/studio.js` と `/guide.js` は消した
- **何を描くかは `studio.js` が決める。** 4 者が今何をしているか、次の一手は何かは、作業台の状態から決まる。だから決める関数(`actorStates`、`nextStep` など)は `studio.js` に残し、決めた結果だけを store に書く。作業台を React にするカードで、決める関数も移す
- **サーバーの読み書きは、今の関数をそのまま使う。** API を呼ぶ関数(鍵を付ける、誤りを `ApiError` にする)と、読む間隔(`POLL_MS`、3 秒)は `src/ui/app/api.js` に移した。中身は変えていない。鍵は `studio.js` が起動のときに `loadToken` で読む(`api.js` は読み込んだだけでは何もしない。Node の単体のテストも読むため)。キャッシュのライブラリは足さない
- **外から来た文字は文字として出す。** React の `{}` で出す。`dangerouslySetInnerHTML`、`innerHTML` は使わない(`ui-frame.test.js` が `src/ui/app/` と、同じ束に入る `studio.js`、`guide.js` を見る)

`test/unit/ui-store.test.js` が、状態の形、変えた部分だけが新しくなること、同じ値では知らせないこと、知らせの中で変えても止まらないことを確かめます。

## 7. 守り

- CSP は `studioCsp` のまま。束ねたものは `/studio.bundle.js` の 1 つで、`script-src 'self'` の下で読める。`index.html` の script は、これ 1 つだけ。inline の script、`on*` の属性、eval、`new Function` は使わない(`ui-frame.test.js` と `server.test.js` が確かめる。`server.test.js` は `/studio.js` と `/guide.js` が 404 になることも確かめる)
- 束ねたものは Studio の画面と同じ口から出す。Host を確かめ、`nosniff` と CSP を付ける。観察用の親ページの口(`createObserveHostHandler`)からは出さない
- `test/e2e/launch.spec.js` の「画面の枠は React が描き…」が、ブラウザで CSP の違反と script の誤りが出ないことを確かめる

## 8. 残りのカード

ui-ux-v2.md の 9 つの段と画面ごとに分けました。上から順に進めます。どれも 10〜15 分で読める大きさにします。どのカードも「サーバーと API は変えない」「書いてある E2E の spec が通る」「移した部分を `<template>` と `studio.js` から消す」を守ります。

| 順 | カード | 中身(1 行) | 確かめる E2E |
|---|---|---|---|
| 2 | 枠の状態を React に(済み。task 45) | store を作り、`studio.js` を同じ束に入れた。段の道筋、今の行、次の一手の帯、引き出しの開け閉めを store で描く(`renderFrame` の DOM の書き込みを置き換えた)。業務の流れ図は、試作品の id を store から読む | frame、layout、guide、through、session、launch、desktop-app(E2E の全体も回した) |
| 3 | 上の帯のメニューと素材 | 試作品のメニュー(切り替え、新しく作る、版、この状態に戻す)、表示のメニュー、素材の引き出し(トークン、部品と指針、パッケージ)。上の帯の「業務の流れ図」のボタンと LiveBuild の名前は、そのまま残す | versions、appearance、design-tokens、design-guides、design-packages、default-material、workflow-map、desktop-app |
| 4 | 段 1 話す、段 2 目的 | はじめの画面と、目的の聞き出し、目的の文書、本物の AI の同意のカード | onboarding、benches、intent、consent、launch |
| 5 | 会と整理の板 | 会の始めと終わり、会の帯、聞き取りの欄と整理の板、共有 | meeting、field-session、organize、share、share-roles、closing |
| 6 | 段 3 設計、段 4 審査 | 設計の案内(6 つの段の帯、案の比べ、データの棚)と、AI 構成の審査(流れの図、4 つの欄、承認) | design、review |
| 7 | 段 5 作る | 試す欄(試作品の iframe の入れ物、AI の切り替え、試し直す)と、作る AI の欄、結果の帯 | make、make-loop、fixed-flow、failures、improve-ai、mock-ai、claude-code、talk-surface、generality |
| 8 | 段 6 測る、段 7 質 | 測る(この 1 ターン、記録、場面、比べる表、構成と前提)と、質の見直しの表 | build-measure、trace、scene-runs、sim-choice、delegate、rag、quality、observe-human |
| 9 | 段 8 見せる、段 9 渡す | 見せる画面(お客さんと操作役)、コメント、確かめたい問いと、引き継ぎ(渡すものの一覧、本番開発へ渡す) | show、comments、handoff、screenshots |
| 10 | 片付け | `studio.js` と `index.html` の `<template>` を消す。`studio.css` を部品ごとに分ける(変数と `tokens.css` は変えない。業務の流れ図の見た目と `/xyflow.css` も含む)。hld.md と CONTRIBUTING を直す | E2E の全体 |

どのカードでも、毎回 isolation と words の spec も回します(守りと言葉は全部の画面にかかるため)。

### 8.1 計画の後に増えた画面(2 枚目で見直した)

1 枚目の後に、次の画面が増えました。どれも、新しくカードを足すものではありません。上の表の E2E に、関係する spec を足しました。

| 増えたもの | 枠か store に入れるか | どのカードで見るか |
|---|---|---|
| 業務の流れ図(#123)、見せる(#128)、まとめの書き出し(#126) | 初めから React だけの画面(5.1 節)。枠の外に重ねて出し、状態は自分で持つ。store から読むのは、開くときの試作品の id だけ(2 枚目で `body` の属性から替えた) | 移すカードはない。上の帯を変える 3 枚目と、片付けの 10 枚目で workflow-map、workflow-present、workflow-summary を回す |
| デスクトップアプリ(Electron。#124) | 画面のコードを持たない。窓は Studio と同じ `/` を開くので、束と読み込みの順番が変わると影響を受ける | 束や読み込みの順番を変えるカード(2 枚目、10 枚目)と、上の帯を変える 3 枚目で desktop-app を回す(画面のない Linux では飛ばす。`xvfb-run` で動かす) |
| LiveBuild の名前(#122) | 上の帯の名前(`TopBar.jsx` の `h1`)と言葉だけ | 毎回回す words の spec で見る |

## 9. 決めていないこと

- 開発のときに、`src/ui/app/` を見張って束ね直すか。今は `STUDIO_UI_DEV=1` で起動し直す。2 枚目から `studio.js` を変えたときも起動し直しが要るので、前より不便になった。不便が続くなら、開発のときだけ esbuild の `context().rebuild()` を使う案を考える
- 束ねたもののキャッシュの仕方。今は `Cache-Control: no-store`(ほかの画面のファイルと同じ)。大きくなったら、名前に中身の hash を入れる
