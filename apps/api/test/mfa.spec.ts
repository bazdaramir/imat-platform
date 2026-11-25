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
import { hotp, base32Decode, totpStep, verifyTotp, generateTotpSecret } from '../src/auth/totp';
import { resetEnvCache } from '../src/config/env';

let ctx: TestCtx;
beforeAll(async () => {
  process.env.MFA_ENFORCE = 'true';
  resetEnvCache();
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
  delete process.env.MFA_ENFORCE;
  resetEnvCache();
});
beforeEach(async () => {
  await resetDb(ctx);
});

const codeFor = (secret: string, offset = 0) => hotp(base32Decode(secret), totpStep() + offset);

const loginReq = (username: string, extra: object = {}, password = PASSWORD) =>
  call(ctx, 'POST', '/api/v1/auth/login', { body: { username, password, app: 'admin', ...extra } });

/** Staff sign in, set up two-step and return everything the later tests need. */
async function enroll(username = 'boss') {
  await createUser(ctx, { username, role: 'SUPER_ADMIN' });
  const first = await loginReq(username);
  expect(first.status).toBe(200);
  expect(first.body.mfa).toMatchObject({ enabled: false, setupRequired: true });
  const cookie = sessionCookie(first);
  const setup = await call(ctx, 'POST', '/api/v1/auth/mfa/setup', { cookie });
  expect(setup.status).toBe(200);
  const secret = setup.body.secret as string;
  expect(setup.body.otpauthUrl).toContain(`secret=${secret}`);
  const enable = await call(ctx, 'POST', '/api/v1/auth/mfa/enable', {
    cookie,
    body: { code: codeFor(secret) },
  });
  expect(enable.status).toBe(200);
  return { cookie, secret, recovery: enable.body.recoveryCodes as string[] };
}

describe('TOTP primitives (RFC 6238)', () => {
  it('matches the RFC test vector and tolerates one step of clock drift only', () => {
    // RFC 6238 Appendix B, SHA-1, secret "12345678901234567890", T=59 → 94287082 (8 digits); last 6 = 287082
    const secret = Buffer.from('12345678901234567890');
    expect(hotp(secret, 1)).toBe('287082');
    const s = generateTotpSecret();
    const now = Date.now();
    expect(verifyTotp(s, hotp(base32Decode(s), totpStep(now)), now)).toBe(totpStep(now));
    expect(verifyTotp(s, hotp(base32Decode(s), totpStep(now) - 1), now)).toBe(totpStep(now) - 1);
    expect(verifyTotp(s, hotp(base32Decode(s), totpStep(now) + 2), now)).toBeNull();
    expect(verifyTotp(s, 'abcdef', now)).toBeNull();
  });
});

describe('staff two-step sign-in', () => {
  it('a staff session without it can only reach the setup routes (policy on)', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const cookie = sessionCookie(await loginReq('boss'));
    expect((await call(ctx, 'GET', '/api/v1/auth/me', { cookie })).status).toBe(200);
    const blocked = await call(ctx, 'GET', '/api/v1/admin/dashboard', { cookie });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('MFA_SETUP_REQUIRED');
    expect((await call(ctx, 'GET', '/api/v1/admin/users', { cookie })).status).toBe(403);
  });

  it('setup opens the panel and sign-in then needs the code', async () => {
    const { cookie } = await enroll();
    expect((await call(ctx, 'GET', '/api/v1/admin/dashboard', { cookie })).status).toBe(200);

    const noCode = await loginReq('boss');
    expect(noCode.status).toBe(401);
    expect(noCode.body.code).toBe('MFA_REQUIRED');
    expect(noCode.headers['set-cookie']).toBeUndefined();
    const wrong = await loginReq('boss', { totpCode: '000000' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.code).toBe('MFA_INVALID');
  });

  it('accepts the right code once, then refuses the same code again (replay)', async () => {
    const { secret } = await enroll();
    // the code used while enabling is already spent; the next step's code is fresh
    const next = codeFor(secret, 1);
    const ok = await loginReq('boss', { totpCode: next });
    expect(ok.status).toBe(200);
    expect(ok.body.mfa).toMatchObject({ enabled: true, setupRequired: false });
    const again = await loginReq('boss', { totpCode: next });
    expect(again.status).toBe(401);
    expect(again.body.code).toBe('MFA_INVALID');
  });

  it('recovery codes work exactly once', async () => {
    const { recovery } = await enroll();
    expect(recovery).toHaveLength(10);
    const ok = await loginReq('boss', { totpCode: recovery[0] });
    expect(ok.status).toBe(200);
    expect(ok.body.mfa.recoveryCodesLeft).toBe(9);
    const again = await loginReq('boss', { totpCode: recovery[0] });
    expect(again.status).toBe(401);
    // typed in capitals without the dash also works
    const loose = await loginReq('boss', { totpCode: recovery[1]!.replace('-', '').toUpperCase() });
    expect(loose.status).toBe(200);
  });

  it('wrong codes are throttled and a right password does not reset the counter', async () => {
    const { secret } = await enroll();
    for (let i = 0; i < 5; i++) {
      const r = await loginReq('boss', { totpCode: '000000' });
      expect([401, 429]).toContain(r.status);
    }
    // even the RIGHT code is refused now (rate limit / lockout), the attacker gains nothing from a known password
    const blocked = await loginReq('boss', { totpCode: codeFor(secret, 1) });
    expect(blocked.status).toBe(429);
  });

  it('the stored secret is encrypted and recovery codes are hashed', async () => {
    const { secret, recovery } = await enroll();
    const u = await ctx.prisma.user.findFirstOrThrow({ where: { username: 'boss' } });
    expect(Buffer.from(u.totpSecretEnc!).includes(Buffer.from(secret))).toBe(false);
    expect(u.totpRecoveryHashes).toHaveLength(10);
    expect(u.totpRecoveryHashes.join('')).not.toContain(recovery[0]!.replace('-', ''));
  });

  it('staff cannot switch it off while the policy is on; a Super Admin can reset it', async () => {
    const { cookie, secret } = await enroll();
    const off = await call(ctx, 'POST', '/api/v1/auth/mfa/disable', {
      cookie,
      body: { password: PASSWORD, code: codeFor(secret, 1) },
    });
    expect(off.status).toBe(403);

    const other = await createUser(ctx, { username: 'designer1', role: 'QUESTION_DESIGNER' });
    // the designer enrolls too
    const dCookie = sessionCookie(await loginReq('designer1'));
    const dSetup = await call(ctx, 'POST', '/api/v1/auth/mfa/setup', { cookie: dCookie });
    await call(ctx, 'POST', '/api/v1/auth/mfa/enable', {
      cookie: dCookie,
      body: { code: codeFor(dSetup.body.secret) },
    });
    expect((await loginReq('designer1')).body.code).toBe('MFA_REQUIRED');

    const reset = await call(ctx, 'POST', `/api/v1/admin/users/${other.id}/reset-mfa`, { cookie });
    expect(reset.status).toBe(200);
    const after = await loginReq('designer1');
    expect(after.status).toBe(200);
    expect(after.body.mfa.setupRequired).toBe(true);
    // and the old session was revoked
    expect((await call(ctx, 'GET', '/api/v1/auth/me', { cookie: dCookie })).status).toBe(401);
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'user.mfa_reset' } });
    expect(audit?.entityId).toBe(other.id);
  });

  it('a designer cannot reset someone else', async () => {
    await createUser(ctx, { username: 'designer1', role: 'QUESTION_DESIGNER' });
    const victim = await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const dCookie = sessionCookie(await loginReq('designer1'));
    const r = await call(ctx, 'POST', `/api/v1/admin/users/${victim.id}/reset-mfa`, {
      cookie: dCookie,
    });
    expect([403]).toContain(r.status);
  });

  it('candidates are never asked for a code and cannot use the setup', async () => {
    await createUser(ctx, { username: 'cand1' });
    const r = await call(ctx, 'POST', '/api/v1/auth/login', {
      body: { username: 'cand1', password: PASSWORD, app: 'candidate' },
    });
    expect(r.status).toBe(200);
    expect(r.body.mfa).toBeUndefined();
    const setup = await call(ctx, 'POST', '/api/v1/auth/mfa/setup', { cookie: sessionCookie(r) });
    expect(setup.status).toBe(403);
  });

  it('a wrong first code does not turn it on', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const cookie = sessionCookie(await loginReq('boss'));
    await call(ctx, 'POST', '/api/v1/auth/mfa/setup', { cookie });
    const bad = await call(ctx, 'POST', '/api/v1/auth/mfa/enable', {
      cookie,
      body: { code: '123456' },
    });
    expect(bad.status).toBe(400);
    expect((await loginReq('boss')).status).toBe(200); // still no second step
    void login;
  });
});

describe('password policy', () => {
  it('staff need 12+ characters and not a common password; candidates keep 8', async () => {
    const { cookie } = await enroll();
    const make = (role: string, password: string, username: string) =>
      call(ctx, 'POST', '/api/v1/admin/users', {
        cookie,
        body: {
          firstName: 'A',
          lastName: 'B',
          username,
          role,
          password,
          phone: role === 'CANDIDATE' ? '09121234500' : undefined,
        },
      });
    expect((await make('QUESTION_DESIGNER', 'Short1234', 'des.one')).status).toBe(400);
    expect((await make('QUESTION_DESIGNER', 'Password1234', 'des.two')).status).toBe(400);
    expect((await make('QUESTION_DESIGNER', 'aaaaaaaaaaaaaa', 'des.three')).status).toBe(400);
    expect((await make('QUESTION_DESIGNER', 'Gentle-Falcon-42', 'des.four')).status).toBe(201);
    expect((await make('CANDIDATE', 'Secret123', 'cand.ok')).status).toBe(201);
    expect((await make('CANDIDATE', 'password123', 'cand.bad')).status).toBe(400);
  });
});
