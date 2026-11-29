import { expect, test, type Browser, type Page } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_STATE, CANDIDATE_URL, NO_WEBGL } from './env';

const logo = (page: Page) => page.getByTestId('ea-logo').first();

async function open(page: Page, path = '/') {
  await page.addInitScript(NO_WEBGL);
  await page.goto(`${CANDIDATE_URL}${path}`);
  await expect(logo(page)).toBeVisible();
  await page.waitForTimeout(1500); // the provider's key listeners are attached after hydration
}

/** Put the Super Admin switch in a known state through the real Settings page (no hand-made API calls). */
async function setEggs(browser: Browser, on: boolean) {
  const ctx = await browser.newContext({ storageState: ADMIN_STATE });
  const p = await ctx.newPage();
  await p.goto(`${ADMIN_URL}/settings`);
  const sw = p.getByTestId('easter-eggs-switch');
  await expect(sw).toBeEnabled();
  if ((await sw.isChecked()) !== on) {
    await sw.click();
    await expect(sw).toBeChecked({ checked: on });
  }
  await ctx.close();
}

const KONAMI = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
];

test.describe('logo easter eggs (CR-02 §3)', () => {
  // The suite default is reduced motion; the eggs run for real only with motion on.
  test.use({ reducedMotion: 'no-preference' });
  test.beforeAll(async ({ browser }) => setEggs(browser, true));

  test('E1: hovering the logo makes the potato rise with a greeting (no running); the cooldown stops a restart', async ({
    page,
  }) => {
    await open(page);
    const peek = page.getByTestId('ea-peek');
    await expect(async () => {
      await page.mouse.move(600, 500);
      await logo(page).hover();
      await expect(peek).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 12000 });
    await expect(peek).toContainText('Exam Abad potato');
    await expect(page.getByTestId('ea-runner')).toHaveCount(0);
    // Gone after about six seconds.
    await expect(peek).toHaveCount(0, { timeout: 10000 });
    // A hover during the cooldown does nothing; after it, a normal tip appears.
    await page.mouse.move(600, 500);
    await logo(page).hover();
    await expect(peek).toHaveCount(0);
    await page.waitForTimeout(3600);
    await page.mouse.move(600, 500);
    await logo(page).hover();
    await expect(peek).toBeVisible();
    await expect(peek).not.toContainText('Exam Abad potato');
  });

  test('E2: five quick clicks toss the caps and the URL does not change', async ({ page }) => {
    await open(page);
    for (let i = 0; i < 5; i++) await logo(page).click({ delay: 20 });
    await expect(page.getByTestId('ea-cap-toss')).toBeVisible();
    await expect(page).toHaveURL(`${CANDIDATE_URL}/`);
    await expect(page.getByTestId('ea-cap-toss')).toHaveCount(0, { timeout: 9000 });
  });

  test('E3: typing "potato" shows the peeking potato; typing in a field does not', async ({
    page,
  }) => {
    await open(page);
    await page.keyboard.type('potato');
    await expect(page.getByTestId('ea-peek')).toBeVisible();
    await page.getByRole('button', { name: 'Hide the potato' }).click();
    await expect(page.getByTestId('ea-peek')).toHaveCount(0);

    await page.goto(`${CANDIDATE_URL}/login`);
    await expect(page.getByLabel('Username')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.getByLabel('Username').pressSequentially('potato');
    await expect(page.getByTestId('ea-peek')).toHaveCount(0);
  });

  test('E4: the Konami code starts a stampede of at least ten potatoes', async ({ page }) => {
    await open(page);
    for (const k of KONAMI) await page.keyboard.press(k);
    await expect
      .poll(() => page.getByTestId('ea-runner').count(), { timeout: 5000 })
      .toBeGreaterThanOrEqual(10);
  });

  test('reduced motion: hovering the logo shows the calm peek, never a runner', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await open(page);
    await logo(page).hover();
    await expect(page.getByTestId('ea-peek')).toBeVisible();
    await expect(page.getByTestId('ea-runner')).toHaveCount(0);
    await ctx.close();
  });

  test('disabled on the sign-up page and in the exam room', async ({ page, browser }) => {
    // closed sign-up would lead away to pricing; the "use the other site" notice stays on the page
    await page.route('**/api/v1/public/registration', (route) =>
      route.fulfill({ json: { open: false, reason: 'OTHER_REGION', peerUrl: null, plans: [] } }),
    );
    await page.goto(`${CANDIDATE_URL}/register`);
    await page.waitForTimeout(1500);
    await page.keyboard.type('potato');
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.waitForTimeout(600);
    await expect(page.getByTestId('ea-runner')).toHaveCount(0);
    await expect(page.getByTestId('ea-peek')).toHaveCount(0);

    const ctx = await browser.newContext({ storageState: CANDIDATE_STATE });
    const p = await ctx.newPage();
    await p.goto(`${CANDIDATE_URL}/exams/00000000-0000-0000-0000-000000000000/room`);
    await p.waitForTimeout(1500);
    await p.keyboard.type('potato');
    for (const k of KONAMI) await p.keyboard.press(k);
    await p.waitForTimeout(600);
    await expect(p.getByTestId('ea-runner')).toHaveCount(0);
    await expect(p.getByTestId('ea-peek')).toHaveCount(0);
    await ctx.close();
  });

  test('the admin app has no easter eggs', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const p = await ctx.newPage();
    await p.goto(`${ADMIN_URL}/`);
    await expect(p.getByTestId('ea-logo').first()).toBeVisible();
    await p.waitForTimeout(1200);
    await p.getByTestId('ea-logo').first().hover();
    await p.keyboard.type('potato');
    await p.waitForTimeout(600);
    await expect(p.getByTestId('ea-runner')).toHaveCount(0);
    await expect(p.getByTestId('ea-peek')).toHaveCount(0);
    await ctx.close();
  });

  test('zero requests to other origins while the landing loads and every egg runs', async ({
    page,
  }) => {
    const foreign: string[] = [];
    const origin = new URL(CANDIDATE_URL).origin;
    page.on('request', (r) => {
      if (r.url().startsWith('data:') || r.url().startsWith('blob:')) return;
      if (new URL(r.url()).origin !== origin) foreign.push(r.url());
    });
    await open(page);
    await logo(page).hover();
    for (let i = 0; i < 5; i++) await logo(page).click({ delay: 10 });
    await page.keyboard.type('potato');
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.waitForTimeout(1500);
    expect(foreign).toEqual([]);
  });

  test('Super Admin can switch the eggs off from Settings', async ({ browser }) => {
    try {
      await setEggs(browser, false);
      const anon = await browser.newContext();
      const page = await anon.newPage();
      await open(page);
      await logo(page).hover();
      await page.keyboard.type('potato');
      await page.waitForTimeout(700);
      await expect(page.getByTestId('ea-runner')).toHaveCount(0);
      await expect(page.getByTestId('ea-peek')).toHaveCount(0);
      await anon.close();
    } finally {
      await setEggs(browser, true); // always restore the default for the other tests
    }
  });
});
