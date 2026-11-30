import { defineConfig } from '@playwright/test';

// 実 API は呼ばない。各テストが Studio を一時フォルダーで起動し、終わったら止める。
// 例外は test/e2e/real-loop.spec.js と test/e2e/real-sim.spec.js で、STUDIO_REAL=1 のときだけ実モデルを呼ぶ。
//
// spec のファイルを 4 つの worker で並べて回す。どのテストも、自分の Studio(STUDIO_PORT=0)と一時フォルダー
// (test/e2e/studio.js の home)を持つので、並べても互いに触れない。1 つのファイルの中は、今までどおり順に回る。
// 実測(2026-11-30、STUDIO_AGENT=fake、12 コアの機械、247 件):
//   workers: 1 で 14.1 分(前の上限 14 分をちょうど越え、最後の spec が回らずに落ちていた)
//   workers: 4 で 4.1 分。3 回続けて回し、どれも全部が通った
// 全体の上限は 10 分にした。並べた実測の 2 倍ほどで、コアの少ない機械や混んだ機械でも、上限で落ちて不具合と取り違えないため。
// 上限で止まると、Playwright は「did not run」と出して終了コード 1 で終わる。回らなかったテストが黙って消えることはない。
// 件数が増えて実測が延びたら、合わせて広げる。
//
// STUDIO_REAL=1 は workers: 1 で回す。実モデルを並べて呼ばないため。上限は、順に回した実測(14.1 分)の 2 倍ほどに、
// 実モデルの分(前の設定と同じ 30 分ほど)を足した 60 分
const real = process.env.STUDIO_REAL === '1';

export default defineConfig({
  testDir: 'test/e2e',
  // 画面の枠を前もって束ねてから回す。配るのと同じファイル(dist/ui/studio.bundle.js)で確かめるため
  globalSetup: './test/e2e/global-setup.js',
  timeout: 30_000,
  globalTimeout: real ? 60 * 60_000 : 10 * 60_000,
  workers: real ? 1 : 4,
  reporter: 'list',
  use: { browserName: 'chromium', headless: true },
});
