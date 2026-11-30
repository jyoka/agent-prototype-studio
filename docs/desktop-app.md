# デスクトップアプリ(LiveBuild)

LiveBuild は、Electron のデスクトップアプリとしても動きます。
入れたアプリを開くだけで、ターミナルと `npm start` は要りません。
中で動くサーバーは `npm start` と同じです。データの置き場、設定、守りも同じです。

- 動かす(手元のソースから): `npm run app`
- 配る版を作る: `npm run app:build`(署名のない版)
- ブラウザで使う `npm start` は、今までどおり使えます

## 動かす

```sh
npm install      # 初回だけ。Electron(約 270 MB)も入る
npm run app      # 窓が開き、Studio の画面が出る
```

窓を閉じるか、アプリを終えると、サーバーも止まります。止め方はターミナルの Ctrl+C と同じです。
`npm run app` を動かしたターミナルで Ctrl+C を押しても、同じく止まります。

環境変数は `npm start` と同じものが効きます(`STUDIO_HOME`、`STUDIO_PORT`、`STUDIO_AGENT` など。[configuration.md](configuration.md))。
例外は `STUDIO_NO_OPEN` で、アプリはいつもブラウザを開きません。画面はアプリの窓に出ます。
データの置き場の既定は、`npm start` と同じ `~/PrototypeStudio` です。

すでにアプリが動いているときに、もう 1 つ開くと、前の窓が前に出ます。サーバーは 2 つ起動しません。

## 配る版を作る

```sh
npm run app:build             # 今の OS の版
npm run app:build -- --linux  # Linux(AppImage)
npm run app:build -- --mac    # macOS(dmg)
npm run app:build -- --win    # Windows(NSIS のインストーラー)
```

できたものは `dist/app/` に置きます。設定は [electron-builder.yml](../electron-builder.yml) にあります。

- 版は、その OS の上で作ってください。サーバーが使う esbuild は、OS ごとに違う実行ファイルを持つためです
- 2026-11-29 に、Linux の AppImage をこの手順で作り、起動して確かめました。macOS と Windows の版は、設定だけで、まだ作っていません
- 配る版には、画面を前もって束ねたもの(`dist/ui/`)、サーバー、見本、素材、動かすのに要る依存だけを入れます。開発の依存とテストは入れません

### 署名のない版を開く

今の版は署名していません。初めて開くとき、OS が止めることがあります。

| OS | 開き方 |
|---|---|
| macOS | Finder で LiveBuild を右クリックし、「開く」を選ぶ。出た確かめで、もう一度「開く」を押す |
| Windows | 「Windows によって PC が保護されました」が出たら、「詳細情報」を押し、「実行」を押す |
| Linux | `chmod +x LiveBuild-*.AppImage` の後に開く。FUSE 2(`libfuse2`)がない PC では、`APPIMAGE_EXTRACT_AND_RUN=1` を付けて開く |

## しくみ

```mermaid
flowchart LR
    main["アプリの main プロセス<br/>electron/main.js"]
    server["Studio のサーバー<br/>bin/studio.js(npm start と同じ)<br/>127.0.0.1、起動ごとのトークン、CSP"]
    win["アプリの窓<br/>Studio の画面と試作品の iframe"]
    browser(["既定のブラウザ"])

    main -- "子として起動する(アプリの中の Node)<br/>IPC で URL を受け取り、止める合図を送る" --> server
    main -- "URL を開く" --> win
    win -- "API と試作品" --> server
    win -- "外のリンク" --> browser
```

- アプリは、サーバーを子のプロセスとして起動します(`electron/studio-process.js`)。Electron の中の Node で動かすので、Node.js を別に入れなくても動きます
- Electron 45.5.0 の中の Node は 24.22.3 です(Electron の公開の版の一覧による)。Studio が要る 22.13 以上を満たすので、データ設計の制約の確かめ(`node:sqlite`。[data-platform.md の D4](design/data-platform.md#d4-で決めたことtask-462026-12-01))も、版の上では動きます。Electron の作りに `node:sqlite` が入っているかは、手元で確かめていません。入っていなければ、確かめの結果は「使えない」(`unavailable`)になり、ほかは動きます
- 子にするのは、サーバーが起動する Node の子(偽接続、観察の道具の MCP サーバー)も、同じ実行ファイルでそのまま動くからです
- 起動の知らせ(URL と番号)と止める合図は、IPC で受け渡します。合図を受けたサーバーは、Ctrl+C と同じ手順で止まります。アプリが落ちて IPC が切れたときも止まります
- サーバーが起動できないとき、途中で止まったときは、理由を窓の知らせで出してアプリを終えます

## 守り

ADR 0001 の層 3(loopback だけ、起動ごとのトークン、`sandbox` の iframe と CSP)は変えていません。アプリは、その上に窓の側の守りを足します。

- 窓は `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false` で開きます。`app.enableSandbox()` で、すべての画面のプロセスを sandbox にします
- preload は使いません。画面は今までどおり HTTP の API だけで動くので、窓に足す API は要りません
- 窓の中で開くのは、Studio の origin(`http://127.0.0.1:<番号>`)と試作品の origin(`http://localhost:<番号>`。`studioCsp` の `frame-src` と同じ)だけです
- ほかの `http`、`https`、`mailto` のリンクと、新しい窓を開く操作は、既定のブラウザに渡します。`file:` などほかの形の場所は、どこでも開きません。`webview` も付けさせません
- 画面が求める許可は、Studio の画面のクリップボードへの書き込み(場所と招きのコピー)だけを許します。試作品の許可と、ほかの許可(カメラ、マイク、通知、位置など)は断ります

判定は `electron/navigation.js` にあり、`test/unit/desktop-navigation.test.js` で確かめます。

## Claude Code を見つける

Finder、スタートメニュー、ランチャーから開いたアプリは、ターミナルの PATH を持たないことが多いです。
そのままだと、ターミナルでは動く `claude` が、アプリからは見つかりません。

そこで、アプリはサーバーに渡す PATH を、次の順に組み立てます(`electron/shell-path.js`)。

1. 利用者のログインシェル(`$SHELL`。bash、zsh、fish など)が持つ PATH。5 秒で返らなければ使わない。Windows では聞かない
2. アプリが受け取った PATH
3. Claude Code がよく入る場所(`~/.local/bin`、`~/.claude/local`、macOS は `/opt/homebrew/bin`、`/usr/local/bin`。Windows は `%USERPROFILE%\.local\bin`)

`claude` を探して確かめるのは、今までどおりのサーバーの判定です(`src/server/agent-connection.js`)。
見つからない、古い、ログインしていないときは、`npm start` と同じく、作る AI の欄に理由と手順のカードが出ます。
`STUDIO_CLAUDE_BIN` で場所を書けば、その場所を使います。`STUDIO_AGENT=fake` のときは、シェルに PATH を聞きません。

## 次の手順(まだしないこと)

- **署名**: macOS は Apple の Developer ID で署名し、Windows はコード署名の証明書で署名する。署名がないと、上の「署名のない版を開く」の手間が残る
- **公証(notarization)**: macOS で、署名した版を Apple に公証してもらう。Gatekeeper の確かめなしで開けるようにする
- **自動の更新**: 署名の後に、electron-updater などで新しい版を配る。配る場所(GitHub Releases など)も決める
- **Electron の fuse**: 今は `RunAsNode` の fuse を使って、サーバーをアプリの中の Node で動かす。署名のときに、ほかの fuse(`EnableNodeCliInspectArguments` など)を閉じるかを決める
- **アイコンと名前**: 今は Electron の既定のアイコン。名前の変更(Prototype Studio から LiveBuild へ)は別のカードで画面と README を合わせる
- **asar**: サーバーは自分のフォルダーのスクリプトと esbuild を子として動かすので、今は asar にしない。asar にするなら、子が動かすものを `asarUnpack` に出す

## 確かめ方

```sh
node --test test/unit/desktop-navigation.test.js test/unit/desktop-shell-path.test.js
node --test test/integration/desktop-studio-process.test.js
npx playwright test test/e2e/desktop-app.spec.js
```

`test/e2e/desktop-app.spec.js` は、`npm run app` と同じ入口を Playwright の `_electron` で起動します。
上の帯が出ること、業務の流れ図を開けること、外のリンクを既定のブラウザに渡すこと、終えるとサーバーが残らないことを見ます。
画面のない Linux(`DISPLAY` も `WAYLAND_DISPLAY` もない)では飛ばします。そのときは `xvfb-run` で動かしてください。
作る AI は偽接続か偽の `claude` で、実モデルは呼びません。
