import { expect, test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL } from './env';

const title = `E2E modes ${Date.now().toString(36)}`;

test('exam types and release rules: pick a preset, adjust, save, and it sticks (CR4)', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ storageState: ADMIN_STATE });
  const page = await ctx.newPage();
  await page.goto(`${ADMIN_URL}/exams`);
  await page.getByTestId('new-exam').click();
  await page.getByTestId('mode-blank').click();
  await page.getByTestId('preset-select').selectOption({ label: 'Instant report card' });
  await page.getByTestId('exam-title').fill(title);
  await page.getByTestId('create-exam').click();
  await expect(page).toHaveURL(/\/admin\/exams\/[0-9a-f-]{36}$/);

  await page.getByTestId('tab-settings').click();
  const card = page.getByTestId('mode-card');
  await expect(page.getByTestId('results-release-mode')).toHaveValue('INSTANT_AFTER_SUBMIT');
  await expect(page.getByTestId('preset-apply')).toHaveValue('INSTANT_REPORT');
  // Instant results cannot be ranked: the switch is off and disabled, and there is no release-time field.
  await expect(page.getByTestId('ranking-enabled')).toBeDisabled();
  await expect(page.getByTestId('ranking-enabled')).not.toBeChecked();
  await expect(page.getByTestId('results-release')).toHaveCount(0);

  // Switch to a scheduled release: the release time appears and ranking can be switched on.
  await page.getByTestId('results-release-mode').selectOption('AT_SCHEDULED_TIME');
  await expect(page.getByTestId('results-release')).toBeVisible();
  await expect(page.getByTestId('preset-apply')).toHaveValue(''); // now "Custom"
  await page.getByTestId('ranking-enabled').check();
  await page.getByTestId('answer-key-mode').selectOption('AFTER_WINDOW_END');
  await card.getByLabel('Navigation').selectOption('FORWARD_ONLY');
  await card.getByLabel('Shuffle the order of options (per candidate)').check();
  await page.getByTestId('save-settings').click();
  await expect(page.getByTestId('save-settings')).toHaveCount(0);

  await page.reload();
  await page.getByTestId('tab-settings').click();
  await expect(page.getByTestId('results-release-mode')).toHaveValue('AT_SCHEDULED_TIME');
  await expect(page.getByTestId('answer-key-mode')).toHaveValue('AFTER_WINDOW_END');
  await expect(page.getByTestId('ranking-enabled')).toBeChecked();
  await expect(card.getByLabel('Navigation')).toHaveValue('FORWARD_ONLY');
  await expect(card.getByLabel('Shuffle the order of options (per candidate)')).toBeChecked();

  // Applying a preset fills everything in again (and can still be changed afterwards).
  await page.getByTestId('preset-apply').selectOption('MAIN');
  await expect(page.getByTestId('results-release-mode')).toHaveValue('AT_SCHEDULED_TIME');
  await expect(page.getByTestId('answer-key-mode')).toHaveValue('WITH_RESULTS');
  await ctx.close();
});
