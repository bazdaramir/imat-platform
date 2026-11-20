import { expect, test } from '@playwright/test';
import { CANDIDATE_STATE, CANDIDATE_URL, ADMIN_STATE, ADMIN_URL } from './env';

const theme = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.getAttribute('data-theme'));

test.describe('Light / Dark theme', () => {
  test('follows the system preference until the user chooses, and remembers the choice', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ colorScheme: 'dark' });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/`);
    expect(await theme(page)).toBe('dark');
    await page.getByTestId('theme-toggle').first().click();
    expect(await theme(page)).toBe('light');
    await page.reload();
    expect(await theme(page)).toBe('light'); // saved choice beats the system preference
    await ctx.close();
  });

  for (const [name, state, url] of [
    ['candidate', CANDIDATE_STATE, `${CANDIDATE_URL}/`],
    ['admin', ADMIN_STATE, `${ADMIN_URL}/`],
  ] as const) {
    test(`the ${name} area has the toggle and the dark page is actually dark`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ storageState: state, colorScheme: 'light' });
      const page = await ctx.newPage();
      await page.goto(url);
      expect(await theme(page)).toBe('light');
      await page.getByTestId('theme-toggle').first().click();
      expect(await theme(page)).toBe('dark');
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBe('rgb(13, 11, 7)');
      await ctx.close();
    });
  }
});
