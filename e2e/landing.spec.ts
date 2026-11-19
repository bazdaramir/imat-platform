import { expect, test } from '@playwright/test';
import {
  ADMIN_URL,
  ADMIN_USER_2,
  CANDIDATE_URL,
  DEMO_PASSWORD,
  DESIGNER_USER,
  NON_LATIN_DIGITS,
} from './env';

test.describe('front page with the single sign-in', () => {
  test('visitors see the landing page; candidate and staff sign in from the same box', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/`);
    await expect(page.getByTestId('landing')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Practise the IMAT');
    await expect(page.getByTestId('landing-signin')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(NON_LATIN_DIGITS);

    // A wrong password stays on the page with an error.
    await page.getByTestId('landing-signin').getByLabel('Username').fill('ali.ghasemi');
    await page.getByTestId('landing-signin').getByLabel('Password').fill('wrong-password');
    await page.getByTestId('landing-signin').getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('login-error')).toBeVisible();

    // Candidate → exam section, on the same URL.
    await page.getByTestId('landing-signin').getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByTestId('landing-signin').getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
    await expect(page.getByTestId('landing')).toHaveCount(0);
  });

  test('staff sign in from the landing page and land in the admin section', async ({ page }) => {
    await page.goto(`${CANDIDATE_URL}/`);
    const box = page.getByTestId('landing-signin');
    await box.getByTestId('audience-admin').click();
    await box.getByLabel('Username').fill(ADMIN_USER_2);
    await box.getByLabel('Password').fill(DEMO_PASSWORD);
    await box.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
    await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
  });

  test('sign out returns to the landing page; sign-up and legal links work; protected pages still need sign-in', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/login`);
    await page.getByTestId('audience-admin').click();
    await page.getByLabel('Username').fill(DESIGNER_USER);
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
    await page
      .getByRole('button', { name: /sign out/i })
      .first()
      .click();
    await expect(page.getByTestId('landing')).toBeVisible();

    await page.getByTestId('landing-register').first().click();
    await expect(page).toHaveURL(/\/register$/);
    await page.goBack();
    await page.getByRole('link', { name: 'Privacy' }).first().click();
    await expect(page).toHaveURL(/\/privacy$/);

    await page.goto(`${CANDIDATE_URL}/results`);
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('motion', () => {
  test('boxes and text glide in as they come into view; reduced motion shows everything at once', async ({
    browser,
  }) => {
    const opacity = (el: Element) => Number(getComputedStyle(el).opacity);

    // With motion: a card far below the fold starts hidden and appears once scrolled to.
    const ctx = await browser.newContext({
      reducedMotion: 'no-preference',
      viewport: { width: 1280, height: 800 },
    });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/`);
    const card = page.locator('#faq .reveal').first();
    await expect.poll(() => card.evaluate(opacity)).toBe(0);
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.evaluate(opacity), { timeout: 5000 }).toBe(1);
    // The hero plays its entrance on load, the sign-in box included.
    await expect(page.getByTestId('landing-signin')).toBeVisible();
    await ctx.close();

    // Reduced motion: nothing waits to be revealed.
    const calm = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
    });
    const p2 = await calm.newPage();
    await p2.goto(`${CANDIDATE_URL}/`);
    const c2 = p2.locator('#faq .reveal').first();
    await expect.poll(() => c2.evaluate(opacity)).toBe(1);
    await calm.close();
  });
});
