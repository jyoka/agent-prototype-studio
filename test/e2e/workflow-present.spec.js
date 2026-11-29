import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseSample, expect, launchStudio, SAMPLES, test } from './studio.js';

// 見せる(src/ui/app/workflow/Present.jsx)。お客さんに今とこれからの流れを、大きく、読むだけで見せる。
// 実モデルは呼ばない。偽接続(STUDIO_AGENT=fake)で、架空の請求書の支払いのヒアリングから図を作ってから見せる

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const UX_SHOTS = path.join(ROOT, 'test-results', 'ux');

async function saved(home, id) {
  return JSON.parse(await fs.readFile(path.join(home, 'projects', id, '.studio', 'workflow-map.json'), 'utf8'));
}

// 直すボタンと欄が 1 つもないこと
async function expectReadOnly(page, present) {
  for (const name of ['帯を足す', '段を足す', 'この流れで合っている', '聞き取りから描き直す', '埋め方からこれからの図を作り直す']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await expect(present.locator('input, textarea, select, [contenteditable="true"]')).toHaveCount(0);
  await expect(present.locator('.react-flow__controls')).toHaveCount(0);
  await expect(present.locator('.react-flow__node.draggable, .react-flow__node.selectable')).toHaveCount(0);
  // React Flow の出典の表示は消さない
  await expect(present.locator('.react-flow__attribution').first()).toBeVisible();
}

test('架空のヒアリングの流れ図を、キーで 4 つの場面を動かして見せ、Esc で直す画面に戻る', async ({ page, home }) => {
  test.setTimeout(120_000);
  await fs.mkdir(UX_SHOTS, { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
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
    await expect.poll(async () => (await saved(home, SAMPLES.library.id)).future?.steps.length ?? 0).toBeGreaterThan(0);
    const before = await saved(home, SAMPLES.library.id);

    await view.getByRole('button', { name: '見せる', exact: true }).click();
    const present = page.getByRole('dialog', { name: /業務の流れ: / });
    await expect(present).toBeVisible();
    await expect(view).toBeHidden();
    // 架空の題材だと、どの場面でも出す
    const fiction = present.getByRole('note');
    await expect(fiction).toContainText('架空の例');
    await expect(fiction).toContainText('架空の会社の請求書の支払い');
    await expectReadOnly(page, present);

    // 1. 今の流れ。推測の段には印がある。穴の印はまだ出さない
    await expect(present).toHaveAttribute('data-slide', 'current');
    await expect(present.getByRole('heading', { name: '今は、こう進んでいます' })).toBeVisible();
    await expect(present.locator('.wf-step.is-guess .wf-badge-guess')).toHaveCount(1);
    await expect(present.locator('.wf-step.has-gap')).toHaveCount(0);
    await expect(present.locator('.wf-step.is-dim')).toHaveCount(0);

    // 2. 穴。穴の段だけを目立たせ、選んだ埋め方を出す。選ばれていない AI の案は出さない
    await page.keyboard.press('ArrowRight');
    await expect(present).toHaveAttribute('data-slide', 'gaps');
    await expect(present.locator('.wf-step.has-gap')).toHaveCount(5);
    await expect(present.locator('.wf-step.has-gap.is-dim')).toHaveCount(0);
    await expect(present.locator('.wf-step.is-dim').first()).toBeVisible();
    const list = present.getByRole('list', { name: '穴と埋め方' });
    await expect(list.locator('li')).toHaveCount(5);
    await expect(list.locator('li', { hasText: '見比べる' })).toContainText('埋め方: 新しい AI エージェント');
    await expect(list.locator('li', { hasText: '会計ソフト' })).toContainText('埋め方: 道具をつなぐ');
    await expect(list.getByText('埋め方は、まだ決めていません。')).toHaveCount(3);
    await expect(present).not.toContainText('AI の案');
    await expect(present.getByText('埋め方を選ぶ')).toHaveCount(0);

    // 3. これからの流れ。変える段と新しい段を目立たせ、人が承認する段を見せる
    await page.keyboard.press(' ');
    await expect(present).toHaveAttribute('data-slide', 'future');
    await expect(present.locator('.wf-step.change-changed')).toHaveCount(2);
    const approval = present.locator('.wf-step.is-approval', { hasText: 'AI エージェントの結果を確かめて承認する' });
    await expect(approval).toBeVisible();
    await expect(approval.locator('.wf-badge-approval')).toHaveText('人が承認する');
    await expect(present.locator('.wf-step.change-changed.is-dim, .wf-step.change-new.is-dim')).toHaveCount(0);

    // 4. 並べて見る。数と、測っていない時間
    await page.keyboard.press('ArrowRight');
    await expect(present).toHaveAttribute('data-slide', 'compare');
    const numbers = present.getByRole('table', { name: '今とこれからの数' });
    for (const label of ['段', '手のつなぎ', '分かっている時間', '時間が分からない段']) await expect(numbers.getByRole('rowheader', { name: label, exact: true })).toBeVisible();
    await expect(present.getByText(/時間が分からない段が \d+ あります。その段の時間は、まだ測っていないので足していません。/).first()).toBeVisible();
    await expect(present.getByRole('region', { name: '今の流れ', exact: true })).toBeVisible();
    await expect(present.getByRole('region', { name: 'これからの流れ', exact: true })).toBeVisible();
    // 端では止まる
    await page.keyboard.press('ArrowRight');
    await expect(present).toHaveAttribute('data-slide', 'compare');
    await expectReadOnly(page, present);

    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.screenshot({ path: path.join(UX_SHOTS, `workflow-present-compare-${theme}-1920.png`) });
    }
    await page.keyboard.press('ArrowLeft');
    await expect(present).toHaveAttribute('data-slide', 'future');
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.screenshot({ path: path.join(UX_SHOTS, `workflow-present-future-${theme}-1920.png`) });
    }
    await page.keyboard.press('ArrowLeft');
    await expect(present).toHaveAttribute('data-slide', 'gaps');
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.screenshot({ path: path.join(UX_SHOTS, `workflow-present-gaps-${theme}-1920.png`) });
    }
    // 小さい画面(1280x720)でも、場面の見出しと穴の一覧と架空の印が入る
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(present.getByRole('heading', { name: 'ここに穴があります' })).toBeInViewport();
    await expect(fiction).toBeInViewport();
    await expect(present.getByRole('button', { name: '直す画面に戻る' })).toBeInViewport();
    // 窓が小さくなったら、図を入れ直す(図の右端の段まで画面に入る)
    await expect(present.locator('.wf-step.is-guess')).toBeInViewport();
    await page.screenshot({ path: path.join(UX_SHOTS, 'workflow-present-gaps-light-1280.png') });

    // Esc で直す画面に戻る。見せる間に図は変わらない
    await page.keyboard.press('Escape');
    await expect(present).toBeHidden();
    await expect(view).toBeVisible();
    await expect(view.getByRole('button', { name: '見せる', exact: true })).toBeFocused();
    const after = await saved(home, SAMPLES.library.id);
    expect(after.rev).toBe(before.rev);
    expect(after.current).toEqual(before.current);
    expect(after.future).toEqual(before.future);
  } finally {
    await page.emulateMedia({ colorScheme: 'light' });
    await studio.stop();
  }
});
