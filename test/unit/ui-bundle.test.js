import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildUi } from '../../scripts/build-ui.js';
import { createUiBundle, prepareUiBundle } from '../../src/server/ui-bundle.js';

// 画面の枠を出す 2 つの道(docs/design/react-migration.md の 3 節)。
// 前もって束ねたファイルがあれば、それをそのまま出し、esbuild を呼ばない。
// ファイルがないときと STUDIO_UI_DEV=1(dev)のときだけ、メモリーで束ねる

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-ui-bundle-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

function countingBuild(body = 'built-in-memory') {
  const build = async () => {
    build.calls += 1;
    return Buffer.from(body);
  };
  build.calls = 0;
  return build;
}

test('前もって束ねたファイルがあれば、そのまま出し、束ね直さない', async (t) => {
  const prebuiltPath = path.join(await tempDir(t), 'studio.bundle.js');
  await fs.writeFile(prebuiltPath, 'prebuilt-file');
  const build = countingBuild();
  const bundle = createUiBundle({ prebuiltPath, dev: false, build });
  assert.equal((await bundle.body()).toString(), 'prebuilt-file');
  assert.equal((await bundle.prepare()).source, 'prebuilt');
  assert.equal(build.calls, 0);
});

test('ファイルがなければ、メモリーで 1 回だけ束ねる', async (t) => {
  const prebuiltPath = path.join(await tempDir(t), 'missing', 'studio.bundle.js');
  const build = countingBuild();
  const bundle = createUiBundle({ prebuiltPath, dev: false, build });
  assert.equal((await bundle.body()).toString(), 'built-in-memory');
  assert.equal((await bundle.body()).toString(), 'built-in-memory');
  assert.deepEqual(await bundle.prepare(), { source: 'memory', bytes: 'built-in-memory'.length, stale: false });
  assert.equal(build.calls, 1);
  await assert.rejects(fs.access(prebuiltPath), 'メモリーで束ねたものはファイルに書かない');
});

test('開発用(STUDIO_UI_DEV=1)は、ファイルがあってもメモリーで束ねる', async (t) => {
  const prebuiltPath = path.join(await tempDir(t), 'studio.bundle.js');
  await fs.writeFile(prebuiltPath, 'prebuilt-file');
  const build = countingBuild();
  const bundle = createUiBundle({ prebuiltPath, dev: true, build });
  assert.equal((await bundle.body()).toString(), 'built-in-memory');
  assert.equal(build.calls, 1);
});

test('束ねるのに失敗したら、次に頼まれたときにもう一度束ねる', async (t) => {
  const prebuiltPath = path.join(await tempDir(t), 'missing.js');
  let calls = 0;
  const bundle = createUiBundle({
    prebuiltPath,
    dev: false,
    build: async () => {
      calls += 1;
      if (calls === 1) throw new Error('esbuild の誤り');
      return Buffer.from('ok');
    },
  });
  await assert.rejects(bundle.body(), /esbuild の誤り/);
  assert.equal((await bundle.body()).toString(), 'ok');
});

test('npm run build:ui は、メモリーで束ねるのと同じものをファイルに書く', async (t) => {
  const out = path.join(await tempDir(t), 'dist', 'ui', 'studio.bundle.js');
  const { bytes } = await buildUi(out);
  const written = await fs.readFile(out);
  assert.equal(written.length, bytes);
  const fromFile = createUiBundle({ prebuiltPath: out, dev: false, build: countingBuild() });
  const inMemory = createUiBundle({ prebuiltPath: out, dev: true });
  assert.deepEqual(await fromFile.body(), await inMemory.body());
});

test('起動のときに、どちらの道を使うかをターミナルに出す', async () => {
  const lines = [];
  const info = await prepareUiBundle({ log: (line) => lines.push(line), logError: (line) => lines.push(line) });
  assert.ok(info, lines.join('\n'));
  assert.match(lines[0], info.source === 'prebuilt' ? /前もって束ねたファイルを使います/ : /メモリーで束ねました/);
});
