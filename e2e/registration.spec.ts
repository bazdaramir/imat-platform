import { expect, test, type Page } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL, DEMO_PASSWORD, NON_LATIN_DIGITS } from './env';
import { makePng } from './png';

const run = Date.now().toString(36);
const rnd = (n: number) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0');

/** A valid Iranian national code (random 9 digits + check digit). */
function nationalCode(): string {
  const base = rnd(9);
  const sum = [...base].reduce((a, d, i) => a + Number(d) * (10 - i), 0);
  const r = sum % 11;
  return base + (r < 2 ? r : 11 - r);
}

const username = `e2e.reg.${run}`;
const phone = `09${rnd(9)}`;
const nid = nationalCode();
const planTitle = `E2E plan ${run}`;
const universityName = `E2E University ${run}`;

test.describe.serial('self-registration and card-to-card payment (CR1)', () => {
  test.beforeAll(async () => {
    const { ctx } = await apiContext(ADMIN_URL, ADMIN_STATE);
    const post = async (url: string, data: unknown, method: 'post' | 'put' = 'post') => {
      const r = await ctx[method](url, { data });
      expect(r.ok(), `${url} → ${r.status()}`).toBe(true);
      return r.json();
    };
    await post(
      '/api/v1/admin/settings/registration',
      {
        enabled: true,
        cardNumber: '6037991234567890',
        holderName: 'E2E Holder',
        iban: 'IR120170000000123456789012',
        manualInstructions: 'Pay in euro to our bank account and write your username.',
        terms: 'These are the E2E terms of use.\n\nBe fair.',
        privacy: 'This is the E2E privacy notice.',
        quoteMinutes: 30,
        roundingIrr: 10000,
        rateKind: 'SELL',
        pinManualRate: true, // the test needs the fixed rate below, not the live one
      },
      'put',
    );
    await post('/api/v1/admin/rates/manual', { rateIrr: 700_123 });
    const tag = await post('/api/v1/admin/tags', { name: `E2E intake ${run}` });
    await post('/api/v1/admin/plans', {
      title: planTitle,
      priceEur: 30,
      grantsTagIds: [tag.id],
      active: true,
      sortOrder: 0,
    });
    await post('/api/v1/admin/universities', {
      name: universityName,
      country: 'Italy',
      active: true,
      sortOrder: 0,
    });
  });

  // Online sign-up is closed by default (client decision): put it back when these tests are done.
  test.afterAll(async () => {
    const { ctx } = await apiContext(ADMIN_URL, ADMIN_STATE);
    const current = await (await ctx.get('/api/v1/admin/settings/registration')).json();
    await ctx.put('/api/v1/admin/settings/registration', {
      data: { ...current, enabled: false, pinManualRate: false },
    });
    await ctx.dispose();
  });

  test('the sign-in page offers sign-up; the form checks names live, the privacy notice is public', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/login`);
    await page.getByTestId('create-account').click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByTestId('register-form')).toBeVisible();
    await page.getByTestId('reg-username').fill('sara.ahmadi'); // a demo account
    await expect(page.getByTestId('avail-taken')).toBeVisible();
    await page.getByTestId('reg-username').fill(`free.${run}`);
    await expect(page.getByTestId('avail-free')).toBeVisible();
    await page
      .getByRole('link', { name: 'privacy notice' })
      .first()
      .evaluate((a) => a.removeAttribute('target'));
    await page.getByRole('link', { name: 'privacy notice' }).first().click();
    await expect(page.getByTestId('legal-privacy')).toContainText('E2E privacy notice');
    await page.goto(`${CANDIDATE_URL}/terms`);
    await expect(page.getByTestId('legal-terms')).toContainText('E2E terms of use');
  });

  test('register → pay screen in Toman → send proof with receipt → wait for review', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto(`${CANDIDATE_URL}/register`);
    await page.getByLabel('First name').fill('Eli');
    await page.getByLabel('Last name').fill('Registrant');
    await page
      .getByLabel('Phone number')
      .fill(phone.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!)); // Persian digits are normalized
    await page.getByTestId('national-id').fill(nid);
    await expect(page.getByTestId('avail-free').first()).toBeVisible();
    await page.getByTestId('university').selectOption({ label: universityName });
    await page.getByTestId('reg-username').fill(username);
    await page.getByTestId('reg-password').fill('Passw0rd!Reg');
    await page.getByTestId('reg-confirm').fill('Passw0rd!Reg');
    await page.getByTestId('reg-plan').selectOption({ label: `${planTitle} — €30.00` });
    await page.getByTestId('accept-terms').check();
    await page.getByTestId('reg-submit').click();

    await expect(page).toHaveURL(/\/registration$/, { timeout: 60_000 });
    // 30 € × 700,123 → 21,003,690 IRR → rounded up to 2,101,000 Toman; Latin digits only.
    await expect(page.getByTestId('pay-amount')).toHaveText('2,101,000 Toman');
    await expect(page.getByTestId('pay-card-number')).toContainText('6037 9912 3456 7890');
    await expect(page.getByTestId('quote-countdown')).toContainText(/^\s*(29|30):\d\d$/);
    expect(await page.locator('body').innerText()).not.toMatch(NON_LATIN_DIGITS);

    await page.getByTestId('proof-last4').fill('4321');
    await page.getByTestId('proof-ref').fill(`TRK-${run}`);
    await page
      .getByTestId('proof-file')
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: makePng(200, 120) });
    await page.getByTestId('proof-submit').click();
    await expect(page.getByTestId('status-submitted')).toBeVisible();
    await expect(page.getByTestId('status-submitted')).toContainText(`TRK-${run}`);

    // A pending account cannot reach the exam area.
    await page.goto(`${CANDIDATE_URL}/`);
    await expect(page).toHaveURL(/\/registration$/);
  });

  test('admin reviews the payment: duplicate-free, receipt visible, masked ID, approve', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/registration`);
    const row = page.getByTestId('payment-row').filter({ hasText: username });
    await expect(row).toContainText('2,101,000 Toman');
    await row.click();
    const d = page.getByTestId('payment-detail');
    await expect(d).toContainText(`TRK-${run}`);
    await expect(d).toContainText(universityName);
    await expect(d).toContainText(`******${nid.slice(-4)}`);
    await expect(d).not.toContainText(nid);
    await expect(page.getByTestId('receipt-image')).toBeVisible();
    await expect
      .poll(() =>
        page.getByTestId('receipt-image').evaluate((i: HTMLImageElement) => i.naturalWidth),
      )
      .toBeGreaterThan(0);
    await page.getByTestId('approve-payment').click();
    await expect(page.getByTestId('payment-detail')).toHaveCount(0);

    // The user page shows the ID masked; revealing is a deliberate click.
    await page.goto(`${ADMIN_URL}/users?q=${username}`);
    await page.getByText('Eli Registrant').first().click();
    await expect(page.getByTestId('national-id-value')).toHaveText(`******${nid.slice(-4)}`);
    await page.getByTestId('reveal-national-id').click();
    await expect(page.getByTestId('national-id-value')).toHaveText(nid);
    await ctx.close();
  });

  test('after approval the candidate lands in the exam area on their own', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`${CANDIDATE_URL}/login`);
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password').fill('Passw0rd!Reg');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible({ timeout: 30_000 });
    expect(DEMO_PASSWORD).toBeTruthy();
  });

  // inside the block: the sign-up page only exists while these tests keep online registration open
  test('registration page: Persian digits never appear and the layout fits a phone', async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${CANDIDATE_URL}/register`);
    await expect(page.getByTestId('register-form')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(NON_LATIN_DIGITS);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const file = info.outputPath('register-375.png');
    await page.screenshot({ path: file, fullPage: true });
    await info.attach('register-375', { path: file, contentType: 'image/png' });
  });
});

export type { Page };
