import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv, productionProblems } from '../src/config/env';
import { redactUrl } from '../src/bootstrap';
import { call, createUser, PASSWORD, resetDb, startApp, TestCtx } from './helpers';

const STRONG = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://x',
  SIGNING_SECRET: 'q8Zr3xV1mN7pK2sT5wY9bC4dF6gH0jL3aE8uI1oP5tR7',
  NATIONAL_ID_KEY: 'N3vB6cX9zL2kJ5hG8fD1sA4pO7iU0yT3rE6wQ9mZ2xC5',
  NATIONAL_ID_HMAC_KEY: 'M8nB1vC4xZ7lK0jH3gF6dS9aP2oI5uY8tR1eW4qA7zX0',
  CAPTCHA_SECRET: 'K5jH8gF1dS4aP7oI0uY3tR6eW9qZ2xC5vB8nM1lK4jH7',
  COOKIE_SECURE: 'true',
  MFA_ENFORCE: 'true',
  PASSWORD_PEPPER: 'P7vQ2xK9mL4nR8sT1wY5bC3dF6gH0jZ2aE7uI4oN9tV1',
  SEED_DEMO: 'false',
};

describe('production refuses an unsafe configuration', () => {
  // Parse as development (loadEnv itself would throw), then ask the production rules.
  const problems = (over: Record<string, string> = {}) =>
    productionProblems({
      ...loadEnv({ ...STRONG, ...over, NODE_ENV: 'development' } as unknown as NodeJS.ProcessEnv),
      NODE_ENV: 'production',
    });

  it('accepts strong, distinct secrets', () => {
    expect(problems()).toEqual([]);
  });

  it('rejects placeholders from .env.example, development defaults, short and repeated secrets', () => {
    expect(
      problems({ SIGNING_SECRET: 'change-me-to-a-long-random-string-0123456789' }),
    ).toHaveLength(1);
    expect(problems({ NATIONAL_ID_KEY: 'only-twenty-chars-long' }).length).toBeGreaterThan(0);
    const dev = productionProblems({
      ...loadEnv({ NODE_ENV: 'development', DATABASE_URL: 'x' } as unknown as NodeJS.ProcessEnv),
      NODE_ENV: 'production',
    });
    expect(dev.join(' ')).toMatch(/SIGNING_SECRET/);
    expect(dev.join(' ')).toMatch(/CAPTCHA_SECRET/);
    expect(problems({ CAPTCHA_SECRET: STRONG.SIGNING_SECRET }).join(' ')).toMatch(
      /must all be different/,
    );
  });

  it('rejects plain-http cookies, demo accounts, weak seed password, and a weak sync secret when a peer exists', () => {
    expect(problems({ COOKIE_SECURE: 'false' }).join(' ')).toMatch(/COOKIE_SECURE/);
    expect(problems({ MFA_ENFORCE: 'false' }).join(' ')).toMatch(/MFA_ENFORCE/);
    expect(problems({ PASSWORD_PEPPER: '' }).join(' ')).toMatch(/PASSWORD_PEPPER/);
    expect(problems({ SEED_DEMO: 'true' }).join(' ')).toMatch(/SEED_DEMO/);
    expect(problems({ SEED_ADMIN_PASSWORD: 'change-me-now' }).join(' ')).toMatch(
      /SEED_ADMIN_PASSWORD/,
    );
    expect(
      problems({ PEER_URL: 'https://peer.example', SYNC_SHARED_SECRET: 'abc' }).join(' '),
    ).toMatch(/SYNC_SHARED_SECRET/);
    expect(
      problems({ PEER_URL: 'https://peer', SYNC_SHARED_SECRET: STRONG.SIGNING_SECRET + 'z' }),
    ).not.toContain('SYNC_SHARED_SECRET');
  });

  it('only the explicit CI switch skips the checks; development and tests are not affected', () => {
    expect(
      problems({
        ALLOW_WEAK_SECRETS: 'true',
        COOKIE_SECURE: 'false',
        SIGNING_SECRET: 'change-me-change-me-1234',
      }),
    ).toEqual([]);
    expect(
      productionProblems(loadEnv({ NODE_ENV: 'development', DATABASE_URL: 'x' } as never)),
    ).toEqual([]);
  });

  it('loadEnv throws in production with a readable list', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', DATABASE_URL: 'x' } as unknown as NodeJS.ProcessEnv),
    ).toThrow(/Unsafe production configuration/);
  });
});

describe('log hygiene', () => {
  it('video playlist tokens and query strings never reach a log line', () => {
    const id = '0194b1de-1111-7222-8333-444455556666';
    expect(redactUrl(`/api/v1/video/${id}/u1.1700000000.abcDEF/480p/seg0001.ts`)).toBe(
      `/api/v1/video/${id}/[token]/480p/seg0001.ts`,
    );
    expect(redactUrl('/api/v1/media/abc?a=1&e=2&s=SIGNATURE')).toBe('/api/v1/media/abc?[query]');
    expect(redactUrl('/api/v1/auth/me')).toBe('/api/v1/auth/me');
  });
});

describe('client address and sign-in lockout', () => {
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

  const login = (username: string, password: string, ip: string, extra: { remote?: string } = {}) =>
    ctx.app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: extra.remote ?? '127.0.0.1',
        headers: {
          'x-requested-with': 'XMLHttpRequest',
          'content-type': 'application/json',
          'x-forwarded-for': ip,
        },
        payload: JSON.stringify({ username, password, app: 'candidate' }),
      });

  it('an address that is not our proxy cannot choose its own IP', async () => {
    await createUser(ctx, { username: 'cand1' });
    await login('cand1', 'wrong-password', '1.2.3.4', { remote: '8.8.8.8' });
    const row = await ctx.prisma.auditLog.findFirstOrThrow({
      where: { action: 'auth.login_failed' },
    });
    expect(row.ip).toBe('8.8.8.8'); // not the forged 1.2.3.4
    // Our own proxy (private network) does speak for the client.
    await login('cand1', 'wrong-password', '5.6.7.8');
    const rows = await ctx.prisma.auditLog.findMany({
      where: { action: 'auth.login_failed' },
      orderBy: { at: 'asc' },
    });
    expect(rows.at(-1)!.ip).toBe('5.6.7.8');
  });

  it('wrong passwords from one address lock that address only, not the owner at home', async () => {
    await createUser(ctx, { username: 'cand1' });
    for (let i = 0; i < 5; i++)
      expect((await login('cand1', 'nope-nope-nope', '9.9.9.9')).statusCode).toBe(401);
    expect((await login('cand1', PASSWORD, '9.9.9.9')).statusCode).toBe(429); // the attacker's address is locked
    expect((await login('cand1', PASSWORD, '10.20.30.40')).statusCode).toBe(200); // the real owner still gets in
  });

  it('a spread-out guess still locks the username once it is large enough', async () => {
    await createUser(ctx, { username: 'cand2' });
    for (let i = 0; i < 25; i++) await login('cand2', 'nope-nope-nope', `7.7.7.${i + 1}`);
    expect((await login('cand2', PASSWORD, '10.20.30.41')).statusCode).toBe(429);
  });

  it('a password pasted into the username box is not written to the audit log', async () => {
    await login('MyS3cretPassw0rd!!', 'whatever-whatever', '3.3.3.3');
    const row = await ctx.prisma.auditLog.findFirstOrThrow({
      where: { action: 'auth.login_failed' },
    });
    expect(JSON.stringify(row.diff)).not.toContain('MyS3cret');
  });

  it('secrets in audit details are redacted', async () => {
    const u = await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    await ctx.app.get((await import('../src/audit/audit.service')).AuditService).log({
      actorId: u.id,
      action: 'test.scrub',
      entity: 'x',
      diff: {
        nationalId: '0012345678',
        cardNumber: '6037',
        apiKey: 'k',
        ok: 'visible',
        nested: { newPassword: 'p', signature: 's' },
      },
    });
    const row = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'test.scrub' } });
    expect(row.diff).toEqual({
      nationalId: '[redacted]',
      cardNumber: '[redacted]',
      apiKey: '[redacted]',
      ok: 'visible',
      nested: { newPassword: '[redacted]', signature: '[redacted]' },
    });
    // keep call() imported for parity with the other specs
    expect(typeof call).toBe('function');
  });
});

describe('responses are not cached', () => {
  let ctx: TestCtx;
  beforeAll(async () => {
    ctx = await startApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  it('API answers default to no-store; routes that set their own policy keep it', async () => {
    await resetDb(ctx);
    const me = await call(ctx, 'GET', '/api/v1/auth/me');
    expect(me.headers['cache-control']).toBe('no-store');
    const cfg = await call(ctx, 'GET', '/api/v1/public/config');
    expect(cfg.headers['cache-control']).toBe('no-store');
  });
});
