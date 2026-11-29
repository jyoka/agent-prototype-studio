import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// npm のパッケージとして入れた Studio(README の「はじめる」の「パッケージから入れる」)。
// npm pack の中身が動かすのに要るものだけか、入れたものが --help と起動をこなすか、
// 動いている間に node_modules の中へ何も書かないか、Chromium がないときに次の一手を出すかを見る。
// ネットにはつながない。依存は手元の node_modules を写しておき、npm install --offline で tarball だけを入れる。
// 利用者の ~/.npmrc(npm の認証の情報が入りうる)は読まない(--userconfig に空のファイルを渡す)。公開(publish)はしない

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const run = promisify(execFile);
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';
// 動かすのに要るもの(package.json の files)。ここに無いものが tarball に入っていたら失敗にする
const RUNTIME_PREFIXES = ['bin/', 'src/', 'dist/ui/', 'materials/default/', 'samples/'];
const TOP_FILES = ['package.json', 'README.md'];

async function tree(dir) {
  const out = new Map();
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      const stat = await fs.lstat(full);
      out.set(path.relative(dir, full), `${stat.size}:${stat.mtimeMs}`);
      if (entry.isDirectory()) await walk(full);
    }
  }
  await walk(dir);
  return out;
}

test('npm pack の中身は動かすのに要るものだけで、入れたものが node_modules に書かずに起動する', { timeout: 120_000 }, async (t) => {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-package-'));
  const project = path.join(work, 'project');
  const home = path.join(work, 'home');
  const userconfig = path.join(work, 'empty-npmrc');
  await fs.mkdir(project);
  await fs.writeFile(userconfig, '');
  const pkgDir = path.join(project, 'node_modules', '@jyoka', 'prototype-studio');
  t.after(async () => {
    // 読むだけにしたフォルダーを戻してから消す
    await run('chmod', ['-R', 'u+w', project]).catch(() => {});
    await fs.rm(work, { recursive: true, force: true });
  });
  const npmEnv = {
    ...process.env,
    npm_config_userconfig: userconfig,
    npm_config_cache: path.join(work, 'npm-cache'),
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
  };

  // 1. npm pack。prepack(npm run build:ui)が、画面の枠を dist/ui/studio.bundle.js に束ねる
  const packed = await run(NPM, ['pack', ROOT, '--json', '--pack-destination', work], { cwd: work, env: npmEnv, maxBuffer: 16 * 1024 * 1024 });
  const report = JSON.parse(packed.stdout);
  const info = Array.isArray(report) ? report[0] : Object.values(report)[0];
  assert.equal(info.name, '@jyoka/prototype-studio');
  const files = info.files.map((file) => file.path);
  const extra = files.filter((file) => !TOP_FILES.includes(file) && !RUNTIME_PREFIXES.some((prefix) => file.startsWith(prefix)));
  assert.deepEqual(extra, [], `動かすのに要らないファイルが入っています: ${extra.join(', ')}`);
  for (const needed of ['bin/studio.js', 'src/server/index.js', 'src/ui/index.html', 'src/ui/app/main.jsx', 'dist/ui/studio.bundle.js', 'materials/default/source.json', 'materials/default/licenses/react-dom.txt']) {
    assert.ok(files.includes(needed), `${needed} が入っていません`);
  }
  assert.ok(!files.some((file) => file.includes('/.studio/')), '見本の観察の結果(.studio/)が入っています');
  // 31 MB の repo のうち、入れるのは 1 MB ほど。大きくなったら、files を見直す
  assert.ok(info.size < 3 * 1024 * 1024, `tarball が大きすぎます(${info.size} バイト)`);
  t.diagnostic(`tarball: ${info.filename}、${info.size} バイト(展開すると ${info.unpackedSize} バイト)、${info.entryCount} ファイル`);

  // 2. 空のフォルダーに入れる。依存は手元のものを写しておき、ネットにつながない
  await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ name: 'try-studio', private: true }));
  // デスクトップアプリの Electron の本体(開発の依存、約 270 MB)は、パッケージで入れたときには要らないので写さない
  const modules = await fs.realpath(path.join(ROOT, 'node_modules'));
  const electronBinary = path.join(modules, 'electron', 'dist');
  await fs.cp(modules, path.join(project, 'node_modules'), { recursive: true, verbatimSymlinks: true, filter: (source) => source !== electronBinary });
  await run(NPM, ['install', path.join(work, info.filename), '--offline', '--ignore-scripts'], { cwd: project, env: npmEnv });
  assert.ok((await fs.stat(path.join(pkgDir, 'bin', 'studio.js'))).isFile());

  // 3. --help
  const help = await run(NPX, ['--offline', 'prototype-studio', '--help'], { cwd: project, env: npmEnv });
  assert.match(help.stdout, /使い方:/);
  assert.match(help.stdout, /install-browser/);

  // 4. 起動。入れたパッケージは読むだけにして、前後で node_modules の中身が変わらないことを見る
  if (process.platform !== 'win32') await run('chmod', ['-R', 'a-w', pkgDir]);
  const before = await tree(path.join(project, 'node_modules'));
  const child = spawn(NPX, ['--offline', 'prototype-studio'], {
    cwd: project,
    env: {
      ...npmEnv,
      STUDIO_AGENT: 'fake',
      STUDIO_HOME: home,
      STUDIO_PORT: '0',
      STUDIO_PREVIEW_PORT: '0',
      STUDIO_NO_OPEN: '1',
      // Chromium のない PC にする(Playwright の置き場を空の場所に向ける)
      PLAYWRIGHT_BROWSERS_PATH: path.join(work, 'no-browsers'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exited = new Promise((resolve) => child.on('exit', resolve));
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5_000))]);
  });

  const deadline = Date.now() + 60_000;
  while (!/止めるときは/.test(output)) {
    if (child.exitCode !== null) assert.fail(`Studio が起動の途中で止まりました:\n${output}`);
    if (Date.now() > deadline) assert.fail(`Studio が 60 秒で起動しませんでした:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const url = new URL(/http:\/\/127\.0\.0\.1:\d+\/#token=[0-9a-f]+/.exec(output)[0]);
  const token = url.hash.slice('#token='.length);
  assert.match(output, /偽接続/);
  assert.match(output, new RegExp(`データの置き場: ${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  // 見本は STUDIO_HOME に写してビルドする。同梱のライブラリは、上の node_modules(hoist した先)から読む
  assert.match(output, /ビルド成功: sample-/);
  assert.doesNotMatch(output, /ビルド失敗/);
  // Chromium がないときの次の一手
  assert.match(output, /自動の確かめに使うブラウザーが入っていません/);
  assert.match(output, /npx prototype-studio install-browser/);

  // UI を配る
  const page = await fetch(new URL('/', url));
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<html/i);
  // 画面の枠(React)は、tarball に入れた前もって束ねたファイルを、そのまま出す。esbuild で束ね直さない
  assert.match(output, /画面: 前もって束ねたファイルを使います\(dist\/ui\/studio\.bundle\.js\)/);
  assert.doesNotMatch(output, /メモリーで束ねました/);
  const bundle = await fetch(new URL('/studio.bundle.js', url));
  assert.equal(bundle.status, 200);
  assert.deepEqual(Buffer.from(await bundle.arrayBuffer()), await fs.readFile(path.join(pkgDir, 'dist', 'ui', 'studio.bundle.js')));
  const list = await fetch(new URL('/api/projects', url), { headers: { 'x-studio-token': token } });
  assert.equal(list.status, 200);
  assert.ok((await list.json()).projects.length > 0);
  assert.ok((await fs.readdir(path.join(home, 'projects'))).length > 0);
  // 読むだけのパッケージから写した見本も、利用者が直せる
  const sampleApp = path.join(home, 'projects', 'sample-library', 'app');
  await fs.access(sampleApp, fs.constants.W_OK);
  await fs.access(path.join(sampleApp, 'prototype.json'), fs.constants.W_OK);

  // 止めてから、node_modules の中が変わっていないことを見る
  process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  const after = await tree(path.join(project, 'node_modules'));
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((file) => before.get(file) !== after.get(file));
  assert.deepEqual(changed, [], `node_modules の中に書きました: ${changed.join(', ')}`);
});
