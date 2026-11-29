import { expect, test } from '@playwright/test';
import { apiContext } from './api-context';
import {
  ADMIN_STATE,
  ADMIN_URL,
  ADMIN_USER_2,
  CANDIDATE_URL,
  DEMO_PASSWORD,
  DESIGNER_STATE,
  DESIGNER_USER,
} from './env';

async function signIn(
  page: import('@playwright/test').Page,
  username: string,
  audience: 'candidate' | 'admin' = 'candidate',
) {
  await page.getByTestId(`audience-${audience}`).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('one domain, one sign-in, two sections', () => {
  test('a candidate signs in and lands in the exam section; /admin sends them back', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/login`);
    await signIn(page, 'ali.ghasemi');
    await expect(page).toHaveURL(`${CANDIDATE_URL}/`);
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
    await page.goto(`${ADMIN_URL}/users`);
    await expect(page).toHaveURL(`${CANDIDATE_URL}/`);
    const status = await page.evaluate(async () => (await fetch('/api/v1/admin/users')).status);
    expect(status).toBe(403);
  });

  test('staff sign in on the same page and land in the admin section', async ({ page }) => {
    await page.goto(`${CANDIDATE_URL}/login`);
    await signIn(page, DESIGNER_USER, 'admin');
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
    await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible();
    await page.goto(`${CANDIDATE_URL}/results`);
    await expect(page).toHaveURL(`${ADMIN_URL}/`);
  });

  test('opening an admin page signed out goes through the site sign-in and back', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/tags`);
    await expect(page).toHaveURL(`${CANDIDATE_URL}/login?next=%2Fadmin%2Ftags`);
    // The admin entrance is already selected because the destination is in the admin section.
    await expect(page.getByTestId('audience-admin')).toHaveAttribute('aria-selected', 'true');
    await signIn(page, ADMIN_USER_2, 'admin');
    await expect(page).toHaveURL(`${ADMIN_URL}/tags`);
    await expect(page.getByRole('heading', { name: 'Tags' })).toBeVisible();
  });

  test('the two entrances are separate: an account of the other kind is turned away with a clear message', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/login`);
    await expect(page.getByTestId('audience-candidate')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('audience-admin').click();
    await page.getByLabel('Username').fill('ali.ghasemi');
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('login-error')).toContainText(
      'cannot sign in to the admin panel',
    );

    await page.getByTestId('audience-candidate').click();
    await expect(page.getByTestId('login-error')).toHaveCount(0);
    await page.getByLabel('Username').fill(DESIGNER_USER);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('login-error')).toContainText(
      'Staff accounts cannot sign in here',
    );
    // How to get an account is said on the candidate entrance only (online sign-up is closed).
    await expect(page.getByTestId('login-help')).toBeVisible();
    await page.getByTestId('audience-admin').click();
    await expect(page.getByTestId('login-help')).toHaveCount(0);
  });

  test('wrong password shows a generic error', async ({ page }) => {
    await page.goto(`${CANDIDATE_URL}/login`);
    await page.getByLabel('Username').fill('maryam.zamani');
    await page.getByLabel('Password').fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('login-error')).toContainText('Invalid username or password');
  });
});

test('acceptance 5: forced password change on first login', async ({ page }) => {
  const { ctx: admin } = await apiContext(ADMIN_URL, ADMIN_STATE);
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
    const status = await page.evaluate(async () => (await fetch('/api/v1/admin/users')).status);
    expect(status).toBe(403);
  });
});

test.describe('super admin', () => {
  test.use({ storageState: ADMIN_STATE });

  test('creates a user with a generated password shown once', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/users/new`);
    await page.getByLabel('First name').fill('Playwright');
    await page.getByLabel('Last name').fill('Tester');
    await page.getByLabel('Username', { exact: true }).fill(`pw.${Date.now().toString(36)}`);
    await page.getByLabel('Phone').fill('۰۹۱۲ ۱۲۳ ۴۵۶۷');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByTestId('secret-value')).toHaveText(/^[A-Za-z0-9]{10}$/);
    await page.getByRole('button', { name: 'Close' }).last().click();
    await expect(page.getByLabel('Phone')).toHaveValue('+989121234567');
  });
});
