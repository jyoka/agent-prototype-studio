import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findOnPath } from '../../src/server/agent-connection.js';
import { commonDirs, guiPath, mergePaths, parseShellOutput, pathKey, readLoginShellPath } from '../../electron/shell-path.js';

// デスクトップアプリの PATH(electron/shell-path.js)。ランチャーから起動したアプリは、ターミナルの PATH を持たないことが多い。
// 利用者のシェルの設定は読まない。偽のシェル(一時フォルダーの sh スクリプト)だけを使う
const posixOnly = { skip: process.platform === 'win32' ? 'sh のスクリプトを偽のシェルにするため' : false };

test('PATH は、先のものを優先して 1 つにまとめ、同じ場所は 1 度だけにする', () => {
  assert.equal(mergePaths(['/a:/b', '/b:/c', ['/d', '/a']], 'linux'), '/a:/b:/c:/d');
  assert.equal(mergePaths([null, '', '/a::/b'], 'linux'), '/a:/b');
  // Windows は ; でつなぎ、大文字と小文字を区別しない
  assert.equal(mergePaths(['C:\\Bin;c:\\bin', 'D:\\x'], 'win32'), 'C:\\Bin;D:\\x');
});

test('Claude Code がよく入る場所を足す', () => {
  assert.deepEqual(commonDirs('linux', '/home/u'), ['/home/u/.local/bin', '/home/u/.claude/local', '/usr/local/bin']);
  assert.deepEqual(commonDirs('darwin', '/Users/u'), ['/Users/u/.local/bin', '/Users/u/.claude/local', '/opt/homebrew/bin', '/usr/local/bin']);
  assert.deepEqual(commonDirs('win32', 'C:\\Users\\u'), ['C:\\Users\\u\\.local\\bin']);
});

test('Windows の PATH の名前は、環境変数にある書き方に合わせる', () => {
  assert.equal(pathKey({ Path: 'x' }, 'win32'), 'Path');
  assert.equal(pathKey({ PATH: 'x' }, 'win32'), 'PATH');
  assert.equal(pathKey({}, 'win32'), 'Path');
  assert.equal(pathKey({ Path: 'x' }, 'darwin'), 'PATH');
});

test('シェルの出力からは、印の間の PATH だけを読む', () => {
  const mark = '__LIVEBUILD_PATH__';
  assert.equal(parseShellOutput(`motd\nPATH=/wrong\n${mark}\nHOME=/h\nPATH=/a:/b\n${mark}\n`), '/a:/b');
  assert.equal(parseShellOutput('PATH=/a'), null);
  assert.equal(parseShellOutput(`${mark}\nHOME=/h\n${mark}\n`), null);
});

test('Windows ではシェルを呼ばない', async () => {
  let called = false;
  const result = await readLoginShellPath({ shell: 'cmd.exe', platform: 'win32', spawnFn: () => (called = true) });
  assert.equal(result, null);
  assert.equal(called, false);
  assert.equal(await readLoginShellPath({ shell: null, platform: 'linux' }), null);
});

async function fakeShell(t, body) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-shell-path-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const shell = path.join(dir, 'fake-shell');
  await fs.writeFile(shell, `#!/bin/sh\n${body}\n`);
  await fs.chmod(shell, 0o755);
  return { dir, shell };
}

test('ランチャーから起動した PATH でも、ログインシェルの PATH にある claude を、今までの探し方で見つける', posixOnly, async (t) => {
  const { dir } = await fakeShell(t, '');
  const bin = path.join(dir, 'tools', 'bin');
  await fs.mkdir(bin, { recursive: true });
  await fs.writeFile(path.join(bin, 'claude'), '#!/bin/sh\necho 2.1.400\n');
  await fs.chmod(path.join(bin, 'claude'), 0o755);
  // ログインシェルの設定(.zprofile など)が PATH を足し、ついでに何かを出す
  const { shell } = await fakeShell(t, `echo "welcome"\nPATH="${bin}:$PATH"; export PATH\nshift\n eval "$1"`);
  const launcherEnv = { PATH: '/usr/bin:/bin', SHELL: shell };
  assert.equal(await findOnPath('claude', launcherEnv, 'linux'), null);

  const merged = await guiPath({ env: launcherEnv, platform: 'linux', home: path.join(dir, 'home') });
  assert.ok(merged.startsWith(`${bin}:`), merged);
  assert.ok(merged.includes(':/usr/bin:/bin'), merged);
  assert.ok(merged.endsWith(`${path.join(dir, 'home', '.local', 'bin')}:${path.join(dir, 'home', '.claude', 'local')}:/usr/local/bin`), merged);
  assert.equal(await findOnPath('claude', { PATH: merged }, 'linux'), path.join(bin, 'claude'));
});

test('ネイティブ版の入れ方(~/.local/bin)の claude は、シェルが PATH を返さなくても見つける', posixOnly, async (t) => {
  const { dir, shell } = await fakeShell(t, 'exit 1');
  const home = path.join(dir, 'home');
  const bin = path.join(home, '.local', 'bin');
  await fs.mkdir(bin, { recursive: true });
  await fs.writeFile(path.join(bin, 'claude'), '#!/bin/sh\n');
  await fs.chmod(path.join(bin, 'claude'), 0o755);
  const merged = await guiPath({ env: { PATH: '/usr/bin', SHELL: shell }, platform: 'linux', home });
  assert.equal(await findOnPath('claude', { PATH: merged }, 'linux'), path.join(bin, 'claude'));
});

test('claude がどこにもなければ、見つからないまま(今までの「使えない」の道に進む)', posixOnly, async (t) => {
  const { dir, shell } = await fakeShell(t, 'shift\neval "$1"');
  const merged = await guiPath({ env: { PATH: '/nonexistent-bin', SHELL: shell }, platform: 'linux', home: path.join(dir, 'home') });
  assert.equal(await findOnPath('claude', { PATH: merged }, 'linux'), null);
});

test('返らないシェルは、上限の時間で止めて、今の PATH だけを使う', posixOnly, async (t) => {
  const { shell } = await fakeShell(t, 'exec sleep 30');
  const started = Date.now();
  assert.equal(await readLoginShellPath({ shell, platform: 'linux', timeoutMs: 300 }), null);
  assert.ok(Date.now() - started < 5_000);
});
