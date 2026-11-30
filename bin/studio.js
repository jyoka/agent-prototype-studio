#!/usr/bin/env node
// Prototype Studio の起動。失敗したときは、利用者が次に何をすればよいかを出す。
import { spawn } from 'node:child_process';

// 要る Node.js の版。node:sqlite を旗なしで使える版(22 の系統は 22.13、23 の系統は 23.4 から)。データ設計の制約の確かめで使う
const MIN_NODE = { major: 22, minor: 13 };
const MIN_NODE_23_MINOR = 4;
// npm のパッケージとして入れたもの(node_modules の中)か、clone したフォルダーか。案内の命令を変える
const INSTALLED = new URL('.', import.meta.url).pathname.split('/').includes('node_modules');
const START_COMMAND = INSTALLED ? 'npx prototype-studio' : 'npm start';

function fail(lines) {
  console.error('');
  for (const line of lines) console.error(line);
  console.error('');
  process.exit(1);
}

const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
const nodeFits = nodeMajor === MIN_NODE.major ? nodeMinor >= MIN_NODE.minor : nodeMajor === 23 ? nodeMinor >= MIN_NODE_23_MINOR : nodeMajor > MIN_NODE.major;
if (!nodeFits) {
  fail([
    `Prototype Studio を起動できません: Node.js ${MIN_NODE.major}.${MIN_NODE.minor} 以上(23 の系統なら 23.${MIN_NODE_23_MINOR} 以上)が要ります(今は ${process.versions.node})。`,
    `https://nodejs.org/ から LTS 版を入れてから、もう一度 ${START_COMMAND} を実行してください。`,
  ]);
}

// 引数。何も付けなければ Studio を起動する
const HELP = `Prototype Studio: AI の製品の試作品を作って、試して、作りを承認する

使い方:
  prototype-studio                   Studio を起動する(既定のブラウザで開く)
  prototype-studio install-browser   自動の確かめに使うブラウザー(Playwright の Chromium、約 200 MB)を入れる
  prototype-studio --help            この説明を出す
  prototype-studio --version         版を出す

設定は環境変数で渡す(例: STUDIO_HOME、STUDIO_PORT、STUDIO_AGENT、STUDIO_NO_OPEN=1)。
データは STUDIO_HOME(既定は ~/PrototypeStudio)に置く。Studio を入れたフォルダーには書かない。
詳しくは README の「はじめる」と docs/configuration.md を見てください。`;

const [command, ...rest] = process.argv.slice(2);
if (command === '--help' || command === '-h' || command === 'help') {
  console.log(HELP);
  process.exit(0);
}
if (command === '--version' || command === '-v') {
  const { readFileSync } = await import('node:fs');
  console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  process.exit(0);
}
if (command !== undefined && command !== 'install-browser') {
  fail([`Prototype Studio: 知らない指定です: ${command}`, '', HELP]);
}
if (command === 'install-browser' && rest.length > 0) {
  fail([`Prototype Studio: install-browser には指定を付けません(今の指定: ${rest.join(' ')})`]);
}

try {
  await import('esbuild');
  await import('playwright-core');
  // 既定の素材はサーバーでは動かさない。入っているかだけを見る
  for (const name of ['@radix-ui/themes', '@radix-ui/colors', 'lucide-react']) import.meta.resolve(name);
} catch {
  fail([
    'Prototype Studio を起動できません: 必要な部品が入っていません。',
    INSTALLED
      ? 'Studio を入れたフォルダーで npm install を実行し直してから、もう一度 npx prototype-studio を実行してください。'
      : 'このフォルダーで npm install を実行してから、もう一度 npm start を実行してください。',
  ]);
}

// 自動の確かめに使うブラウザーを入れる。playwright-core の CLI を、この Studio が使う版のまま呼ぶ。
// 入れる先は Playwright の置き場(既定は ~/.cache/ms-playwright)で、Studio を入れたフォルダーではない
if (command === 'install-browser') {
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('cli.js', import.meta.resolve('playwright-core/package.json')));
  console.log('自動の確かめに使うブラウザー(Playwright の Chromium、約 200 MB)を入れています…');
  const child = spawn(process.execPath, [cli, 'install', '--only-shell', 'chromium'], { stdio: 'inherit' });
  child.on('error', (error) => fail([`ブラウザーを入れられませんでした: ${error.message}`]));
  child.on('exit', (code, signal) => {
    if (code === 0) {
      console.log('ブラウザーを入れました。prototype-studio で Studio を起動してください。');
      process.exit(0);
    }
    fail([
      `ブラウザーを入れられませんでした(${signal ?? `終わりの番号 ${code}`})。`,
      'ネットにつながっているかを確かめて、もう一度実行してください。続くときは docs/troubleshooting.md を見てください。',
    ]);
  });
} else {
  await startCommand();
}

async function startCommand() {
  const { ConfigError, loadConfig } = await import('../src/server/config.js');
  const { HomeNotWritableError, PortInUseError, startStudio } = await import('../src/server/index.js');

  function envExample(name, value) {
    return process.platform === 'win32'
      ? `PowerShell なら $env:${name}=${value}; ${START_COMMAND}`
      : `${name}=${value} ${START_COMMAND}`;
  }

  function openBrowser(url) {
    const [command, args, options] =
      process.platform === 'darwin'
        ? ['open', [url], {}]
        : process.platform === 'win32'
          ? ['cmd', ['/c', 'start', '""', `"${url}"`], { windowsVerbatimArguments: true }]
          : ['xdg-open', [url], {}];
    const child = spawn(command, args, { stdio: 'ignore', detached: true, ...options });
    child.on('error', () => console.log('ブラウザを自動で開けませんでした。上の URL をブラウザに貼り付けてください。'));
    child.unref();
  }

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) fail([`Prototype Studio を起動できません: ${error.message}`]);
    throw error;
  }

  console.log('Prototype Studio を起動しています…');
  let studio;
  try {
    studio = await startStudio(config, { log: (line) => console.log(line) });
  } catch (error) {
    if (error instanceof PortInUseError) {
      fail([
        `Prototype Studio を起動できません: ${error.message}。`,
        '別のターミナルで Studio が動いていないか確かめてください。動いていれば、そちらを使うか Ctrl+C で止めてください。',
        `他のアプリが使っているときは、${error.envName} で別の番号を指定してください(例: ${envExample(error.envName, 4327)})。`,
      ]);
    }
    if (error instanceof HomeNotWritableError) {
      fail([
        `Prototype Studio を起動できません: ${error.message}。`,
        `STUDIO_HOME で書き込める場所を指定してください(例: ${envExample('STUDIO_HOME', '<書き込めるフォルダー>')})。`,
      ]);
    }
    if (error.code === 'EACCES') {
      fail([
        `Prototype Studio を起動できません: ポートを使う許可がありません(${error.message})。`,
        `STUDIO_PORT と STUDIO_PREVIEW_PORT で別の番号を指定してください(例: ${envExample('STUDIO_PORT', 4327)})。`,
      ]);
    }
    throw error;
  }

  console.log('');
  console.log('Prototype Studio を起動しました。');
  console.log('ブラウザで次の URL を開いてください(自動で開かないとき):');
  console.log(`  ${studio.url}`);
  console.log(`データの置き場: ${config.home}`);
  const { connection } = studio;
  if (connection.kind === 'fake') {
    console.log('作る AI: 偽接続(STUDIO_AGENT=fake。決まった応答だけ。Claude Code とモデルは呼びません)');
  } else if (connection.problem) {
    console.log(`作る AI: Claude Code を使えません。${connection.problem}`);
    if (connection.mode === 'auto') console.log('  試す、保存、本番開発への引き継ぎは使えます。');
  } else {
    console.log(`作る AI: Claude Code ${connection.version}(${connection.command})`);
    console.log(`  ${connection.billing.text}`);
  }
  if (config.allowClaudeCode) {
    console.log('本物の AI(Claude Code)は、画面で送るものと料金を確かめて同意してから使います。同意は Studio を止めるまで有効です。');
  } else {
    console.log('試作品の中の AI は、お試しの AI(モック)だけで動きます(STUDIO_ALLOW_CLAUDE_CODE=0)。');
  }
  const { INSTALL_COMMAND, chromiumInstalled } = await import('../src/observer/browser.js');
  if (chromiumInstalled() === false) {
    console.log(`自動の確かめに使うブラウザーが入っていません。直した試作品を自動で確かめるには、${INSTALL_COMMAND} を実行してください(約 200 MB)。`);
    console.log('  入れなくても、試す、保存、本番開発への引き継ぎは使えます。確かめの結果は「自動の確かめができませんでした」と出ます。');
  }
  if (config.relayUrl) {
    console.log(`その場の共有: 中継のサーバー ${config.relayUrl} へ、この PC から外へつなぎます(会の鍵で包んだ文書だけを置きます)。`);
  }
  console.log('止めるときは、このターミナルで Ctrl+C を押してください。');
  console.log('');
  if (config.openBrowser) openBrowser(studio.url);

  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    await studio.close();
    console.log('Prototype Studio を止めました。');
    process.exit(0);
  }
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  // デスクトップアプリ(electron/main.js)が子として起動したとき。IPC で URL を返し、止める合図とアプリの終わりを受ける。
  // 止め方は Ctrl+C と同じ stop()。Windows にはシグナルがないので、IPC で受ける
  if (process.send && !process.connected) {
    // 起動の途中でアプリが終わっていた
    stop();
  } else if (process.send) {
    process.on('message', (message) => {
      if (message?.type === 'stop') stop();
    });
    // アプリが落ちて IPC が切れたときも、サーバーを残さない
    process.on('disconnect', stop);
    process.send({ type: 'ready', url: studio.url, ports: { studio: studio.ports.studio, preview: studio.ports.preview }, home: config.home });
  }
  // ターミナルを閉じたとき
  process.on('SIGHUP', stop);
  // 例外などで、止める手順を待たずに終わるとき。作る AI は別のプロセスグループなので、残さず止める
  process.on('exit', () => studio.requests.killAllSync());
}
