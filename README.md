<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/banner-dark.svg">
  <img alt="LiveBuild のバナー。左に 1 文「お客さんの問題を解く AI のワークフローを、その場で作り、動かして見せ、承認してから動かし続ける。」と英語の同じ文。右にトークの画面、模擬のエージェント、プロンプトの枠、ツール(MCP)、ガードレール、記録の 6 つの層と、AI 構成の審査が縦に並ぶ。ガードレールに「止めた」の印、AI 構成の審査に「承認」の印が付いている" src="assets/brand/banner-light.svg">
</picture>

# agent-prototype-studio

**お客さんの問題を解く AI のワークフローを、その場で作り、動かして見せ、承認してから動かし続ける。**

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="assets/media/sim-trace-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/media/sim-trace-light.png">
  <source type="image/avif" srcset="assets/media/talk-guard.avif">
  <img alt="架空のバイト探しの試作品で「みなと町でバイトを探しています」と送ると、案内役が求人のカードを出す。「そのまま保存して」と送ると「記録「consent」がありません」と返る。右の記録の画面で、ツール save_wish の呼び出しと、ツールの守り requires が保存を止めたところが赤い字で出る" src="assets/media/talk-guard.gif">
</picture>

LiveBuild(仮の名前。前の名前は Prototype Studio)は、お客さんとの会で AI のワークフローを作って見せ、承認をもらうための、手元で動く道具です。特定の業種に寄せず、どの業務にも使います。AI の作りとは、エージェントの構成、harness(AI の周りで決まりを守らせるコード)、データと RAG、技術の組のことです。
今は、目的の聞き出しから、設計の案内、AI 構成の審査(人が 4 つを承認する)、試して測る、人に見せる、引き継ぐまでが動きます。会の後もワークフローを動かし続ける所は、まだ作っていません。どれも、人の確かめ(初めての人や現場の会で使えるか)はまだです([作っているもの](#作っているもの))。
Studio が出すのは、日付と根拠のある、今日の一番良い推測です。本番の品質は約束しません。

## しくみ

```mermaid
flowchart LR
    you(["利用者"]) -- "思いつきを書く" --> intent["目的の聞き出し<br/>目的の文書"]
    intent -- "文を依頼の欄に入れる" --> maker
    intent -- "設計に進む" --> design["設計の案内<br/>6 つの段の案を選ぶ"] -- "この設計で作る" --> review["AI 構成の審査<br/>人が 4 つを承認する"] -- "この構成で作る" --> maker
    you -- "作る AI の欄に頼む" --> maker["作る AI<br/>Claude Code / 偽接続"]
    maker -- "app/ を書き換える" --> app[("試作品 app/<br/>画面、構成、ツール、場面")]
    app -- "ビルドして iframe に出す" --> try["試す画面"]
    you -- "話す、ボタンを押す" --> try
    try -- "構成を書いた試作品" --> comp{{"構成 composition.json<br/>回し手、参加者、守り"}}
    evals["場面の回し<br/>段 6「測る」 / npm run evals"] -- "場面を構成 × 前提で流す" --> comp
    comp -- "harness" --> pai["プロダクト内 AI<br/>モック / Claude Code"]
    comp -- "agent" --> sim["模擬のエージェント<br/>モック / Claude Code"]
    sim -- "MCP(決まった名前だけ)" --> tools["ツールの MCP サーバー<br/>ツールの守り"]
    comp --> trace[("AI の実行の記録<br/>比べる表 report.md")]
    trace -- "読んで承認する" --> review
```

- 設計の案内の「この設計で作る」は、AI 構成の審査に進みます。4 つを承認すると作る AI が動き、承認と違う構成になると関門で止まります([AI 構成の審査](docs/design/ai-architecture-review.md)、[使い方](docs/usage.md#ai-構成の審査で-4-つを承認する))
- AI は 2 種類あります。作る AI は試作品のファイル(`app/`)を変えます。プロダクト内 AI は試作品の中で話し、構成を書いた試作品では参加者(模擬のエージェント、harness、人)の組になります。構成はデータで、ツールの守りは Studio のコードが必ず効かせます([agent-simulation.md](docs/design/agent-simulation.md))
- 既定は料金なしです。プロダクト内 AI と場面の回しはモックで動きます。実モデルは、画面で同意したとき(場面の回しは費用の上限も)と、`--real` に費用の上限を付けたときだけです。試作品は `sandbox` の iframe で動き、作る AI が書けるのは `app/` だけです([ADR 0001](docs/adr/0001-local-runtime-and-isolation.md))

## 特長

### 今できること

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/usage.md#ai-構成の審査で-4-つを承認する"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/media/review-dark.png"><img width="400" alt="AI 構成の審査の作業台。流れ図は、使う人、固定の流れ(コード)、言葉を読む(モデル)、読むもの 2 種(データ)、3 つの層(守り)、返事の順で、読んでいるデータの箱の縁が太い。承認 2 / 4・あと 2 つ。エージェントの構成(固定の流れ、おすすめ)と harness に ✓ 承認した。次の一手の帯に「データと RAG を承認する」" src="assets/media/review-light.png"></picture></a><br>
      <b>AI 構成の審査</b><br>作りを 4 つに分けて読み、承認するまで作る AI は動かない。</td>
    <td width="50%" valign="top"><a href="docs/usage.md#構成と前提を選ぶ"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/media/sim-choice-dark.png"><img width="400" alt="仕組みの引き出しの「構成と前提」。構成を選ぶ欄に、相手の会社のエージェントとこちらのツール、自社の harness だけ、受付と相談役と担当者の引き継ぎ、ツールだけを出す構成の 4 つ。前提を選ぶ欄に、カードを使える相手と、文とボタンだけの相手の 2 つ" src="assets/media/sim-choice-light.png"></picture></a><br>
      <b>構成の模擬</b><br>構成と前提を選ぶと、同じ試作品が別の組み方で話す。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/usage.md#ai-の実行の記録を見る"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/media/sim-trace-dark.png"><img width="400" alt="AI の実行の記録。模擬の案内役のプロンプトの部品、ツール save_wish の引数と失敗の結果、ツールの守り schema は通した、requires は止めたと理由が赤い字で並ぶ。最後に出口の確かめ 2 つが通した" src="assets/media/sim-trace-light.png"></picture></a><br>
      <b>守りの層</b><br>どの層の守りが止めたかと、その理由が記録に出る。</td>
    <td width="50%" valign="top"><a href="docs/usage.md#場面を回すnpm-run-evals"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/media/evals-compare-dark.png"><img width="400" alt="場面を回した比べる表。構成と前提の組 4 行に、接続(モック)、場面の数、確かめの合格、自然さ、ツールの再現率、誤った呼び出し、ツールが止めた数、止まらなかった数、費用 0 ドルが並ぶ" src="assets/media/evals-compare-light.png"></picture></a><br>
      <b>場面の比較</b><br>場面を構成と前提ごとに回し、1 つの表で比べる(<code>npm run evals</code>)。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/usage.md#質の見直し"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/media/quality-dark.png"><img width="400" alt="段 7「質」の質の見直し。右上に弱いボタン「試作品を自動で確かめる」、表の頭に「見た 3 / 11・まだ 8・直す 1」。測った数と AI の判断を別の列にした表に、アクセシビリティの違反は問題なしと出て、行ごとになぜ大事かと直し方が並ぶ" src="assets/media/quality-light.png"></picture></a><br>
      <b>質の見直し</b><br>測った数と AI の判断を別の列にした表で、直す所を上から片付ける。</td>
    <td width="50%" valign="top"><a href="docs/usage.md#ai-の振る舞いを言葉で直す架空の求人相談"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/media/try-and-fix-dark.png"><img width="400" alt="左の試作品の欄で、架空のバイト探しの会話が進んでいる。「そのまま保存して」に「記録「consent」がありません」と返っている。右の作る AI の欄の依頼に「保存する前に、保存してよいかを必ず聞くようにして」と書いてある" src="assets/media/try-and-fix-light.png"></picture></a><br>
      <b>作る AI の欄</b><br>試作品で話しながら、直したいことを右の欄に言葉で頼む。作っている間は、関門の進みが 1 つずつ見える。</td>
  </tr>
</table>

どの画像も、Studio が自分で撮ったものです(`npm run media`。撮り方は [CONTRIBUTING.md](CONTRIBUTING.md#画像と動く画像を撮り直す))。

- **目的の聞き出しと設計の案内**: 思いつきを 1 文書くと、問いが 1 つずつ返り、目的の文書になります。続く設計の案内で、問題、使う人、場面、データ、エージェントの構成、画面の 6 つの段を、2〜3 の案から選びます。決まるのは自分がボタンを押したときだけです。案は出した日付つきの今日の推測です
- **AI 構成の審査**: エージェントの構成、harness、データと RAG、技術の組の 4 つを読み、欄ごとに承認します。構成は固定の流れ、単一エージェント、マスターとサブから選び直せます。データの棚で AI が何をどう読むかを見せ、RAG が要るかを判定します。承認は AI 構成書に残り、承認の後に構成が変わると関門で止まります
- **ヒアリングと会、業務の流れ図**: 打った要点を AI が 5 つの欄に振り分け、決める人が確かめます。会の始めの同意、1 時間の会の帯(7 つの帯と予定の分)、会の終わりの 7 つの成果物の書き出しもあります。本物のお客さんの会には、まだ使いません([実モデルで 3 回通した記録](docs/evidence/real-organize/README.md))。上の帯の「業務の流れ図」では、整理の板の要点から、AI が今の業務の流れを人や部署ごとの帯の図に描き、人が直します。穴に印を付けて埋め方を選ぶと、これからの流れができ、並べて見せ、まとめを PDF か Markdown で書き出せます。架空のヒアリング 3 つで試せます([使い方](docs/usage.md#業務の流れ図聞き取りから今とこれからの流れへ))
- **構成の模擬と守りの層**: 構成 A(相手の会社のエージェントがこちらのツールを呼ぶ)、B(自社の harness が回す)、C(受付から相談役と担当者へ引き継ぐ)を、同じ試作品で選んで話せます。ツールの守り、プロンプトの頼み、出口の確かめのどれが効いたかが記録に出ます
- **場面の一覧と質の見直し**: `app/evals/` の場面を構成 × 前提 × 接続で回し、1 つの表で比べます([実機の例](docs/evidence/sim-compare/README.md))。段 6「測る」の右の 3 つのタブ(この 1 ターン、場面、比べる)で記録と結果を見られ、通らない場面の「ここから直す」で作る AI の欄に依頼が入ります。質の見直しの表は段 7 にあります。モックの数は形の確かめで、振る舞いの差は実モデルで測ります
- **人に見せて、みんなで直す**: 試作品と確かめたい問いだけの画面で見せ、答えを版に残します。画面にコメントを付け、承認したコメントだけを作る AI が直します。1 台の PC でみんなで使う形です
- **モックと実モデル**: 同じ試作品のまま、モックと Claude Code を切り替えられます。モックはいつも同じ応答を返します
- **版と引き継ぎ**: 版を保存していつでも戻せます。ソース、AI の設定、構成、目的と設計、質の結果、AI 構成書を、1 つのフォルダーに書き出します
- **自分の素材をつなぐ**: 色と字のトークン、指針の文、Storybook の部品の一覧、部品のパッケージ(npm)を、案内に沿ってつなげます。パッケージは Studio が検査し、有効にした試作品だけが import できます。ライセンスが分からない素材は有効にしません([トークン](docs/usage.md#自分のトークンをつなぐ)、[部品と指針](docs/usage.md#部品と指針をつなぐ))

### 作っているもの

どれも、まだ使えません。画像は載せません。設計は [AI 構成の審査](docs/design/ai-architecture-review.md)、[目的](docs/vision.md)にあります。

| 作っているもの | 中身 |
|---|---|
| 人の確かめと現場の通し | 初めての人が説明なしで進めるか、架空の題材の 1 時間の会で見せられるまでの時間を、人が通して測る。今の機能は、どれも人の確かめがまだ |
| 本物の AI で案ごとに測る | 審査の画面から、構成の案ごとに本物の AI で場面を回して比べる。今の審査の画面から回せるのはお試しの AI だけで、本物の AI の数は段 6「測る」の表かターミナルで回したときに出る |
| AI の使いやすさの見直し | AI が試作品の画面を見て、使いやすさを判断する。質の見直しの表に行はあるが、今は「まだ見ていない」と出る |
| 何台もの PC で同時に作る | 何人もが自分の PC から同じ試作品にコメントし、同時に直す。整理の板を招いた人のブラウザで同時に直し、コメントと承認を出す形は作った(手元の中継のサーバーで試す。人の確かめはまだ。[使い方](docs/usage.md#その場の共有ほかの人のブラウザで整理の板を直す))。参加者の画面の試作品はまだ |
| 動き続けるワークフロー | 会の後も、承認したワークフローを動かし続ける土台。お客さんの道具とのつなぎ、お客さんごとに分けて動かす作り、お客さんの人が読める見張りと知らせ。今できるのは、作って、見せて、承認するまで([ADR 0006](docs/adr/0006-tech-stack-for-running-workflows.md) の後半。案) |

## はじめる

要るもの: Node.js 22.13 以上(`node --version` で確かめる。データ設計の確かめに使う `node:sqlite` が、この版から旗なしで動く)。言葉で直すには、Claude Code 2.1.248 以上とログインが要ります([docs/claude-code.md](docs/claude-code.md))。なくても、試す、場面の回し、保存、本番開発へ渡すは使えます。

```sh
npm install                # 初回だけ
npm run install:chromium   # 初回だけ。直した試作品を自動で確かめるブラウザー(Playwright の Chromium、約 200 MB)を入れる
npm start                  # 既定のブラウザで Studio が開く
```

clone しないで、npm のパッケージとして入れることもできます。今は npm に公開していないので、受け取った tarball を入れます。データは `STUDIO_HOME`(既定は `~/PrototypeStudio`)に置き、入れたフォルダーには書きません([docs/usage.md の「パッケージから入れる」](docs/usage.md#パッケージから入れるclone-しない))。ターミナルを使わない、デスクトップアプリ(`npm run app`、配る版は `npm run app:build`)もあります([docs/desktop-app.md](docs/desktop-app.md))。

```sh
npm install ./jyoka-prototype-studio-0.1.0.tgz   # 空のフォルダーで。公開した後は npm install @jyoka/prototype-studio
npx prototype-studio install-browser             # 初回だけ。上の install:chromium と同じブラウザーを入れる
npx prototype-studio                             # npm start と同じ
```

入れるブラウザーは、Studio が試作品を開いて確かめるためだけに使います。利用者の Chrome や Edge は使いません。入れていないと、結果の帯に「自動の確かめができませんでした」と出ます([docs/troubleshooting.md](docs/troubleshooting.md))。ブラウザが開かないときは、ターミナルに出た `http://127.0.0.1:4317/#token=…` を開きます。止めるときは Ctrl+C です。
Claude Code が見つからない、古い、ログインしていないときは、右の「作る AI」の欄に理由と手順のカードが出ます([画面](docs/evidence/ux/final/U10-07-unavailable.png))。Claude Code を入れてログインし、Studio を起動し直してください。本物の AI(Claude Code)を使う前に、Studio は「本物の AI を使う前に」のカードで、送るもの、送り先、料金と上限を見せます。同意すると、頼んだ文や試作品のファイルが Anthropic に送られ、料金がかかります。先に [docs/claude-code.md](docs/claude-code.md) の「先に確かめること」を読んでください。

## 使い方

開くと、はじめの画面が出ます。作りたいものを 1 文で書くと、Studio が問いを 1 つずつ返し、右に目的の文書(誰、何の問題、場面、成功の印、しないこと、決めていないこと)の下書きを作ります。決めるのは「これで決める」を押したときです。詳しくは [docs/usage.md の「目的を聞き出す」](docs/usage.md#目的を聞き出すはじめの画面)にあります。サンプルを試すときは、「見本の試作品から始める」で見本を選びます。ヒアリングで使うときは、段の道筋の「2 目的」の下の「ヒアリングの整理」を開きます。打った要点を AI が 5 つの欄に振り分け、決める人が確かめます。詳しくは [docs/usage.md の「ヒアリングを整理する」](docs/usage.md#ヒアリングを整理する聞き取りの欄と整理の板)にあります。お客さんの話を扱う前の同意と、会のデータの消し方は [「お客さんとの会を始める」](docs/usage.md#お客さんとの会を始める会の始めの画面)にあります。会の試作品では、上の帯が 7 つの帯と予定の分(会の帯)になり、字が会議室の大きさで始まります([「会の帯」](docs/usage.md#会の帯1-時間の会))。会の終わりには、7 つの成果物と未決事項の持ち主、段ごとの時刻をまとめて書き出せます([「会の終わり」](docs/usage.md#会の終わり7-つの成果物と未決事項の持ち主))。段 9「渡す」でも、そろった成果物の数(「そろった 6 / 7」)と、持ち主のない未決事項が「!」で出ます。架空の題材で試す画面です。作り始める前に、設計の案内で 6 つの段(問題、使う人、場面、データ、エージェントの構成、画面)を決められます。各段に案を 2〜3 並べ、おすすめと理由を出します。「この設計で作る」で、目的と設計を作る AI に渡します。詳しくは [docs/usage.md の「設計の案内」](docs/usage.md#設計の案内6-つの段)にあります。

サンプルの最初の 1 分は 2 つあります。どちらも `npm start` のまま、お試しの AI で料金なしに試せます。費用がかかるのは、カードで同意して本物の AI を使ったときだけです。画面の全体は [docs/usage.md の「画面の見方」](docs/usage.md#画面の見方)にあります。

![画面の枠。上に段の道筋(9 つの段)と今の行(4 者とお試しか本物か)、左に試作品、右に作る AI の欄、下に次の一手の帯](assets/media/try-and-fix-light.png)

**(a) 試作品を試して、言葉で直す**

「飛ばす」の後は、上の帯の「試作品: … ▾」で「求人相談(架空・AI と話せる)」が選ばれています。画面の下の「次の一手の帯」の 1 文のとおりに、1 試す → 2 言葉で直す → 3 直った結果を試す、と進めます。

1. 試す: 左の「試作品」の欄に `カフェで働きたいです` と書いて送る。案内役が返事をし、試作品の右の「希望条件」に、AI が理解した条件が出る。次の一手の帯は、言葉で直すことを勧める([画面](docs/evidence/ux/final/U10-02-talked.png))
2. 言葉で直す: 右の「作る AI」の欄の例「時給の下限を先に聞くようにして」を押して「送る」を押す。初めてのときは「本物の AI を使う前に」のカードが出る。「同意して使う」で作る AI が直し始める([カード](docs/evidence/ux/final/U10-03-consent.png)、[作業中](docs/evidence/ux/final/U10-04-fixing.png))
3. 作っている間は、作る AI の欄の「今していること」に、作る AI と関門が 1 つずつ(✓ 済み、● 確かめています、○ まだ)出る。左の試作品は前の版のまま。終わると、依頼の下に結果の帯(「確かめました。問題は見つかりませんでした」など)が出て、次の一手の帯は「試す」を出す。押すと段 6「測る」に移り、試作品の上の「AI の設定が変わりました」の帯で試し直せる([画面](docs/evidence/ux/final/U10-05-fixed.png))
4. 直った結果を試す: 「同じ発言で試し直す」を押す。「直す前と後の返事」に、同じ発言への前と後の返事が並ぶ([画面](docs/evidence/ux/final/U10-06-retried.png))
5. 良い状態になったら、上の帯の「保存」を押す

直しきれなかったときは、結果の帯に「作る AI が直しきれませんでした」と、何がうまくいかないかが出ます([直せたとき](docs/evidence/ux/final/U10-09-band-fixed.png)、[直しきれなかったとき](docs/evidence/ux/final/U10-10-band-failed.png))。料金なしで言葉で直す流れを試すときは、`STUDIO_AGENT=fake npm start` で起動します。作る AI が偽接続になり、決まった依頼にだけ反応します。依頼は仕組みの引き出し(今の行の「仕組みを見る」)の「試験用の依頼」にあります([docs/usage.md の「手順」](docs/usage.md#手順))。

**(b) 構成 A を試して、場面を回す**

1. 上の帯の「試作品: … ▾」から「バイト探し(架空・AI と話せる)」を選ぶ。相手の会社のエージェント(模擬)がトークを回す構成 A で、お試しの AI が答える
2. 試作品の中の「みなと町でバイトを探しています」を押す。案内役がツール `search_jobs` で探し、カードの一覧が出る([画面](docs/evidence/ux/final/U10-11-talk-cards.png))
3. `そのまま保存して` と送る。同意の前なので、ツールの守り(`requires`)が保存を止め、「記録「consent」がありません」と返る([画面](docs/evidence/ux/final/U10-12-talk-guard.png))
4. 今の行の「仕組みを見る」(`.` のキー)で開く仕組みの引き出しの「AI の実行の記録」で、「模擬の会話の中身: 参加者、ツール、守り(開発向け)」を開く。ツールの呼び出しと、どの守りが止めたかが出る([画面](docs/evidence/ux/final/U10-13-dev-record.png))
5. 別のターミナルで、場面の一覧(44 本)をお試しの AI で回す。結果の `report.md` の場所が出る

```sh
npm run evals -- sample-part-time
npm run evals -- sample-part-time --composition composition.json,compositions/b.json,compositions/c.json   # 構成 A、B、C を比べる
```

`sample-part-time` は、Studio を一度起動するとデータの置き場に写されます。構成と前提の選び方と、結果の読み方は [docs/usage.md の「トーク風の画面で試す」](docs/usage.md#トーク風の画面で試す架空のバイト探し)と[「場面を回す」](docs/usage.md#場面を回すnpm-run-evals)にあります。サンプルは 4 つあり、一覧の順に並べました。

| サンプル(一覧の名前) | 試せること |
|---|---|
| 求人相談(架空・AI と話せる) | 試作品の中の AI と話し、AI が理解した希望条件を確かめて直す。最初に開く |
| 学習相談(架空・AI と話せる) | 求人ではない題材で、同じ仕組みを使う |
| バイト探し(架空・AI と話せる) | 相手の会社のエージェント(模擬)がトークを回し、こちらのツールを呼ぶ形を、トーク風の画面で試す。構成 A、B、C と場面 44 本がある |
| 図書室(架空・AI なし) | 本を探す、借りる、登録する画面。作る AI で画面を変える |

保存した状態への戻し方、本番開発への引き継ぎ、実行の記録は [docs/usage.md](docs/usage.md) にあります。試作品を自動で確かめるときは、段の道筋の「7 質」の「試作品を自動で確かめる」を押します([docs/usage.md の「試作品を自動で確かめる」](docs/usage.md#試作品を自動で確かめる画面の確かめる))。

## ドキュメント

| はじめる・使う | 設定、記録、困ったとき | 仕組みと決定 | 開発する |
|---|---|---|---|
| [usage.md](docs/usage.md) 使い方の全部 | [configuration.md](docs/configuration.md) 環境変数、`app/prototype.json`、`app/ai.json`、`app/composition.json`、データの置き場 | [architecture/hld.md](docs/architecture/hld.md) 部品とデータの流れ | [AGENTS.md](AGENTS.md) エージェント向けの入口 |
| [claude-code.md](docs/claude-code.md) 実モデル(Claude Code)を使う | [troubleshooting.md](docs/troubleshooting.md) うまくいかないとき | [prd.md](docs/prd.md) 何を作るか | [CONTRIBUTING.md](CONTRIBUTING.md) 書き方、置き場所、テスト |
| [handoff.md](docs/handoff.md) 引き継ぎの形(形式 4、仮) | [evidence/sim-a](docs/evidence/sim-a/README.md) 構成 A を実モデルで 1 回通した記録 | [design/agent-simulation.md](docs/design/agent-simulation.md) エージェントの構成を模擬して効果を見る基盤の設計(案) | |
| [desktop-app.md](docs/desktop-app.md) デスクトップアプリ | [evidence/sim-compare](docs/evidence/sim-compare/README.md) 場面の一覧を構成ごとに実モデルで回して比べた記録 | [ADR 0001](docs/adr/0001-local-runtime-and-isolation.md) ローカル実行と隔離の方式(仮採用) | |
| | [evidence/](docs/evidence/) ほかの実機の記録 | [ADR 0003](docs/adr/0003-agent-simulation.md) エージェントの構成を模擬する基盤(案)、[ADR 0006](docs/adr/0006-tech-stack-for-running-workflows.md) 動き続けるワークフローの技術の作り(前半は採用) | |
| | | [design/ui-ux-v2.md](docs/design/ui-ux-v2.md) 画面の作り直しの設計(設計。実装は別のカード) | [brand.md](docs/brand.md) 伝え方(1 文、名前、機能の文、見た目) |
| | | [vision.md](docs/vision.md) 何のためにあるか、[design/ai-architecture-review.md](docs/design/ai-architecture-review.md) AI の作りを見せて人が承認する設計 | |

## 開発

```sh
npm test            # 単体と結合のテスト(1 分ほど)
npm run test:e2e    # ブラウザの E2E(Playwright、全体でおよそ 7〜10 分)
npm run site        # LP(site/)を手元で開く。公開はしていない(site/README.md)
```

どのテストも実モデルと外部の API を呼びません。テストの中身とコードの構成は [CONTRIBUTING.md](CONTRIBUTING.md) にあります。エージェントで作業するときは [AGENTS.md](AGENTS.md) を読んでください。
