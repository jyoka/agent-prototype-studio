// LiveBuild のデスクトップアプリ(Electron の main プロセス)。docs/desktop-app.md
// 1. 今までの Studio のサーバー(bin/studio.js)を子として起動する。127.0.0.1 だけ、起動ごとのトークン、CSP は今までどおり(ADR 0001 の層 3)
// 2. その URL を窓で開く。窓は contextIsolation、sandbox、nodeIntegration なし。preload は使わない(画面は HTTP の API だけで動くので要らない)
// 3. 窓の中で開くのは Studio と試作品の origin だけ。ほかのリンクは既定のブラウザで開く(electron/navigation.js)
// 4. アプリを終えるときは、サーバーを Ctrl+C と同じ手順で止めてから終える
import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { allowedOrigins, navigationDecision, permissionAllowed } from './navigation.js';
import { guiPath, pathKey } from './shell-path.js';
import { startStudioProcess } from './studio-process.js';

const APP_NAME = 'LiveBuild';

let studio = null;
let origins = null;
let mainWindow = null;
let quitting = false;

function log(line) {
  process.stdout.write(line);
}

// サーバーに渡す環境変数。PATH にログインシェルの PATH を足す(Finder などから起動しても claude が見つかるように)。
// 偽接続(STUDIO_AGENT=fake)のときは claude を探さないので、シェルを呼ばない
async function serverEnv() {
  const env = { ...process.env };
  if (env.STUDIO_AGENT !== 'fake') env[pathKey(env)] = await guiPath({ env });
  return env;
}

function openOutside(url) {
  shell.openExternal(url).catch(() => {});
}

// 窓とその中の枠(iframe)の移動を、Studio と試作品の origin に限る
function guardContents(contents) {
  contents.on('will-frame-navigate', (event) => {
    const decision = origins ? navigationDecision(event.url, origins, { frame: !event.isMainFrame }) : 'block';
    if (decision === 'allow') return;
    event.preventDefault();
    if (decision === 'external') openOutside(event.url);
  });
  // サーバーの転送(redirect)で外へ出ることも止める。外のページは開かない
  contents.on('will-redirect', (event) => {
    if (origins && navigationDecision(event.url, origins, { frame: !event.isMainFrame }) === 'allow') return;
    event.preventDefault();
  });
  // 新しい窓は作らない。外の場所は既定のブラウザで開く
  contents.setWindowOpenHandler(({ url }) => {
    const decision = origins ? navigationDecision(url, origins) : 'block';
    if (decision !== 'block') openOutside(url);
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

function guardSession() {
  const requestUrl = (webContents, details) => details?.requestingUrl ?? details?.requestingOrigin ?? webContents?.getURL() ?? '';
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(Boolean(origins) && permissionAllowed(permission, requestUrl(webContents, details), origins));
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    return Boolean(origins) && permissionAllowed(permission, details?.requestingUrl ?? requestingOrigin, origins);
  });
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL(url);
}

function showStartError(error) {
  const detail = (error.output ?? '').trim().split('\n').slice(-12).join('\n');
  dialog.showErrorBox(`${APP_NAME} を起動できません`, [error.message, detail].filter(Boolean).join('\n\n'));
}

async function start() {
  guardSession();
  try {
    studio = await startStudioProcess({ env: await serverEnv(), onOutput: log });
  } catch (error) {
    showStartError(error);
    quitting = true;
    app.exit(1);
    return;
  }
  origins = allowedOrigins(studio.ports);
  // サーバーがアプリより先に終わったら(落ちたとき)、知らせてアプリも終える
  studio.exited.then(({ code, signal }) => {
    if (quitting) return;
    quitting = true;
    dialog.showErrorBox(`${APP_NAME} のサーバーが止まりました`, `終わりの番号: ${signal ?? code}\n\n${studio.output().trim().split('\n').slice(-12).join('\n')}`);
    app.exit(1);
  });
  createWindow(studio.url);
}

// 2 つ目を起動したときは、新しくサーバーを起動しない(同じ番号を取り合う)。動いている窓を前に出す
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName(APP_NAME);
  // すべての画面のプロセスを sandbox で動かす(窓の webPreferences の sandbox と同じ。後から作られる画面にも効かせる)
  app.enableSandbox();
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.on('web-contents-created', (_event, contents) => guardContents(contents));
  // 窓を閉じたら、macOS でもアプリを終える(サーバーを残さない)
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    if (quitting || !studio) return;
    event.preventDefault();
    quitting = true;
    studio.stop().finally(() => app.exit(0));
  });
  // ターミナルから npm run app で動かして Ctrl+C を押したとき
  for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => app.quit());
  app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox(`${APP_NAME} を起動できません`, error.message);
    app.exit(1);
  });
}
