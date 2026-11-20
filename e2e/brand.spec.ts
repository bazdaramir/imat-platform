import { expect, test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_STATE, CANDIDATE_URL } from './env';

test.describe('Exam Abad: logo and name', () => {
  test('the logo image and the name are on the front page, the sign-in page and both areas', async ({
    browser,
  }) => {
    const anon = await browser.newContext();
    const page = await anon.newPage();
    await page.goto(`${CANDIDATE_URL}/`);
    await expect(page.getByTestId('landing').getByText('Exam Abad').first()).toBeVisible();
    await expect(page.getByTestId('ea-logo').first()).toBeVisible();
    await page.goto(`${CANDIDATE_URL}/login`);
    await expect(page.getByTestId('ea-logo').first()).toBeVisible();
    await anon.close();

    for (const [state, url] of [
      [CANDIDATE_STATE, `${CANDIDATE_URL}/`],
      [ADMIN_STATE, `${ADMIN_URL}/`],
    ] as const) {
      const ctx = await browser.newContext({ storageState: state });
      const p = await ctx.newPage();
      await p.goto(url);
      await expect(p.getByText('Exam Abad').first()).toBeVisible();
      await expect(p.getByTestId('ea-logo').first()).toBeVisible();
      await ctx.close();
    }
  });
});
