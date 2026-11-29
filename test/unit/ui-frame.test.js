import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as esbuild from 'esbuild';
import { STUDIO_ROOT } from '../../src/server/config.js';
import { UI_APP_DIR, buildUiBundle } from '../../src/server/ui-bundle.js';

// 画面の枠を React にした後も、前からの画面のコード(studio.js)が探す要素が全部ある(docs/design/react-migration.md の 5 節)

const read = (file) => fs.readFile(path.join(STUDIO_ROOT, file), 'utf8');
const idsOf = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);

// 枠(src/ui/app/frame/StudioFrame.jsx)を、ブラウザなしで HTML にする。LegacyMount の中身は、ここでは入らない
async function frameMarkup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-ui-frame-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const outfile = path.join(dir, 'frame.cjs');
  await esbuild.build({
    stdin: {
      contents: [
        "import { createElement } from 'react';",
        "import { renderToStaticMarkup } from 'react-dom/server';",
        "import { StudioFrame } from './frame/StudioFrame.jsx';",
        'export const html = renderToStaticMarkup(createElement(StudioFrame));',
      ].join('\n'),
      resolveDir: UI_APP_DIR,
      loader: 'jsx',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile,
    logLevel: 'silent',
  });
  return createRequire(import.meta.url)(outfile).html;
}

test('studio.js が id で探す要素は、React の枠か、前からの画面の <template> に 1 つずつある', async (t) => {
  const frame = await frameMarkup(t);
  const index = await read('src/ui/index.html');
  const studio = await read('src/ui/studio.js');

  // 枠の部品(ui-ux-v2.md の 2.2)は React が描く
  for (const id of ['now-line', 'stage-list', 'next-band', 'next-slot', 'mechanism', 'dev-details', 'bench', 'materials', 'shot-dialog']) {
    assert.ok(idsOf(frame).includes(id), `枠に #${id} がありません`);
  }
  assert.match(frame, /<header class="topbar">/);
  assert.equal((frame.match(/<li data-stage="/g) ?? []).length, 9, '段は 9 つ');
  assert.equal((frame.match(/class="actor" data-actor="/g) ?? []).length, 4, '今の行の 4 者');

  const all = [...idsOf(frame), ...idsOf(index)];
  const duplicated = all.filter((id, i) => all.indexOf(id) !== i);
  assert.deepEqual([...new Set(duplicated)], [], '同じ id が 2 つあります');

  const wanted = [...new Set([...studio.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((match) => match[1]))];
  assert.ok(wanted.length > 100);
  const missing = wanted.filter((id) => !all.includes(id));
  assert.deepEqual(missing, [], `studio.js が探すのに、ない要素があります: ${missing.join(', ')}`);
});

test('index.html は枠の入れ物と前からの画面だけを持ち、script は外のファイルだけを読む', async () => {
  const index = await read('src/ui/index.html');
  assert.match(index, /<div id="studio-root"/);
  const scripts = [...index.matchAll(/<script\b[^>]*>/g)].map((match) => match[0]);
  // 枠の束が先、前からの画面のコードが後。module の script は書いた順に動き、load の前に終わる
  assert.deepEqual(scripts, ['<script type="module" src="/studio.bundle.js">', '<script type="module" src="/studio.js">']);
  assert.doesNotMatch(index, /<script>|\son[a-z]+="/, 'inline の script と on* の属性は CSP で止まる');
  for (const template of ['legacy-bench', 'legacy-materials', 'legacy-shot-dialog']) {
    assert.match(index, new RegExp(`<template id="${template}">`));
  }
});

test('束ねた枠は 1 つの ES module で、eval を使わず、studio.js を中に入れない', async () => {
  const bundle = (await buildUiBundle()).toString('utf8');
  assert.ok(bundle.length > 10_000);
  assert.doesNotMatch(bundle, /\beval\(|new Function\(/);
  // 前からの画面のコードは index.html の別の script で読む。束には入れない。
  // 目印は studio.js にだけある文(鍵の置き場の名前は、業務の流れ図の API も読むので目印にしない)
  assert.doesNotMatch(bundle, /この画面を開くための鍵がありません/);
  // 開発用の React は入れない
  assert.doesNotMatch(bundle, /react\.development|react-dom\.development/);
});

test('React の部品は、外から来た文字を HTML として入れない', async () => {
  const files = [];
  for (const entry of await fs.readdir(UI_APP_DIR, { recursive: true })) {
    if (/\.(jsx?|tsx?)$/.test(entry)) files.push(entry);
  }
  assert.ok(files.length >= 5);
  for (const file of files) {
    const source = await fs.readFile(path.join(UI_APP_DIR, file), 'utf8');
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML/, file);
  }
});
