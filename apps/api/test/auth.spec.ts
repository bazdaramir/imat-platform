import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  createUser,
  login,
  PASSWORD,
  resetDb,
  sessionCookie,
  startApp,
  TestCtx,
} from './helpers';

let ctx: TestCtx;
beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
});

const loginReq = (
  username: string,
  password: string,
  app: 'admin' | 'candidate',
  extra: object = {},
) => call(ctx, 'POST', '/api/v1/auth/login', { body: { username, password, app, ...extra } });

describe('login', () => {
  it('sets an HttpOnly SameSite=Lax sid cookie and stores only the token hash', async () => {
    const u = await createUser(ctx, { username: 'cand1' });
    const r = await loginReq('cand1', PASSWORD, 'candidate');
    expect(r.status).toBe(200);
    const set = String(r.headers['set-cookie']);
    expect(set).toMatch(/^sid=/);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Lax/i);
    expect(set).toMatch(/Path=\//);
    const token = sessionCookie(r).slice(4);
    const rows = await ctx.prisma.session.findMany({ where: { userId: u.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).not.toBe(token);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('normalizes the username (trim, lowercase, Persian digits)', async () => {
    await createUser(ctx, { username: 'cand1' });
    const r = await loginReq('  CAND۱ ', PASSWORD, 'candidate');
    expect(r.status).toBe(200);
  });

  it('rejects wrong password with a generic message', async () => {
    await createUser(ctx, { username: 'cand1' });
    const r = await loginReq('cand1', 'nope-nope', 'candidate');
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('INVALID_CREDENTIALS');
    const unknown = await loginReq('ghost', 'nope-nope', 'candidate');
    expect(unknown.status).toBe(401);
    expect(unknown.body.message).toBe(r.body.message);
  });

  it('rejects the wrong role for each app (acceptance 5)', async () => {
    await createUser(ctx, { username: 'cand1', role: 'CANDIDATE' });
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });

    const c = await loginReq('cand1', PASSWORD, 'admin');
    expect(c.status).toBe(403);
    expect(c.body.code).toBe('WRONG_APP');
    expect(c.headers['set-cookie']).toBeUndefined();

    for (const staff of ['boss', 'designer']) {
      const s = await loginReq(staff, PASSWORD, 'candidate');
      expect(s.status).toBe(403);
      expect(s.body.code).toBe('WRONG_APP');
    }
    expect((await loginReq('designer', PASSWORD, 'admin')).status).toBe(200);
  });

  it('the unified sign-in page (no app) accepts every role and returns it', async () => {
    await createUser(ctx, { username: 'cand1', role: 'CANDIDATE' });
    await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
    const c = await call(ctx, 'POST', '/api/v1/auth/login', {
      body: { username: 'cand1', password: PASSWORD },
    });
    expect(c.status).toBe(200);
    expect(c.body.user.role).toBe('CANDIDATE');
    const d = await call(ctx, 'POST', '/api/v1/auth/login', {
      body: { username: 'designer', password: PASSWORD },
    });
    expect(d.status).toBe(200);
    expect(d.body.user.role).toBe('QUESTION_DESIGNER');
    // Role separation is still enforced per route.
    expect(
      (await call(ctx, 'GET', '/api/v1/admin/dashboard', { cookie: sessionCookie(c) })).status,
    ).toBe(403);
    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie: sessionCookie(d) })).status).toBe(
      403,
    );
  });

  it('locks the account for 5 minutes after 5 failures (acceptance 5)', async () => {
    await createUser(ctx, { username: 'cand1' });
    for (let i = 0; i < 5; i++) {
      expect((await loginReq('cand1', 'wrong-password', 'candidate')).status).toBe(401);
    }
    const locked = await loginReq('cand1', PASSWORD, 'candidate');
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe('LOCKED_OUT');
    expect(locked.body.retryAfterSec).toBeGreaterThan(240);
    expect(
      await ctx.prisma.loginAttempt.count({ where: { username: 'cand1', success: false } }),
    ).toBe(5);
  });

  it('rate-limits per username (5/min)', async () => {
    await createUser(ctx, { username: 'cand1' });
    for (let i = 0; i < 5; i++)
      expect((await loginReq('cand1', PASSWORD, 'candidate')).status).toBe(200);
    const r = await loginReq('cand1', PASSWORD, 'candidate');
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('RATE_LIMITED');
  });

  it('denies disabled users and revokes their sessions on deactivation (acceptance 5)', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const cand = await createUser(ctx, { username: 'cand1' });
    const admin = await login(ctx, 'boss', 'admin');
    const candCookie = await login(ctx, 'cand1', 'candidate');
    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie: candCookie })).status).toBe(200);

    const d = await call(ctx, 'POST', `/api/v1/admin/users/${cand.id}/deactivate`, {
      cookie: admin,
    });
    expect(d.status).toBe(200);
    expect(d.body.status).toBe('DISABLED');

    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie: candCookie })).status).toBe(401);
    expect(await ctx.prisma.session.count({ where: { userId: cand.id, revokedAt: null } })).toBe(0);
    const again = await loginReq('cand1', PASSWORD, 'candidate');
    expect(again.status).toBe(403);
    expect(again.body.code).toBe('ACCOUNT_DISABLED');

    await call(ctx, 'POST', `/api/v1/admin/users/${cand.id}/reactivate`, { cookie: admin });
    expect((await loginReq('cand1', PASSWORD, 'candidate')).status).toBe(200);
  });

  it('forces a password change on first login (acceptance 5)', async () => {
    await createUser(ctx, { username: 'cand1', mustChangePassword: true });
    const r = await loginReq('cand1', PASSWORD, 'candidate');
    expect(r.status).toBe(200);
    expect(r.body.user.mustChangePassword).toBe(true);
    const cookie = sessionCookie(r);

    expect((await call(ctx, 'GET', '/api/v1/auth/me', { cookie })).status).toBe(200);
    const blocked = await call(ctx, 'GET', '/api/v1/me/exams', { cookie });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const short = await call(ctx, 'POST', '/api/v1/auth/change-password', {
      cookie,
      body: { currentPassword: PASSWORD, newPassword: 'short' },
    });
    expect(short.status).toBe(400);

    const ok = await call(ctx, 'POST', '/api/v1/auth/change-password', {
      cookie,
      body: { currentPassword: PASSWORD, newPassword: 'BrandNew123' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.user.mustChangePassword).toBe(false);
    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie })).status).toBe(200);
    expect((await loginReq('cand1', 'BrandNew123', 'candidate')).status).toBe(200);
  });

  it('logout revokes the session', async () => {
    await createUser(ctx, { username: 'cand1' });
    const cookie = await login(ctx, 'cand1', 'candidate');
    expect((await call(ctx, 'POST', '/api/v1/auth/logout', { cookie })).status).toBe(200);
    expect((await call(ctx, 'GET', '/api/v1/auth/me', { cookie })).status).toBe(401);
  });

  it('supports Authorization: Bearer for non-browser clients', async () => {
    await createUser(ctx, { username: 'cand1' });
    const r = await loginReq('cand1', PASSWORD, 'candidate', { issueBearerToken: true });
    expect(typeof r.body.token).toBe('string');
    const me = await call(ctx, 'GET', '/api/v1/auth/me', { bearer: r.body.token, csrf: false });
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('cand1');
  });

  it('requires X-Requested-With on cookie-authenticated mutations (CSRF)', async () => {
    await createUser(ctx, { username: 'cand1' });
    const r = await call(ctx, 'POST', '/api/v1/auth/login', {
      csrf: false,
      body: { username: 'cand1', password: PASSWORD, app: 'candidate' },
    });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('CSRF');
  });

  it('returns 401 without a session', async () => {
    expect((await call(ctx, 'GET', '/api/v1/auth/me')).status).toBe(401);
    expect((await call(ctx, 'GET', '/api/v1/admin/users')).status).toBe(401);
  });
});
