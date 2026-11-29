import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseSample, expect, launchStudio, SAMPLES, test } from './studio.js';

// まとめを書き出す(src/ui/app/workflow/Summary.jsx)。会の後にお客さんへ渡す、業務の流れのまとめ。
// 実モデルは呼ばない。偽接続(STUDIO_AGENT=fake)で、架空の請求書の支払いのヒアリングから図を作ってから書き出す。
// 印刷する画面を Chromium で PDF にして(page.pdf)、A4 横で、2 つの図が読める大きさで入るかを見る

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const UX_SHOTS = path.join(ROOT, 'test-results', 'ux');
// A4 横の、余白(10mm)の内側の幅(px)
const PRINT_WIDTH = (277 / 25.4) * 96;

// 図の中の段の名前の字が、紙の上で何 px になるか(React Flow の倍率 × 字の大きさ)
async function printedTitleSize(map) {
  return map.evaluate((element) => {
    const viewport = element.querySelector('.react-flow__viewport');
    const scale = new DOMMatrixReadOnly(getComputedStyle(viewport).transform).a;
    const title = element.querySelector('.wf-step-title');
    return scale * parseFloat(getComputedStyle(title).fontSize);
  });
}

test('架空のヒアリングの流れ図から、まとめを Markdown と PDF に書き出す', async ({ page, home }) => {
  test.setTimeout(120_000);
  await fs.mkdir(UX_SHOTS, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  const studio = await launchStudio(home);
  try {
    await page.goto(studio.url);
    await page.locator('#project-menu-button').click();
    await chooseSample(page, SAMPLES.library);
    await page.getByRole('button', { name: '業務の流れ図', exact: true }).click();
    const view = page.getByRole('dialog', { name: '業務の流れ図' });
    await view.getByRole('button', { name: /架空のヒアリングで試す/ }).click();
    await view.getByRole('button', { name: /請求書の支払い/ }).click();
    await expect(view.locator('.wf-step.has-gap')).toHaveCount(5);
    await view.locator('.wf-step.has-gap', { hasText: '見比べる' }).click();
    await view.getByLabel('新しい AI エージェント', { exact: true }).check();
    await expect(view.getByRole('contentinfo')).toContainText('埋め方を決めていない 4');
    await view.locator('.wf-step.has-gap', { hasText: '会計ソフト' }).click();
    await view.getByLabel('道具をつなぐ', { exact: true }).check();
    await expect(view.getByRole('contentinfo')).toContainText('埋め方を決めていない 3');
    await view.getByRole('button', { name: '埋め方からこれからの図を作る' }).click();
    await expect(view.getByRole('tab', { name: 'これからの流れ' })).toHaveAttribute('aria-selected', 'true');

    await view.getByRole('button', { name: 'まとめを書き出す', exact: true }).click();
    const summary = page.getByRole('dialog', { name: /業務の流れのまとめ/ });
    await expect(summary).toBeVisible();
    await expect(view).toBeHidden();
    // 架空の題材だと必ず出す。直すボタンと欄は 1 つもない
    await expect(summary.getByRole('note')).toContainText('架空の例');
    await expect(summary.getByRole('heading', { level: 1 })).toContainText('架空の会社の請求書の支払い');
    for (const name of ['帯を足す', '段を足す', 'この流れで合っている', '見せる']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await expect(summary.locator('input, textarea, select, [contenteditable="true"]')).toHaveCount(0);
    await expect(summary.locator('.react-flow__controls')).toHaveCount(0);
    // 聞き取った要点(架空のヒアリングの 7 つ)と、今とこれからの図
    await expect(summary.locator('.wf-summary-points li')).toHaveCount(7);
    // 横に長い図は、列で切って上から下へ並べる。段はどれか 1 つの切れ目にだけ出る
    const nowMap = summary.getByRole('region', { name: '今の流れ', exact: true });
    const nextMap = summary.getByRole('region', { name: 'これからの流れ', exact: true });
    await expect(nowMap.locator('.wf-summary-map')).toHaveAttribute('data-strips', '2');
    await expect(nowMap.locator('.wf-step')).toHaveCount(9);
    await expect(nowMap.locator('.wf-step')).not.toHaveCount(0);
    await expect(nowMap.locator('.wf-step.is-guess .wf-badge-guess')).toHaveCount(1);
    await expect(nextMap.locator('.wf-step.is-approval')).toHaveCount(1);
    await expect(summary.locator('.react-flow__attribution').first()).toBeVisible();
    const gaps = summary.getByRole('table', { name: '穴と埋め方' });
    await expect(gaps.locator('tbody tr')).toHaveCount(5);
    await expect(gaps.getByRole('cell', { name: 'まだ決めていません', exact: true })).toHaveCount(3);
    await expect(summary.getByRole('list', { name: 'まだ決まっていないこと' })).toContainText('推測の段(今の流れ)');

    // Markdown: 同じ文。段と穴は表
    const [download] = await Promise.all([page.waitForEvent('download'), summary.getByRole('button', { name: 'Markdown で保存する' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^業務の流れのまとめ-\d{4}-\d{2}-\d{2}\.md$/);
    const md = await fs.readFile(await download.path(), 'utf8');
    expect(md).toMatch(/^# 業務の流れのまとめ: 架空の会社の請求書の支払い/);
    expect(md).toContain('> **架空の例** この流れ図は架空の例です。');
    for (const head of ['## 聞き取った要点', '## 今の流れ', '## 穴と埋め方', '## これからの流れ', '## 数', '## まだ決まっていないこと']) expect(md).toContain(head);
    expect(md).toContain('1. 取引先が請求書を PDF でメールに送ってくる');
    expect(md).toMatch(/^\| 順 \| 役と部署 \| 段 \| 道具 \| 時間 \| 頻度 \| 印 \|$/m);
    expect(md).toMatch(/^\| .*見比べる.* \| 新しい AI エージェント \|/m);
    expect(md).toMatch(/\| AI エージェントの結果を確かめて承認する \| 新しい \|.*\| 人が承認する \|$/m);
    expect(md.match(/\| まだ決めていません \|/g)).toHaveLength(3);
    expect(md).toContain('時間が分からない段が');
    expect(md).toContain('流れ図を、決める人がまだ確かめていません。');
    await fs.writeFile(path.join(UX_SHOTS, 'workflow-summary.md'), md);

    // 印刷: まとめだけを出す。図は A4 横の幅に入り、段の名前が読める大きさ
    await page.emulateMedia({ media: 'print', colorScheme: 'light' });
    await expect(page.locator('#studio-root')).toBeHidden();
    await expect(summary.getByRole('button', { name: '印刷して PDF にする' })).toBeHidden();
    for (const [name, section] of [['now', nowMap], ['next', nextMap]]) {
      const map = section.locator('.wf-summary-map');
      expect((await map.boundingBox()).width).toBeLessThanOrEqual(PRINT_WIDTH + 1);
      // 紙の上で、段の名前が 8 px(およそ 6 ポイント)より小さくならない。段の全部の文は、図の下の表にもある
      for (const canvas of await section.locator('.wf-canvas').all()) expect(await printedTitleSize(canvas)).toBeGreaterThanOrEqual(8);
      await map.screenshot({ path: path.join(UX_SHOTS, `workflow-summary-print-${name}.png`) });
    }
    const pdf = await page.pdf({ path: path.join(UX_SHOTS, 'workflow-summary.pdf'), preferCSSPageSize: true, printBackground: true });
    const text = pdf.toString('latin1');
    const pages = [...text.matchAll(/\/Type\s*\/Page(?!s)/g)].length;
    // 表紙と要点、今の流れ、穴、これからの流れ、数。図ごとに 1 枚を使うので 5 枚以上
    expect(pages).toBeGreaterThanOrEqual(5);
    const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text);
    expect(Number(box[1])).toBeGreaterThan(Number(box[2]));
    expect(Math.round(Number(box[1]))).toBe(842);
    await page.emulateMedia({ media: 'screen' });

    // Esc で直す画面に戻る
    await page.keyboard.press('Escape');
    await expect(summary).toBeHidden();
    await expect(view).toBeVisible();
    await expect(view.getByRole('button', { name: 'まとめを書き出す', exact: true })).toBeFocused();
  } finally {
    await studio.stop();
  }
});
