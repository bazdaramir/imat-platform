import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL, DEMO_PASSWORD } from './env';

/** Launch: the Super Admin has full control of the candidates' accounts, passwords and results. */
test.use({ storageState: ADMIN_STATE });

let admin: APIRequestContext;
test.beforeAll(async () => {
  ({ ctx: admin } = await apiContext(ADMIN_URL, ADMIN_STATE));
});
test.afterAll(async () => {
  await admin.dispose();
});

const run = Date.now().toString(36);

async function newCandidate(tag: string) {
  const username = `e2e.${tag}.${run}`;
  const r = await admin.post('/api/v1/admin/users', {
    data: {
      firstName: 'Acct',
      lastName: 'Control',
      phone: `+98912${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`,
      username,
      role: 'CANDIDATE',
      homeRegion: 'IR',
      password: 'Start-Password-1',
    },
  });
  expect(r.status()).toBe(201);
  return { id: (await r.json()).user.id as string, username };
}

async function canSignIn(
  browser: import('@playwright/test').Browser,
  username: string,
  password: string,
) {
  const ctx = await browser.newContext({ storageState: undefined });
  const page = await ctx.newPage();
  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const ok = await page
    .getByRole('heading', { name: /My Exams|Choose a new password|Change/i })
    .first()
    .waitFor({ timeout: 6000 })
    .then(
      () => true,
      () => false,
    );
  await ctx.close();
  return ok;
}

test.describe('admin: accounts, passwords, results', () => {
  test('create, choose a password, then delete; the person can no longer sign in', async ({
    page,
    browser,
  }) => {
    const u = await newCandidate('del');
    expect(await canSignIn(browser, u.username, 'Start-Password-1')).toBe(true);

    await page.goto(`${ADMIN_URL}/users/${u.id}`);
    await page.getByRole('button', { name: 'Reset password' }).click();
    await page.getByTestId('chosen-password').fill('Chosen-By-Admin-42');
    await page.getByRole('dialog').getByRole('button', { name: 'Reset password' }).click();
    await expect(page.getByText('Chosen-By-Admin-42')).toBeVisible(); // shown once to the admin
    await page.getByRole('button', { name: 'Close' }).last().click();
    expect(await canSignIn(browser, u.username, 'Start-Password-1')).toBe(false);
    expect(await canSignIn(browser, u.username, 'Chosen-By-Admin-42')).toBe(true);

    await page.getByTestId('delete-user').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
    await expect(page).toHaveURL(/\/users$/);
    expect(await canSignIn(browser, u.username, 'Chosen-By-Admin-42')).toBe(false);
    const gone = await admin.get(`/api/v1/admin/users/${u.id}`);
    expect(gone.status()).toBe(404);
  });

  test("a candidate's results and full report card are visible to the admin", async ({ page }) => {
    // The showcase data gives these candidates submitted exams.
    const list = await admin.get('/api/v1/admin/users?q=sara.ahmadi&role=CANDIDATE');
    const sara = (await list.json()).items.find(
      (x: { username: string }) => x.username === 'sara.ahmadi',
    );
    expect(sara).toBeTruthy();
    await page.goto(`${ADMIN_URL}/users/${sara.id}`);
    const card = page.getByTestId('user-results');
    await expect(card).toBeVisible();
    const link = card.getByRole('link', { name: 'Report card' }).first();
    await expect(link).toBeVisible();
    await link.click();
    await expect(page.getByTestId('admin-report-card')).toBeVisible();
    await expect(page.getByTestId('admin-report-card')).toContainText('Sections');
  });

  test('an unknown person or exam gives a clear not-found, and a candidate cannot read results of others', async ({
    browser,
  }) => {
    const missing = await admin.get(
      '/api/v1/admin/users/01a1f560-8f2f-73b0-9567-1d3279c9e749/results',
    );
    expect(missing.status()).toBe(404);
    const ctx = await browser.newContext({ storageState: undefined });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/login`);
    await page.getByLabel('Username').fill('sara.ahmadi');
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
    const status = await page.evaluate(
      async () =>
        (
          await fetch('/api/v1/admin/users/01a1f560-8f2f-73b0-9567-1d3279c9e749/results', {
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          })
        ).status,
    );
    expect(status).toBe(403);
    await ctx.close();
  });
});
