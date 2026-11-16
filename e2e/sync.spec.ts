import { expect, test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL } from './env';

test('Sync status page: a single-region server says so; the exam page has the "Two servers" card', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: ADMIN_STATE });
  const page = await ctx.newPage();
  await page.goto(`${ADMIN_URL}/sync`);
  await expect(page.getByTestId('sync-single')).toBeVisible();
  await expect(page.getByTestId('sync-run')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Sync status' })).toBeVisible();

  // Any published exam shows the regions card (no "copied" indicator without a peer).
  await page.goto(`${ADMIN_URL}/exams?status=OPEN`);
  const first = page.getByTestId('exam-row').first();
  await first.click();
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('regions-card')).toBeVisible();
  await expect(page.getByTestId('synced-yes')).toHaveCount(0);
  await expect(page.getByTestId('synced-no')).toHaveCount(0);
  await ctx.close();
});
