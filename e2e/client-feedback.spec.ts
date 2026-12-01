import { expect, test } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL } from './env';

/** Client feedback (Nov 2026): the team edits the public site from the admin panel, with no developer. */
test.use({ storageState: ADMIN_STATE });

// what a fresh installation has
const empty = {
  telegramUrl: 'https://t.me/examabadsupport',
  email: '',
  instagramUrl: '',
  telegramChannelUrl: '',
};

async function setSettings(contact: object, flags: object) {
  const { ctx } = await apiContext(ADMIN_URL, ADMIN_STATE);
  const r = await ctx.put('/api/v1/admin/site/settings', { data: { contact, flags } });
  expect(r.ok()).toBe(true);
  await ctx.dispose();
}

test.afterAll(async () => {
  await setSettings(empty, { persianUi: true, showPrices: false });
});

test('the admin edits a text and the Telegram link; visitors see both', async ({
  page,
  browser,
}) => {
  const note = `A new line under the pricing text (${Date.now().toString(36)}).`;
  await page.goto(`${ADMIN_URL}/site`);
  const original = await page.getByTestId('content-pricing-payNote').inputValue();
  await page.getByTestId('contact-telegramUrl').fill('https://t.me/exam_abad_admin');
  await page.getByTestId('save-site-settings').click();
  await expect(page.getByText(/Saved\./).first()).toBeVisible();
  await page.getByTestId('content-pricing-payNote').fill(note);
  await page.getByTestId('save-site-content').click();
  await expect(page.getByText(/Saved\./).first()).toBeVisible();

  const visitor = await browser.newContext({ storageState: undefined });
  const p = await visitor.newPage();
  await expect(async () => {
    await p.goto(`${CANDIDATE_URL}/`);
    await expect(p.getByTestId('pay-note')).toHaveText(note, { timeout: 2000 });
  }).toPass({ timeout: 40_000 });
  await expect(p.getByTestId('pricing-contact')).toHaveAttribute(
    'href',
    'https://t.me/exam_abad_admin',
  );
  await expect(p.getByRole('link', { name: /Get an account/ }).first()).toHaveAttribute(
    'href',
    'https://t.me/exam_abad_admin',
  );
  await visitor.close();

  // put the original line back
  await page.getByTestId('content-pricing-payNote').fill(original);
  await page.getByTestId('save-site-content').click();
  await expect(page.getByText(/Saved\./).first()).toBeVisible();
});

test('EN | فا switches the page both ways; the team can switch Persian off', async ({
  browser,
}) => {
  const visitor = await browser.newContext({ storageState: undefined });
  const p = await visitor.newPage();
  await setSettings(empty, { persianUi: false, showPrices: false });
  await expect(async () => {
    await p.goto(`${CANDIDATE_URL}/login`);
    await expect(p.getByTestId('sign-in-form')).toBeVisible({ timeout: 2000 });
    await expect(p.getByTestId('lang-switch')).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: 40_000 });

  await setSettings(empty, { persianUi: true, showPrices: false });
  await expect(async () => {
    await p.reload();
    await expect(p.getByTestId('lang-switch')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 40_000 });
  await p.getByTestId('lang-fa').click();
  await expect(p.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(p.locator('body')).toHaveCSS('direction', 'rtl');
  await expect(p.getByRole('button', { name: 'ورود' })).toBeVisible();
  await p.goto(`${CANDIDATE_URL}/`);
  await expect(p.getByTestId('pricing-contact')).toHaveText('پیام در تلگرام');
  await expect(p.getByTestId('hero-cta')).toHaveText('دریافت حساب');
  await expect(p.getByRole('link', { name: 'روند کار' }).first()).toBeAttached();
  await p.getByTestId('lang-en').first().click();
  await expect(p.locator('html')).toHaveAttribute('dir', 'ltr');
  await visitor.close();
});

test('the subject strip moves at a constant speed in one direction', async ({ browser }) => {
  const ctx = await browser.newContext({
    storageState: undefined,
    reducedMotion: 'no-preference',
  });
  const p = await ctx.newPage();
  await p.goto(`${CANDIDATE_URL}/`);
  const track = p.locator('.ea-marquee-track');
  await expect(track).toBeAttached();
  // (Playwright waits for a "stable" element before scrolling to it; a moving strip never is)
  await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const x = () =>
    track.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41 as number);
  const a = await x();
  await p.waitForTimeout(600);
  const b = await x();
  await p.mouse.wheel(0, -500); // scrolling up must not turn it round
  await p.waitForTimeout(600);
  const c = await x();
  expect(b).toBeLessThan(a);
  expect(c).toBeLessThan(b);
  await ctx.close();
});
