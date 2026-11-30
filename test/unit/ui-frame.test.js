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

test('index.html は枠の入れ物と前からの画面だけを持ち、script は束ねた 1 つだけを読む', async () => {
  const index = await read('src/ui/index.html');
  assert.match(index, /<div id="studio-root"/);
  const scripts = [...index.matchAll(/<script\b[^>]*>/g)].map((match) => match[0]);
  // 前からの画面のコード(studio.js)も束に入る。別の script では読まない
  assert.deepEqual(scripts, ['<script type="module" src="/studio.bundle.js">']);
  assert.doesNotMatch(index, /<script>|\son[a-z]+="/, 'inline の script と on* の属性は CSP で止まる');
  for (const template of ['legacy-bench', 'legacy-materials', 'legacy-shot-dialog']) {
    assert.match(index, new RegExp(`<template id="${template}">`));
  }
});

test('束ねた画面は 1 つの ES module で、eval を使わず、studio.js と guide.js を中に入れる', async () => {
  const bundle = (await buildUiBundle()).toString('utf8');
  assert.ok(bundle.length > 10_000);
  assert.doesNotMatch(bundle, /\beval\(|new Function\(/);
  // 束ねたものは日本語を \uXXXX で書くので、目印は ASCII の文字列にする。studio.js にだけある class の名前。
  // guide.js は、React の部品(parts/StateLine.jsx)も読むので、束に入る
  assert.match(bundle, /comment-layer/);
  // 束の中で、React が枠を描いてから studio.js が動く(studio.js は読み込んだときに id で要素を探す)
  const render = bundle.indexOf('getElementById("studio-root")');
  assert.ok(render > 0 && render < bundle.indexOf('comment-layer'), '枠を描くのが studio.js より先');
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
  // 同じ束に入る前からの画面のコードも、HTML の文字列を入れない(textContent で出す)
  for (const file of ['src/ui/studio.js', 'src/ui/guide.js']) {
    assert.doesNotMatch(await read(file), /innerHTML|outerHTML|insertAdjacentHTML/, file);
  }
});
