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
    const logo = page.locator('header img[src="/assets/logo.png"]').first();
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await page.goto(`${CANDIDATE_URL}/login`);
    expect(
      await page
        .locator('img[src="/assets/logo.png"]')
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    ).toBeGreaterThan(0);
    await anon.close();

    for (const [state, url] of [
      [CANDIDATE_STATE, `${CANDIDATE_URL}/`],
      [ADMIN_STATE, `${ADMIN_URL}/`],
    ] as const) {
      const ctx = await browser.newContext({ storageState: state });
      const p = await ctx.newPage();
      await p.goto(url);
      await expect(p.getByText('Exam Abad').first()).toBeVisible();
      await expect(p.locator('img[src="/assets/logo.png"]').first()).toBeVisible();
      await ctx.close();
    }
  });
});
