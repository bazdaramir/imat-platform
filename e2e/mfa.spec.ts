import { createHmac } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL } from './env';

/** Two-step sign-in for staff: set up from Settings, then every sign-in asks for the code. */
test.use({ storageState: ADMIN_STATE });

let admin: APIRequestContext;
test.beforeAll(async () => {
  ({ ctx: admin } = await apiContext(ADMIN_URL, ADMIN_STATE));
});
test.afterAll(async () => {
  await admin.dispose();
});

// RFC 6238 in a few lines (the test must not use the code under test).
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(secret: string, offset = 0): string {
  let bits = '';
  for (const ch of secret) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Math.floor(Date.now() / 30_000) + offset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, '0');
}

test.setTimeout(180_000);

test('a designer sets up the authenticator, then signs in with a code; an admin can reset it', async ({
  browser,
}) => {
  const username = `e2e.mfa.${Date.now().toString(36)}`;
  const password = 'Gentle-Falcon-42x';
  const created = await admin.post('/api/v1/admin/users', {
    data: {
      firstName: 'Mfa',
      lastName: 'Tester',
      username,
      role: 'QUESTION_DESIGNER',
      homeRegion: 'IR',
      password,
      mustChangePassword: false,
    },
  });
  expect(created.status()).toBe(201);
  const id = (await created.json()).user.id as string;

  const ctx = await browser.newContext({ storageState: undefined });
  const page = await ctx.newPage();
  const signIn = async (code?: string) => {
    await page.goto(`${CANDIDATE_URL}/login?as=admin`);
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    if (code !== undefined) {
      await page.getByTestId('login-totp').fill(code);
      await page.getByRole('button', { name: 'Sign in' }).click();
    }
  };

  // First sign-in has no second step (or lands on the forced setup page when the server requires it).
  await signIn();
  await page.waitForURL(/\/admin\/(settings|security-setup)?\/?$/);
  if (!page.url().includes('security-setup')) await page.goto(`${ADMIN_URL}/settings`);
  else await expect(page.getByRole('heading', { name: 'Set up two-step sign-in' })).toBeVisible();

  await page.getByTestId('mfa-start').click();
  const secret = (await page.getByTestId('mfa-secret').innerText()).trim();
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await page.getByTestId('mfa-code').fill(totp(secret));
  await page.getByTestId('mfa-enable').click();
  await expect(page.getByTestId('recovery-codes')).toBeVisible();
  const recovery = await page.getByTestId('recovery-code').allInnerTexts();
  expect(recovery).toHaveLength(10);
  await page.getByTestId('mfa-done').click();

  // New session: the password alone is no longer enough.
  await ctx.clearCookies();
  await signIn();
  await expect(page.getByTestId('login-totp')).toBeVisible();
  await page.getByTestId('login-totp').fill('000000');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('login-error')).toContainText(/not right|already used/i);
  // the code of the NEXT 30-second step (the current one was spent while setting up)
  await page.getByTestId('login-totp').fill(totp(secret, 1));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/\/admin\//);

  // a recovery code works once (API calls: the sign-in limit is 5 per minute per account)
  const { ctx: anon } = await apiContext(CANDIDATE_URL);
  const apiLogin = async (totpCode: string) =>
    (
      await anon.post('/api/v1/auth/login', {
        data: { username, password, app: 'admin', totpCode },
      })
    ).status();
  expect(await apiLogin(recovery[0]!)).toBe(200);
  expect(await apiLogin(recovery[0]!)).not.toBe(200);

  // the Super Admin resets it from the user's page
  const admPage = await (await browser.newContext({ storageState: ADMIN_STATE })).newPage();
  await admPage.goto(`${ADMIN_URL}/users/${id}`);
  await admPage.getByTestId('reset-mfa').click();
  await expect(admPage.getByText(/Two-step sign-in was reset/)).toBeVisible();
  await page.waitForTimeout(61_000); // the per-minute sign-in limit of this account
  await ctx.clearCookies();
  await signIn();
  await page.waitForURL(/\/admin\/(settings|security-setup)?\/?$/);

  await admin.delete(`/api/v1/admin/users/${id}`);
  await ctx.close();
});
