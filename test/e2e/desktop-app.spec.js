import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from '@playwright/test';
import { chooseSample, expect, ROOT, SAMPLES, test } from './studio.js';

// デスクトップアプリ(electron/main.js、docs/desktop-app.md)。npm run app と同じ入口を Playwright の _electron で起動する。
// 作る AI は偽接続(STUDIO_AGENT=fake)。実モデルは呼ばない。アプリの設定の置き場(userData)は一時フォルダーにする

const AGENT_ENV = ['STUDIO_CLAUDE_BIN', 'STUDIO_MAX_BUDGET_USD', 'STUDIO_ALLOW_CLAUDE_CODE', 'STUDIO_RELAY_URL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_OAUTH_TOKEN'];
const noDisplay = process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;

function portOpen(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// アプリ(main プロセス)の子のうち、Studio のサーバー(bin/studio.js)の pid
function serverPids(appPid) {
  if (process.platform === 'win32') return [];
  const out = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,args='], { encoding: 'utf8' });
  return out
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter((match) => match && Number(match[2]) === appPid && match[3].includes(path.join('bin', 'studio.js')))
    .map((match) => Number(match[1]));
}

async function launchApp(home, userData, extraEnv = { STUDIO_AGENT: 'fake' }) {
  const env = { ...process.env, STUDIO_HOME: home, STUDIO_PORT: '0', STUDIO_PREVIEW_PORT: '0', STUDIO_START_SCREEN: '0' };
  for (const name of [...AGENT_ENV, 'STUDIO_AGENT', 'ELECTRON_RUN_AS_NODE']) delete env[name];
  Object.assign(env, extraEnv);
  return electron.launch({ cwd: ROOT, args: [path.join(ROOT, 'electron', 'main.js'), `--user-data-dir=${userData}`], env, timeout: 60_000 });
}

test.skip(noDisplay, '画面(DISPLAY か WAYLAND_DISPLAY)がない Linux では、アプリの窓を開けない。xvfb-run で動かす');

test('アプリを起動すると上の帯が出て、業務の流れ図を開け、終えるとサーバーが残らない', async ({ home }) => {
  test.setTimeout(120_000);
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'livebuild-userdata-'));
  const app = await launchApp(home, userData);
  let closed = false;
  let output = '';
  app.process().stdout.on('data', (chunk) => (output += chunk));
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('banner')).toBeVisible({ timeout: 60_000 });
    const url = new URL(page.url());
    expect(url.hostname).toBe('127.0.0.1');
    // 起動ごとのトークンで開いた(画面はトークンを読んだら URL から消す)
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    // 窓の守り(ADR 0001 の層 3 に足すもの)
    const prefs = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences());
    expect(prefs).toMatchObject({ contextIsolation: true, sandbox: true, nodeIntegration: false });
    expect(await page.evaluate(() => typeof window.require)).toBe('undefined');

    await chooseSample(page, SAMPLES.library);
    await page.getByRole('button', { name: '業務の流れ図', exact: true }).click();
    const view = page.getByRole('dialog', { name: '業務の流れ図' });
    await expect(view).toBeVisible();
    await expect(view.getByText('まだ流れ図がありません。')).toBeVisible();
    await page.keyboard.press('Escape');

    // 窓の中で外の場所へ移ろうとしても、Studio の画面のまま。外の http と https は既定のブラウザに渡す。
    // テストでは本物のブラウザを開かないよう、渡す先(shell.openExternal)を記録に差し替える
    await app.evaluate(({ shell }) => {
      globalThis.openedOutside = [];
      shell.openExternal = async (target) => {
        globalThis.openedOutside.push(target);
      };
    });
    await page.evaluate(() => {
      window.open('https://example.com/opened', '_blank');
      const link = document.createElement('a');
      link.href = 'https://example.com/clicked';
      document.body.append(link);
      link.click();
      link.remove();
    });
    await expect.poll(() => app.evaluate(() => globalThis.openedOutside)).toEqual(['https://example.com/opened', 'https://example.com/clicked']);
    await page.evaluate(() => {
      window.location.href = 'file:///';
    });
    await page.waitForTimeout(300);
    expect(new URL(page.url()).origin).toBe(url.origin);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    expect(await app.evaluate(() => globalThis.openedOutside)).toHaveLength(2);

    const appPid = await app.evaluate(() => process.pid);
    const pids = serverPids(appPid);
    if (process.platform !== 'win32') expect(pids).toHaveLength(1);
    const studioPort = Number(url.port);
    expect(await portOpen(studioPort, '127.0.0.1')).toBe(true);

    await app.close();
    closed = true;
    await expect.poll(() => portOpen(studioPort, '127.0.0.1'), { timeout: 20_000 }).toBe(false);
    for (const pid of pids) await expect.poll(() => alive(pid), { timeout: 20_000 }).toBe(false);
    // 終えるときは、Ctrl+C と同じ手順(bin/studio.js の stop)でサーバーを止めた
    expect(output).toMatch(/を止めました/);
  } finally {
    if (!closed) await app.close().catch(() => {});
    await fs.rm(userData, { recursive: true, force: true });
  }
});

// ランチャーから起動したアプリの PATH(electron/shell-path.js)。PATH は乏しく、claude はログインシェルの設定が足す場所にだけある。
// 本物の Claude Code には届かない: HOME と SHELL を一時フォルダーの偽物にし、PATH には /usr/bin と /bin しか置かない。
// 偽のシェルが先頭に足す場所の claude は、偽の claude(test/fixtures/fake-claude.js。--version と auth status に答える)を起動する
const posixOnly = process.platform === 'win32' ? 'sh のスクリプトを偽のシェルと偽の claude にするため' : false;

async function launcherEnv(dir, { withClaude }) {
  const fakeHome = path.join(dir, 'home');
  const tools = path.join(dir, 'tools', 'bin');
  await fs.mkdir(fakeHome, { recursive: true });
  await fs.mkdir(tools, { recursive: true });
  if (withClaude) {
    await fs.writeFile(path.join(tools, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(ROOT, 'test', 'fixtures', 'fake-claude.js')}" "$@"\n`);
    await fs.chmod(path.join(tools, 'claude'), 0o755);
  }
  const shell = path.join(dir, 'login-shell');
  await fs.writeFile(shell, `#!/bin/sh\nPATH="${tools}:$PATH"; export PATH\nshift\neval "$1"\n`);
  await fs.chmod(shell, 0o755);
  return { env: { STUDIO_AGENT: 'auto', HOME: fakeHome, USERPROFILE: fakeHome, SHELL: shell, PATH: '/usr/bin:/bin' }, claude: path.join(tools, 'claude') };
}

for (const withClaude of [true, false]) {
  test(withClaude ? 'ランチャーから起動しても、ログインシェルの PATH にある claude を見つける' : 'claude がどこにもなければ、今までどおり「使えない」と出して、画面は開く', async ({ home }) => {
    test.skip(Boolean(posixOnly), posixOnly);
    test.setTimeout(120_000);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'livebuild-launcher-'));
    const { env, claude } = await launcherEnv(dir, { withClaude });
    const app = await launchApp(home, path.join(dir, 'userdata'), env);
    let output = '';
    app.process().stdout.on('data', (chunk) => (output += chunk));
    try {
      const page = await app.firstWindow();
      await expect(page.getByRole('banner')).toBeVisible({ timeout: 60_000 });
      if (withClaude) expect(output).toMatch(/作る AI: Claude Code \d+\.\d+\.\d+\(/);
      if (withClaude) expect(output).toContain(`(${claude})`);
      else expect(output).toContain('claude が見つかりません');
    } finally {
      await app.close().catch(() => {});
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}
