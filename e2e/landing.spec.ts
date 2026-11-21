import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_URL,
  ADMIN_USER_2,
  CANDIDATE_URL,
  DEMO_PASSWORD,
  NO_WEBGL,
  DESIGNER_USER,
  NON_LATIN_DIGITS,
} from './env';

async function signIn(page: Page, user: string, audience: 'candidate' | 'admin') {
  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByTestId(`audience-${audience}`).click();
  await page.getByLabel('Username').fill(user);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('landing page (CR-02) and sign-in', () => {
  test('hero: wordmark, register button, log-in link, sections and no Persian digits', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/`);
    await expect(page.getByTestId('landing')).toBeVisible();
    await expect(page).toHaveTitle(/Exam Abad — IMAT mock exams online/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Exam Abad');
    await expect(page.getByRole('link', { name: /Register now/ }).first()).toHaveAttribute(
      'href',
      '/register',
    );
    await expect(page.getByRole('link', { name: 'Log in' }).first()).toHaveAttribute(
      'href',
      '/login',
    );
    for (const id of ['how', 'exam-room', 'results', 'features', 'pricing', 'faq']) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    expect(await page.locator('body').innerText()).not.toMatch(NON_LATIN_DIGITS);
  });

  test('nav anchors scroll to their sections; the FAQ toggles', async ({ page }) => {
    await page.goto(`${CANDIDATE_URL}/`);
    await page.getByRole('link', { name: 'Pricing' }).first().click();
    await expect(page).toHaveURL(/#pricing$/);
    await expect(page.locator('#pricing')).toBeInViewport();
    const q = page.locator('#faq button[aria-expanded]').first();
    await q.scrollIntoViewIfNeeded();
    const before = await q.getAttribute('aria-expanded');
    await q.click();
    await expect(q).not.toHaveAttribute('aria-expanded', before ?? '');
  });

  test('the bar that appears on scroll sits inside the window and keeps the Register button visible', async ({
    browser,
  }) => {
    for (const width of [1440, 1024, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await ctx.newPage();
      await page.addInitScript(NO_WEBGL);
      await page.goto(CANDIDATE_URL + '/');
      await expect(page.locator('#faq')).toHaveCount(1); // the page is built (it loads on demand)
      await page.evaluate(() => window.scrollTo(0, 1400));
      const bar = page.getByRole('navigation', { name: 'Sticky' });
      await expect(bar).toBeVisible();
      const register = bar.getByRole('link', { name: /Register/ });
      await expect(register).toBeVisible();
      await expect(async () => {
        const box = (await register.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }).toPass({ timeout: 4000 });
      await ctx.close();
    }
  });

  test('pricing shows the live plans from the registration settings', async ({ page }) => {
    await page.goto(`${CANDIDATE_URL}/`);
    const plans = page.getByTestId('landing-plans');
    await plans.scrollIntoViewIfNeeded();
    await expect(plans).toContainText('€');
  });

  test('candidate signs in from /login and lands on My Exams; "/" then shows My Exams', async ({
    page,
  }) => {
    await signIn(page, 'ali.ghasemi', 'candidate');
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
    await page.goto(`${CANDIDATE_URL}/`);
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
    await expect(page.getByTestId('landing')).toHaveCount(0);
  });

  test('staff sign in and land in the admin section', async ({ page }) => {
    await signIn(page, ADMIN_USER_2, 'admin');
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
    await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
  });

  test('sign out returns to the landing page; legal links work; protected pages need sign-in', async ({
    page,
  }) => {
    await signIn(page, DESIGNER_USER, 'admin');
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
    await page
      .getByRole('button', { name: /sign out/i })
      .first()
      .click();
    await expect(page.getByTestId('landing')).toBeVisible();

    await page
      .getByRole('link', { name: /Register now/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/register$/);
    await page.goBack();
    await page.getByRole('link', { name: 'Privacy' }).first().click();
    await expect(page).toHaveURL(/\/privacy$/);
    await page.goto(`${CANDIDATE_URL}/results`);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('reduced motion: every section is fully visible without animation', async ({ browser }) => {
    const ctx = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 800 },
    });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/`);
    await page.locator('#faq').scrollIntoViewIfNeeded();
    await expect(page.locator('#faq h2').first()).toBeVisible();
    await expect(page.locator('#pricing')).toBeVisible();
    await ctx.close();
  });
});
