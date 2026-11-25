import { expect, test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL } from './env';

/** Launch: the payment review is explained on the page, and the euro-rate card says which rate is in use. */
test.use({ storageState: ADMIN_STATE });

test('the payments tab explains how to review a receipt (and the explanation can be hidden)', async ({
  page,
}) => {
  await page.goto(`${ADMIN_URL}/registration`);
  const help = page.getByTestId('payment-help');
  await expect(help).toBeVisible();
  await expect(help).toContainText('Approve');
  await expect(help).toContainText('Reject');
  await help.getByRole('button', { name: 'Hide' }).click();
  await expect(help).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('payment-help')).toHaveCount(0); // remembered
  await page.getByRole('button', { name: /How does payment review work/ }).click();
  await expect(page.getByTestId('payment-help')).toBeVisible();
});

test('the euro-rate card says whether the live rate, the last received rate or a forced manual rate is used', async ({
  page,
}) => {
  await page.goto(`${ADMIN_URL}/registration?tab=rates`);
  await expect(page.getByTestId('rate-current')).toBeVisible();
  const notes = page.locator(
    '[data-testid="rate-live-note"], [data-testid="rate-stale-note"], [data-testid="rate-pinned-note"]',
  );
  await expect(notes.first()).toBeVisible();
});
