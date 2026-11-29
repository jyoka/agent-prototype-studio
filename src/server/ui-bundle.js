// Studio の画面の React の部分(src/ui/app/)を、esbuild で 1 つの script に束ねる(docs/design/react-migration.md の 3 節)。
// 束ねるのは起動した後に 1 回だけで、結果はメモリーに持つ。ファイルには書かない。
// だから npm のパッケージとして入れたときも、入れたフォルダーに書かずに動く
import path from 'node:path';
import * as esbuild from 'esbuild';
import { STUDIO_ROOT, bundledModuleDirs } from './config.js';

export const UI_APP_DIR = path.join(STUDIO_ROOT, 'src', 'ui', 'app');
const ENTRY = path.join(UI_APP_DIR, 'main.jsx');

let pending = null;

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

// 最初に頼まれたときに束ね、後は同じ結果を返す。失敗したら、次に頼まれたときにもう一度束ねる
export function uiBundle() {
  if (!pending) {
    pending = buildUiBundle().catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

// 起動のときに先に束ねておく。最初の画面の読み込みを待たせないため。失敗は、画面が頼んだときに出す
export function warmUiBundle() {
  uiBundle().catch(() => {});
}
