import fs from 'node:fs/promises';
import path from 'node:path';
import { chooseSample, expect, launchStudio, SAMPLES, test } from './studio.js';

// 業務の流れ図(ADR-0006 の前半、src/ui/app/workflow/)。実モデルは呼ばない。偽接続(STUDIO_AGENT=fake)で動かす。
// 架空の請求書の支払いのヒアリングから今の流れを描き、穴の埋め方を選び、これからの流れを作って並べ、確かめる

async function saved(home, id) {
  return JSON.parse(await fs.readFile(path.join(home, 'projects', id, '.studio', 'workflow-map.json'), 'utf8'));
}

test('架空のヒアリングから流れ図を描き、穴の埋め方を選んで、これからの流れを作り、並べて確かめる', async ({ page, home }) => {
  test.setTimeout(90_000);
  const studio = await launchStudio(home);
  try {
    await page.goto(studio.url);
    await page.locator('#project-menu-button').click();
    await chooseSample(page, SAMPLES.library);
    await page.getByRole('button', { name: '業務の流れ図', exact: true }).click();
    const view = page.getByRole('dialog', { name: '業務の流れ図' });
    await expect(view).toBeVisible();
    await expect(view.getByText('まだ流れ図がありません。')).toBeVisible();

    await view.getByRole('button', { name: /架空のヒアリングで試す/ }).click();
    await view.getByRole('button', { name: /請求書の支払い/ }).click();
    // 偽接続は、話に出た役の言葉で帯を作る
    for (const lane of ['取引先', '経理担当', '部長']) await expect(view.locator('.wf-lane-name', { hasText: lane })).toBeVisible();
    await expect(view.locator('.wf-step.has-gap')).toHaveCount(5);
    await expect(view.locator('.wf-step.is-guess')).toHaveCount(1);
    await expect(view.getByRole('contentinfo')).toContainText('穴 5(埋め方を決めていない 5)');

    // 穴の段を選び、AI の案を見て、人が埋め方を選ぶ
    await view.locator('.wf-step.has-gap', { hasText: '見比べる' }).click();
    await expect(view.locator('.wf-suggested')).toContainText('新しい AI エージェント');
    await view.getByLabel('新しい AI エージェント', { exact: true }).check();
    await expect(view.getByRole('contentinfo')).toContainText('埋め方を決めていない 4');
    await view.locator('.wf-step.has-gap', { hasText: '会計ソフト' }).click();
    await view.getByLabel('道具をつなぐ', { exact: true }).check();
    await expect(view.getByRole('contentinfo')).toContainText('埋め方を決めていない 3');

    await view.getByRole('button', { name: '埋め方からこれからの図を作る' }).click();
    await expect(view.getByRole('tab', { name: 'これからの流れ' })).toHaveAttribute('aria-selected', 'true');
    await expect(view.locator('.wf-lane-name', { hasText: 'AI エージェント' })).toBeVisible();
    // AI エージェントにした段の後には、人が承認する段がある(原則 11)
    await expect(view.locator('.wf-step.change-new', { hasText: 'AI エージェントの結果を確かめて承認する' })).toBeVisible();
    await expect(view.locator('.wf-step.change-changed')).toHaveCount(2);

    await view.getByRole('tab', { name: '並べて見る' }).click();
    await expect(view.getByRole('region', { name: '今の流れ', exact: true })).toBeVisible();
    await expect(view.getByRole('region', { name: 'これからの流れ', exact: true })).toBeVisible();

    await view.getByRole('button', { name: 'この流れで合っている' }).click();
    await expect(view.getByText('確かめた', { exact: true })).toBeVisible();
    const file = await saved(home, SAMPLES.library.id);
    expect(file.status).toBe('confirmed');
    expect(file.gaps.filter((gap) => gap.fill).map((gap) => gap.fill).sort()).toEqual(['agent', 'connect']);
    expect(file.future.lanes.map((lane) => lane.name)).toContain('AI エージェント');

    // Esc で閉じる。開き直すと、置いた図が出る
    await page.keyboard.press('Escape');
    await expect(view).toBeHidden();
    await page.getByRole('button', { name: '業務の流れ図', exact: true }).click();
    await expect(view.locator('.wf-step').first()).toBeVisible();
  } finally {
    await studio.stop();
  }
});
