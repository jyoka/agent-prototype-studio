import fs from 'node:fs/promises';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { digestSnapshot, snapshotApp } from './app-snapshot.js';
import { STUDIO_ROOT, bundledModuleDirs } from './config.js';
import { readScenarios } from '../observer/scenario.js';
import { inspectApp } from './inspect.js';
import { checkTokenUse } from './design-tokens.js';
import { ENTRY_NAMES, readManifest } from './manifest.js';
import { ALLOWED_PACKAGES, NPM_LIBRARIES, RADIX_COLOR_CSS_LABEL, STUDIO_PACKAGES, isAllowedPackage } from './build-libraries.js';
import { readGuideMaterial, readPackageMaterial, readTokenMaterial } from './materials.js';
import { packageNameOf } from './packages.js';
import { readAiDefinition } from './product-ai/definition.js';
import { numbersIn } from './product-ai/guards.js';
import { createBuildId } from './security.js';
import { readSimulation } from './sim/composition.js';

// 試作品が import できる、Studio が同梱するライブラリ(名前の一覧は build-libraries.js)
export { ALLOWED_PACKAGES, NPM_LIBRARIES, STUDIO_PACKAGES };

const RUNTIME_FILE = path.join(STUDIO_ROOT, 'src', 'runtime', 'runtime.js');
// node_modules の外にある同梱のライブラリ。名前と、入口のファイル
const STUDIO_TALK_DIR = path.join(STUDIO_ROOT, 'src', 'runtime', 'studio-talk');
const STUDIO_MODULES = { 'studio-talk': path.join(STUDIO_TALK_DIR, 'index.js') };
function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
const isInsideAny = (parents, child) => parents.some((parent) => isInside(parent, child));

// 同梱のライブラリの置き場の本当の場所(config.js の bundledModuleDirs)。ないものは除く
async function bundledModulesReal() {
  const dirs = await Promise.all(bundledModuleDirs().map((dir) => fs.realpath(dir).catch(() => null)));
  return dirs.filter(Boolean);
}

function isBareSpecifier(spec) {
  return !spec.startsWith('.') && !spec.startsWith('/') && !path.isAbsolute(spec);
}

// import の解決先を、app/ の中と同梱のライブラリと、この試作品で有効にした部品のパッケージだけに限る(ADR-0001 の「ビルド」)。
// packages は有効にした部品のパッケージ(J5 の後半)。{ root: 置き場所, modulesReal: その node_modules の本当の場所, names: 名前の集まり }。なければ null
function restrictImports(appReal, nodeModulesReals, studioTalkReal, packages = null) {
  return {
    name: 'studio-restrict-imports',
    setup(build) {
      // 有効にした部品のパッケージを、その置き場所から解く。置き場所の外に出たら止める
      async function resolvePackage(args) {
        const result = await build.resolve(args.path, { kind: args.kind, resolveDir: packages.root, pluginData: { studioInner: true } });
        if (result.errors.length > 0) return result;
        if (!isInside(packages.modulesReal, result.path)) return { errors: [{ text: `部品のパッケージの外は読み込めません: ${args.path}` }] };
        return result;
      }
      // 同梱のライブラリを Studio の node_modules から解く。外に出たら止める(名前の形で絞っているが、念のため)
      const resolveBundled = async (args) => {
        if (Object.hasOwn(STUDIO_MODULES, args.path)) return { path: await fs.realpath(STUDIO_MODULES[args.path]) };
        const result = await build.resolve(args.path, { kind: args.kind, resolveDir: STUDIO_ROOT, pluginData: { studioInner: true } });
        if (result.errors.length > 0) return result;
        if (!isInsideAny(nodeModulesReals, result.path)) return { errors: [{ text: `同梱のライブラリの外は読み込めません: ${args.path}` }] };
        return result;
      };
      const isUrl = (spec) => /^([a-z][a-z0-9+.-]*:)?\/\//i.test(spec);
      const isCssRef = (args) => args.kind === 'url-token' || args.kind === 'import-rule';

      build.onResolve({ filter: /.*/ }, async (args) => {
        if (args.pluginData?.studioInner || args.kind === 'entry-point') return undefined;
        // 同梱ライブラリの中の import は、そのまま解決させる。
        // パッケージとして入れたときは置き場が上の node_modules まで広がるので、app/ の中のファイルはここで通さない
        if (!isInside(appReal, args.importer) && (isInsideAny(nodeModulesReals, args.importer) || isInside(studioTalkReal, args.importer))) return undefined;
        // 部品のパッケージの中の import。同梱のライブラリと、有効にした部品のパッケージと、パッケージの中のファイルだけ
        if (packages && isInside(packages.modulesReal, args.importer)) {
          if (/^data:/i.test(args.path)) return undefined;
          if (isUrl(args.path)) {
            if (isCssRef(args)) return { path: args.path, external: true };
            return { errors: [{ text: `外部の URL は読み込めません: ${args.path}` }] };
          }
          if (isBareSpecifier(args.path)) {
            const name = packageNameOf(args.path);
            if (packages.names.has(name)) return resolvePackage(args);
            // 同梱のライブラリは、試作品と同じ名前だけ(パッケージの中のファイルや .. を含む形は許さない)
            if (isAllowedPackage(args.path)) return resolveBundled(args);
            return { errors: [{ text: `部品のパッケージの中の「${args.path}」は使えません。中で使えるのは、Studio が同梱するライブラリと、有効にした部品のパッケージだけです` }] };
          }
          const result = await build.resolve(args.path, { kind: args.kind, importer: args.importer, resolveDir: args.resolveDir, pluginData: { studioInner: true } });
          if (result.errors.length > 0) return result;
          if (!isInside(packages.modulesReal, result.path)) return { errors: [{ text: `部品のパッケージの外は読み込めません: ${args.path}` }] };
          return result;
        }
        if (!isInside(appReal, args.importer)) {
          return { errors: [{ text: `app/ の外からの読み込みは扱えません: ${args.path}` }] };
        }
        if (/^data:/i.test(args.path)) return undefined;
        if (isUrl(args.path)) {
          // CSS の外部 URL は残す。試作品の CSP が読み込みを止める
          if (isCssRef(args)) return { path: args.path, external: true };
          return { errors: [{ text: `外部の URL は読み込めません: ${args.path}` }] };
        }
        if (isBareSpecifier(args.path)) {
          if (isAllowedPackage(args.path)) return resolveBundled(args);
          if (packages?.names.has(packageNameOf(args.path))) return resolvePackage(args);
          const enabled = packages ? [...packages.names] : [];
          return {
            errors: [{ text: `「${args.path}」は使えません。使えるライブラリ: ${[...ALLOWED_PACKAGES, RADIX_COLOR_CSS_LABEL, ...enabled].join(', ')}。部品のパッケージは、人が「部品と指針をつなぐ」で有効にした試作品だけで使えます` }],
          };
        }
        const result = await build.resolve(args.path, {
          kind: args.kind,
          importer: args.importer,
          resolveDir: args.resolveDir,
          pluginData: { studioInner: true },
        });
        if (result.errors.length > 0) return result;
        if (!isInside(appReal, result.path)) {
          return { errors: [{ text: `app/ の外のファイルは読み込めません: ${args.path}` }] };
        }
        return result;
      });
    },
  };
}

function toAppPath(appDir, file) {
  if (!file) return 'app/';
  const absolute = path.resolve(appDir, file);
  if (!isInside(appDir, absolute)) return file;
  return `app/${path.relative(appDir, absolute).split(path.sep).join('/')}`;
}

function toBuildError(appDir, message) {
  const location = message.location;
  return {
    file: location ? toAppPath(appDir, location.file) : 'app/',
    line: location?.line ?? null,
    column: location ? location.column + 1 : null,
    text: message.text,
    lineText: location?.lineText ?? null,
  };
}

function indexHtml(hasCss) {
  return [
    '<!doctype html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>試作品</title>',
    hasCss ? '<link rel="stylesheet" href="app.css">' : '',
    '</head>',
    '<body>',
    '<div id="root"></div>',
    // crossorigin を付けないと、opaque origin の中では実行時エラーの中身が隠れる
    '<script src="runtime.js" crossorigin="anonymous"></script>',
    '<script src="app.js" crossorigin="anonymous"></script>',
    '</body>',
    '</html>',
    '',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

// 目録の data に書いた架空のデータに出てくる数。プロダクト内 AI の返事の確かめ(rules.noNewNumbers)で、出してよい数に入れる。
// 1 つのファイルは先頭から maxBytes まで、数は重ねずに maxNumbers 個まで読む
export const DATA_NUMBER_LIMITS = { maxBytes: 1024 * 1024, maxNumbers: 10_000 };
export async function readDataNumbers(appDir, data = []) {
  const numbers = new Set();
  for (const { file } of data) {
    const handle = await fs.open(path.join(appDir, ...file.split('/')), 'r');
    try {
      const buffer = Buffer.alloc(DATA_NUMBER_LIMITS.maxBytes);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      for (const n of numbersIn(buffer.subarray(0, bytesRead).toString('utf8'))) {
        if (numbers.size >= DATA_NUMBER_LIMITS.maxNumbers) return [...numbers];
        numbers.add(n);
      }
    } finally {
      await handle.close();
    }
  }
  return [...numbers];
}

// ビルドの段。安い順に回し、失敗した段で止める(docs/design/harness.md の 2.2、関門 G2〜G4)
export const BUILD_STAGES = ['inspect', 'contract', 'compile'];

// app/ を 1 つの classic script(IIFE)に束ね、builds/<build-id>/ に置く。
// 生成コードはここでは実行しない。成功したら、検査済みの AI の設定(なければ null)を ai で、
// 目録(app/prototype.json。なければ既定の値)を manifest で、架空のデータに出てくる数を dataNumbers で、
// 構成、ツール、前提、モック、場面を simulation で返す(simulation.composition は既定の構成。AI がなければ null)。
// 失敗したら、止まった段の名前を stage に、各誤りにも stage を付けて返す。
// projectRoot を渡すと、そのプロジェクトのつないだトークンを関門 G3 で確かめ、CSS を app.css の最後に足す(materials.js)。
// 有効にした部品と指針の写しも、関門 G3 で確かめる。
// import の名前にしないので、作る AI が読み込みを消せず、書き出したソースも Studio の外の名前を持たない。
// 有効にした部品のパッケージ(J5 の後半)は、packagesRoot(既定は projectRoot)の置き場所から import を解く。指紋は関門 G3 で確かめる
export async function buildApp({ appDir, buildsDir, projectRoot = null, packagesRoot = projectRoot }) {
  const started = Date.now();
  const appDigest = digestSnapshot(await snapshotApp(appDir));
  const finish = (fields) => ({ ...fields, appDigest, durationMs: Date.now() - started, finishedAt: new Date().toISOString() });
  const fail = (stage, errors) => finish({ ok: false, stage, errors: errors.map((error) => ({ ...error, stage })) });
  const withoutPlace = (problems) => problems.map((p) => ({ ...p, line: null, column: null, lineText: null }));

  const problems = await inspectApp(appDir);
  if (problems.length > 0) return fail('inspect', withoutPlace(problems));
  // 目録、プロダクト内 AI の設定、目録が指すシナリオも、ビルドのたびに同じ決まりで検査する(関門 G3)
  const { manifest, errors: manifestErrors } = await readManifest(appDir);
  if (manifestErrors.length > 0) return fail('contract', withoutPlace(manifestErrors));
  const ai = await readAiDefinition(appDir, manifest.ai ?? undefined);
  if (ai.errors.length > 0) return fail('contract', withoutPlace(ai.errors));
  const dataNumbers = ai.definition ? await readDataNumbers(appDir, manifest.data) : [];
  // シナリオの誤りには、どのシナリオのどの手順かが入る(scenario、step)
  const scenarios = await readScenarios(appDir, manifest.scenarios);
  if (scenarios.errors.length > 0) return fail('contract', withoutPlace(scenarios.errors));
  // 構成、ツール、前提、モック、場面(docs/design/agent-simulation.md の 2.7)。composition.json がなければ構成 B として読む
  const { simulation, errors: simulationErrors } = await readSimulation(appDir, manifest, ai.definition);
  if (simulationErrors.length > 0) return fail('contract', withoutPlace(simulationErrors));
  const material = projectRoot ? await readTokenMaterial(projectRoot) : null;
  // material の印で、画面の 1 文を素材の話にする(AI の設定や確かめ方の誤りと分ける)
  if (material?.problems.length > 0) return fail('contract', material.problems.map((problem) => ({ ...problem, material: true })));
  if (material) {
    const conflicts = await checkTokenUse(appDir, material.tokens, material.roles);
    if (conflicts.length > 0) return fail('contract', conflicts.map((problem) => ({ ...problem, material: true })));
  }
  // 有効にした部品と指針の写し(app/design/)が変わっていないか(J5)
  const guides = projectRoot ? await readGuideMaterial(projectRoot) : null;
  if (guides?.problems.length > 0) return fail('contract', guides.problems.map((problem) => ({ ...problem, material: true })));
  // 有効にした部品のパッケージの中身が、有効にしたときから変わっていないか(J5 の後半)
  const packageMaterial = packagesRoot ? await readPackageMaterial(packagesRoot) : null;
  if (packageMaterial?.problems.length > 0) return fail('contract', packageMaterial.problems.map((problem) => ({ ...problem, material: true })));
  const packages = packageMaterial?.items.length > 0
    ? { root: packageMaterial.root, modulesReal: await fs.realpath(packageMaterial.modulesDir), names: new Set(packageMaterial.items.map((item) => item.name)) }
    : null;
  if (!manifest.entry) {
    return fail('contract', [{
      file: 'app/',
      line: null,
      column: null,
      lineText: null,
      text: `入口のファイルがありません。${ENTRY_NAMES.map((n) => `app/${n}`).join('、')} のどれかを置くか、app/prototype.json の entry で入口を指してください`,
    }]);
  }

  const appReal = await fs.realpath(appDir);
  const buildId = createBuildId();
  const outDir = path.join(buildsDir, buildId);
  let result;
  try {
    result = await esbuild.build({
      entryPoints: { app: await fs.realpath(path.join(appDir, ...manifest.entry.split('/'))) },
      absWorkingDir: appReal,
      outdir: outDir,
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      target: ['es2020'],
      jsx: 'automatic',
      // プロジェクトの tsconfig.json は読まない
      tsconfigRaw: '{}',
      define: { 'process.env.NODE_ENV': '"development"' },
      loader: { '.png': 'file', '.jpg': 'file', '.jpeg': 'file', '.gif': 'file', '.svg': 'file', '.webp': 'file' },
      // 元の名前は日本語や空白を含み得るので、配信できる名前にする
      assetNames: 'asset-[hash]',
      logLevel: 'silent',
      plugins: [restrictImports(appReal, await bundledModulesReal(), await fs.realpath(STUDIO_TALK_DIR), packages)],
    });
  } catch (error) {
    if (Array.isArray(error.errors)) {
      return fail('compile', error.errors.map((m) => toBuildError(appDir, m)));
    }
    throw error;
  }

  const tmpDir = `${outDir}.tmp`;
  await fs.mkdir(tmpDir, { recursive: true });
  let hasCss = false;
  for (const file of result.outputFiles) {
    const relative = path.relative(outDir, file.path);
    if (relative.includes(path.sep) || relative.startsWith('..')) {
      throw new Error(`想定しない出力先です: ${file.path}`);
    }
    if (relative === 'app.css') hasCss = true;
    await fs.writeFile(path.join(tmpDir, relative), file.contents);
  }
  // 最後に足す。部品の CSS より後に読ませ、同じ強さなら素材の値が勝つ
  if (material) {
    await fs.appendFile(path.join(tmpDir, 'app.css'), material.css);
    hasCss = true;
  }
  await fs.copyFile(RUNTIME_FILE, path.join(tmpDir, 'runtime.js'));
  await fs.writeFile(path.join(tmpDir, 'index.html'), indexHtml(hasCss));
  await fs.rename(tmpDir, outDir);

  return finish({
    ok: true,
    buildId,
    ai: ai.definition,
    manifest,
    dataNumbers,
    simulation,
    errors: [],
    warnings: result.warnings.map((m) => toBuildError(appDir, m)),
  });
}

// 表示中の版の他は消す。ビルド結果は app/ からいつでも作り直せる。
export async function removeBuildsExcept(buildsDir, keepIds) {
  const entries = await fs.readdir(buildsDir).catch(() => []);
  await Promise.all(
    entries
      .filter((name) => !keepIds.includes(name))
      .map((name) => fs.rm(path.join(buildsDir, name), { recursive: true, force: true })),
  );
}
