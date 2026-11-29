// デスクトップアプリから Studio のサーバーを起動して、止める。
// サーバーは bin/studio.js(npm start と同じもの)を、アプリの中の Node(ELECTRON_RUN_AS_NODE=1)で子として動かす。
// 子にしておくと、サーバーが起動する Node の子(偽の claude、MCP のサーバー)も process.execPath でそのまま動く。
// 起動の知らせと止める合図は IPC で受け渡す(bin/studio.js の process.send)。止め方は Ctrl+C と同じ。
// electron を読まない。結合テスト(test/integration/desktop-studio-process.test.js)で、ふつうの node で確かめる。
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STUDIO_BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'studio.js');
// 起動を待つ時間。見本のビルドがあるので、ゆとりを持たせる
export const START_TIMEOUT_MS = 90_000;
// 止める合図の後に待つ時間。サーバーは作る AI を SIGINT、SIGTERM の順に止めるので(合わせて 6 秒)、その後まで待つ
export const STOP_TIMEOUT_MS = 15_000;
// 誤りの知らせに出す、出力の終わりの長さ
const TAIL = 4000;

function waitForExit(child, ms) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

function forceKill(child) {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000, windowsHide: true });
    else child.kill('SIGKILL');
  } catch {
    // すでに終わっている
  }
}

export class StudioStartError extends Error {
  constructor(message, output) {
    super(message);
    this.output = output;
  }
}

// サーバーを起動し、準備ができたら { url, ports, home, child, output, stop, exited } を返す。
// env はそのまま子に渡す(PATH は呼ぶ側が electron/shell-path.js で整える)。ブラウザは開かせない
export function startStudioProcess({ execPath = process.execPath, env = process.env, script = STUDIO_BIN, cwd, timeoutMs = START_TIMEOUT_MS, onOutput = () => {} } = {}) {
  const child = spawn(execPath, [script], {
    cwd,
    env: { ...env, ELECTRON_RUN_AS_NODE: '1', STUDIO_NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
  });
  let output = '';
  const keep = (chunk) => {
    output = (output + chunk).slice(-TAIL);
    onOutput(String(chunk));
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));

  let stopping = null;
  async function stop() {
    if (!stopping) {
      stopping = (async () => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        if (child.connected) child.send({ type: 'stop' });
        else child.kill('SIGTERM');
        if (!(await waitForExit(child, STOP_TIMEOUT_MS))) {
          forceKill(child);
          await waitForExit(child, 5000);
        }
      })();
    }
    await stopping;
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(async () => {
      await stop();
      reject(new StudioStartError(`Studio のサーバーが ${Math.round(timeoutMs / 1000)} 秒たっても起動しません。`, output));
    }, timeoutMs);
    child.on('message', (message) => {
      if (message?.type !== 'ready') return;
      clearTimeout(timer);
      resolve({ url: message.url, ports: message.ports, home: message.home, child, output: () => output, stop, exited });
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(new StudioStartError(`Studio のサーバーを起動できません(${error.message})。`, output));
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      // 起動の後に終わったときは、上の resolve が先に済んでいるので、ここは何もしない
      reject(new StudioStartError(`Studio のサーバーが起動の途中で終わりました(${signal ?? `終わりの番号 ${code}`})。`, output));
    });
  });
}
