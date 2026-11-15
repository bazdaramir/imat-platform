import { expect, request, test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL, DEMO_PASSWORD, DESIGNER_STATE } from './env';

test('acceptance 5: a candidate cannot sign in to the admin panel', async ({ page }) => {
  await page.goto(`${ADMIN_URL}/login`);
  await page.getByLabel('Username').fill('cand2');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('login-error')).toContainText('cannot sign in to the admin panel');
  await expect(page).toHaveURL(/\/login$/);
});

test('acceptance 5: staff cannot sign in to the candidate site', async ({ page }) => {
  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByLabel('Username').fill('designer');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('login-error')).toContainText('Staff accounts cannot sign in here');
});

test('acceptance 5: forced password change on first login', async ({ page }) => {
  const admin = await request.newContext({
    baseURL: ADMIN_URL,
    storageState: ADMIN_STATE,
    extraHTTPHeaders: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  const username = `e2e.${Date.now().toString(36)}`;
  const created = await admin.post('/api/v1/admin/users', {
    data: {
      firstName: 'Forced',
      lastName: 'Change',
      phone: '09129998877',
      username,
      role: 'CANDIDATE',
      password: 'Initial123',
      mustChangePassword: true,
    },
  });
  expect(created.status()).toBe(201);
  await admin.dispose();

  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill('Initial123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/change-password$/);

  // Protected pages bounce back to the change-password screen.
  await page.goto(`${CANDIDATE_URL}/results`);
  await expect(page).toHaveURL(/\/change-password$/);

  await page.getByLabel('Current password').fill('Initial123');
  await page.getByLabel('New password', { exact: true }).fill('Changed12345');
  await page.getByLabel('Confirm new password').fill('Changed12345');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL(new RegExp(`${CANDIDATE_URL}/$`));
  await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
});

test.describe('designer', () => {
  test.use({ storageState: DESIGNER_STATE });

  test('acceptance 6: designer sees no Users/Tags/Admins/Audit menu and gets 403 pages', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/`);
    const nav = page.getByRole('navigation', { name: 'Main' }).first();
    await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    for (const hidden of ['Users', 'Tags', 'Admins', 'Audit Log']) {
      await expect(nav.getByRole('link', { name: hidden, exact: true })).toHaveCount(0);
    }
    await page.goto(`${ADMIN_URL}/users`);
    await expect(page.getByText('No access')).toBeVisible();
    const res = await page.request.get(`${ADMIN_URL}/api/v1/admin/users`);
    expect(res.status()).toBe(403);
  });
});

test.describe('super admin', () => {
  test.use({ storageState: ADMIN_STATE });

  test('creates a user with a generated password shown once', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/users/new`);
    await page.getByLabel('First name').fill('Playwright');
    await page.getByLabel('Last name').fill('Tester');
    await page.getByLabel('Username').fill(`pw.${Date.now().toString(36)}`);
    await page.getByLabel('Phone').fill('۰۹۱۲ ۱۲۳ ۴۵۶۷');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByTestId('secret-value')).toHaveText(/^[A-Za-z0-9]{10}$/);
    await page.getByRole('button', { name: 'Close' }).last().click();
    await expect(page.getByLabel('Phone')).toHaveValue('+989121234567');
  });
});
