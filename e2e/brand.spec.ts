import { expect, test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_STATE, CANDIDATE_URL } from './env';

const x = (el: Element) => (el as HTMLElement).style.transform;

test.describe('Exam Abad: logo, name and the walking potato', () => {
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

  test('the potato has legs and really walks; a click makes it hop and talk', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      reducedMotion: 'no-preference',
      viewport: { width: 1100, height: 700 },
    });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/login`);
    const potato = page.getByTestId('walking-potato');
    await expect(potato).toBeVisible();
    await expect(potato.locator('.potato-leg')).toHaveCount(2);
    expect(
      await potato.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth),
    ).toBeGreaterThan(0);

    // It walks: the position changes and the legs swing while it does.
    const start = await potato.evaluate(x);
    await expect.poll(() => potato.getAttribute('data-walking'), { timeout: 20_000 }).toBe('true');
    await expect.poll(() => potato.evaluate(x), { timeout: 20_000 }).not.toBe(start);
    expect(
      await potato.locator('.potato-leg-a').evaluate((e) => getComputedStyle(e).animationName),
    ).toBe('leg-swing');

    // Click on it (upper part, away from the page's own links): it hops and says something.
    // The sign-in card sits in the middle; wait until the potato is beside it, where there is no control to click.
    await expect
      .poll(
        async () => {
          const r = (await potato.boundingBox())!;
          return r.x + r.width < 300 || r.x > 800;
        },
        { timeout: 70_000, intervals: [250] },
      )
      .toBe(true);
    const b = (await potato.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + 6);
    await expect(potato.getByTestId('potato-saying')).toBeVisible();
    await expect(potato.getByTestId('potato-saying')).toBeHidden({ timeout: 6000 });
    await ctx.close();
  });

  test('reduced motion: the potato stands still', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/login`);
    const potato = page.getByTestId('walking-potato');
    await expect(potato).toBeVisible();
    const at = await potato.evaluate(x);
    await page.waitForTimeout(2500);
    expect(await potato.evaluate(x)).toBe(at);
    expect(await potato.getAttribute('data-walking')).toBe('false');
    await ctx.close();
  });

  test('it never takes a click from a button, and it can be switched off in the profile', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      storageState: CANDIDATE_STATE,
      reducedMotion: 'reduce',
    });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/profile`);
    await expect(page.getByTestId('walking-potato')).toBeVisible();
    // The potato layer lets every click through to the page.
    expect(
      await page.getByTestId('walking-potato').evaluate((e) => getComputedStyle(e).pointerEvents),
    ).toBe('none');

    await page.getByTestId('potato-toggle').uncheck();
    await expect(page.getByTestId('walking-potato')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('potato-toggle')).not.toBeChecked();
    await expect(page.getByTestId('walking-potato')).toHaveCount(0);
    await page.getByTestId('potato-toggle').check();
    await expect(page.getByTestId('walking-potato')).toBeVisible();
    await ctx.close();
  });
});
