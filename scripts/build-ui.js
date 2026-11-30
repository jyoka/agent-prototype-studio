// 画面のコード(src/ui/app/main.jsx から。React の枠と studio.js、guide.js)を束ね、dist/ui/studio.bundle.js に書く(docs/design/react-migration.md の 3 節)。
// npm run build:ui で動かす。npm pack の prepack と、E2E の前(playwright.config.js の globalSetup)でも動く。
// Studio はこのファイルがあればそのまま出し、なければ起動の後にメモリーで束ねる(src/server/ui-bundle.js)
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PREBUILT_UI_BUNDLE, buildUiBundle } from '../src/server/ui-bundle.js';

export async function buildUi(out = PREBUILT_UI_BUNDLE) {
  const started = Date.now();
  const body = await buildUiBundle();
  await fs.mkdir(path.dirname(out), { recursive: true });
  // 途中で止まっても、半分のファイルを残さない
  const tmp = `${out}.${process.pid}.tmp`;
  await fs.writeFile(tmp, body);
  await fs.rename(tmp, out);
  return { out, bytes: body.length, ms: Date.now() - started };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { out, bytes, ms } = await buildUi();
    // stdout は npm pack --json の結果に使われるので、stderr に出す
    console.error(`画面を束ねました: ${path.relative(process.cwd(), out)}(${Math.round(bytes / 1024)} KB、${ms} ms)`);
  } catch (error) {
    console.error(`画面を束ねられませんでした: ${error?.message ?? error}`);
    process.exitCode = 1;
  }
}
