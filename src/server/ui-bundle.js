// Studio の画面のコード(src/ui/app/main.jsx から。React の枠と、前からの画面の studio.js、guide.js)を、esbuild で 1 つの script に束ねる(docs/design/react-migration.md の 3 節)。
// 出すのは、前もって束ねたファイル(dist/ui/studio.bundle.js。npm run build:ui が作り、npm pack の prepack でも作る)。
// 利用者は、CI が確かめたのと同じファイルを動かす。ファイルがないとき(clone したばかり)と、
// STUDIO_UI_DEV=1 のときだけ、起動の後にメモリーで束ねる。メモリーで束ねたものはファイルに書かない
import fs from 'node:fs/promises';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { STUDIO_ROOT, bundledModuleDirs } from './config.js';

export const UI_APP_DIR = path.join(STUDIO_ROOT, 'src', 'ui', 'app');
// 束に入る、src/ui/app/ の外のファイル(前からの画面のコードと案内の言葉。main.jsx が読む)
const UI_LEGACY_SOURCES = ['studio.js', 'guide.js'].map((file) => path.join(STUDIO_ROOT, 'src', 'ui', file));
export const PREBUILT_UI_BUNDLE = path.join(STUDIO_ROOT, 'dist', 'ui', 'studio.bundle.js');
const ENTRY = path.join(UI_APP_DIR, 'main.jsx');

export async function buildUiBundle() {
  const result = await esbuild.build({
    entryPoints: [ENTRY],
    absWorkingDir: STUDIO_ROOT,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    jsx: 'automatic',
    minify: true,
    // 1 つのファイルにして、別の script も inline の script も作らない。CSP(studioCsp の script-src 'self')の下で動かすため
    sourcemap: false,
    splitting: false,
    legalComments: 'eof',
    define: { 'process.env.NODE_ENV': '"production"' },
    nodePaths: bundledModuleDirs(),
    tsconfigRaw: '{}',
    logLevel: 'silent',
  });
  return Buffer.from(result.outputFiles[0].contents);
}

// src/ui/app/ の中で、いちばん新しいファイルの時刻
async function newestAppMtime(dir = UI_APP_DIR) {
  let newest = 0;
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) newest = Math.max(newest, await newestAppMtime(full));
    else newest = Math.max(newest, (await fs.stat(full)).mtimeMs);
  }
  return newest;
}

// 束に入るファイル(src/ui/app/ と、studio.js、guide.js)の中で、いちばん新しい時刻
async function newestSourceMtime() {
  const legacy = await Promise.all(UI_LEGACY_SOURCES.map((file) => fs.stat(file).then((stat) => stat.mtimeMs, () => 0)));
  return Math.max(await newestAppMtime(), ...legacy);
}

// 束ねたものを 1 回だけ用意し、後は同じものを返す。失敗したら、次に頼まれたときにもう一度用意する。
// source は、前もって束ねたファイル('prebuilt')か、メモリーで束ねたもの('memory')か
export function createUiBundle({ prebuiltPath = PREBUILT_UI_BUNDLE, dev = process.env.STUDIO_UI_DEV === '1', build = buildUiBundle } = {}) {
  let pending = null;

  async function load() {
    if (!dev) {
      try {
        return { body: await fs.readFile(prebuiltPath), source: 'prebuilt' };
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return { body: await build(), source: 'memory' };
  }

  function get() {
    if (!pending) {
      pending = load().catch((error) => {
        pending = null;
        throw error;
      });
    }
    return pending;
  }

  return {
    prebuiltPath,
    async body() {
      return (await get()).body;
    },
    // 起動のときに 1 回呼ぶ。どちらの道を使うかを返す。前もって束ねたファイルが src/ui/app/ より古ければ stale を立てる
    async prepare() {
      const { body, source } = await get();
      let stale = false;
      if (source === 'prebuilt') {
        const built = (await fs.stat(prebuiltPath)).mtimeMs;
        stale = (await newestSourceMtime().catch(() => 0)) > built;
      }
      return { source, bytes: body.length, stale };
    },
  };
}

const shared = createUiBundle();

export function uiBundle() {
  return shared.body();
}

// 起動のときに束ねたものを用意し、どちらの道を使うかをターミナルに出す。
// 用意できなければ、誤りをはっきり出す。画面(/)は、空の枠を出さずに 500 で理由を返す(studio-server.js)
export async function prepareUiBundle({ log = () => {}, logError = console.error } = {}) {
  const relative = path.relative(STUDIO_ROOT, shared.prebuiltPath);
  try {
    const info = await shared.prepare();
    if (info.source === 'prebuilt') {
      log(`画面: 前もって束ねたファイルを使います(${relative})`);
      if (info.stale) log(`画面: ${relative} が src/ui/app/(か studio.js、guide.js)より古いです。npm run build:ui で束ね直すか、STUDIO_UI_DEV=1 で起動してください`);
    } else {
      log(`画面: src/ui/app/ をメモリーで束ねました(開発用。${process.env.STUDIO_UI_DEV === '1' ? 'STUDIO_UI_DEV=1' : `${relative} がありません`})`);
    }
    return info;
  } catch (error) {
    logError(`画面の枠を用意できませんでした。${relative} がなく、src/ui/app/ を束ねるのにも失敗しました。npm run build:ui を試してください\n${error?.message ?? error}`);
    return null;
  }
}
