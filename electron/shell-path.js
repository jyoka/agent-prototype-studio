// デスクトップアプリの PATH。Finder、スタートメニュー、ランチャーから起動したアプリは、ターミナルの PATH を持たないことが多い。
// そのままだと、Claude Code(claude)がターミナルでは見つかるのに、アプリからは見つからない。
// そこで、利用者のログインシェルが持つ PATH と、Claude Code がよく入る場所を足す。
// claude を探すのは、今までどおり src/server/agent-connection.js の findOnPath と resolveConnection(この PATH を渡すだけ)。
// electron を読まない。単体テスト(test/unit/desktop-shell-path.test.js)で確かめる。
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

// ログインシェルを待つ時間。.zshrc などが重くても、アプリの起動を長く止めない
export const SHELL_TIMEOUT_MS = 5_000;
const MARK = '__LIVEBUILD_PATH__';

// 環境変数の PATH の名前。Windows では Path のこともある
export function pathKey(env, platform = process.platform) {
  if (platform !== 'win32') return 'PATH';
  return Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'Path';
}

// Claude Code がよく入る場所。ネイティブ版の入れ方(~/.local/bin)、前の入れ方(~/.claude/local)、Homebrew
export function commonDirs(platform = process.platform, home = os.homedir()) {
  if (platform === 'win32') return [path.win32.join(home, '.local', 'bin')];
  const dirs = [path.posix.join(home, '.local', 'bin'), path.posix.join(home, '.claude', 'local')];
  if (platform === 'darwin') dirs.push('/opt/homebrew/bin');
  dirs.push('/usr/local/bin');
  return dirs;
}

// いくつかの PATH を、先のものを優先して 1 つにまとめる。同じ場所は 1 度だけ
export function mergePaths(lists, platform = process.platform) {
  const delimiter = platform === 'win32' ? ';' : ':';
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    const dirs = Array.isArray(list) ? list : String(list ?? '').split(delimiter);
    for (const dir of dirs) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      const key = platform === 'win32' ? trimmed.toLowerCase() : trimmed;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out.join(delimiter);
}

// env の出力(印で挟んだもの)から PATH の値だけを取り出す。ほかの変数は読まずに捨てる
export function parseShellOutput(text) {
  const start = text.indexOf(MARK);
  const end = text.indexOf(MARK, start + MARK.length);
  if (start === -1 || end === -1) return null;
  for (const line of text.slice(start + MARK.length, end).split('\n')) {
    if (line.startsWith('PATH=')) return line.slice('PATH='.length).trim() || null;
  }
  return null;
}

// 利用者のログインシェル(bash、zsh、fish など)に PATH を聞く。Windows では聞かない(スタートメニューから起動しても、OS の PATH を持つ)。
// シェルの設定が何かを出しても、印の間だけを読む。返らないとき、失敗したときは null
export function readLoginShellPath({ shell, env = process.env, platform = process.platform, timeoutMs = SHELL_TIMEOUT_MS, spawnFn = spawn } = {}) {
  if (platform === 'win32' || !shell) return Promise.resolve(null);
  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    let child;
    try {
      // env はシェルの組み込みでなく外の命令なので、fish でも PATH を : でつないで出す。PATH が乏しくても動くように、場所を書く
      child = spawnFn(shell, ['-ilc', `printf '%s\\n' '${MARK}'; /usr/bin/env; printf '%s\\n' '${MARK}'`], {
        stdio: ['ignore', 'pipe', 'ignore'],
        // oh-my-zsh などの更新の問い合わせを出させない
        env: { ...env, DISABLE_AUTO_UPDATE: 'true' },
        detached: false,
      });
    } catch {
      finish(null);
      return;
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(null);
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      if (output.length < 256 * 1024) output += chunk;
    });
    child.on('error', () => finish(null));
    child.on('close', () => finish(parseShellOutput(output)));
  });
}

function userShell() {
  try {
    return os.userInfo().shell || null;
  } catch {
    return null;
  }
}

// アプリが Studio のサーバーに渡す PATH。ログインシェルの PATH、今の PATH、よく入る場所の順に優先する
export async function guiPath({ env = process.env, platform = process.platform, home = os.homedir(), readShell = readLoginShellPath } = {}) {
  const current = env[pathKey(env, platform)] ?? '';
  const shell = env.SHELL || (platform === 'win32' ? null : userShell());
  const fromShell = await readShell({ shell, env, platform });
  return mergePaths([fromShell, current, commonDirs(platform, home)], platform);
}
