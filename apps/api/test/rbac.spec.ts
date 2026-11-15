import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stripPhones } from '../src/common/phone-strip.interceptor';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let designer: string;
let admin: string;
let candidate: string;
let candidateId: string;
let tagId: string;

const NIL = '00000000-0000-7000-8000-000000000000';

/** Deep search for any phone-like key or E.164 value in a payload. */
function findPhone(v: unknown, path = '$'): string | null {
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const f = findPhone(v[i], `${path}[${i}]`);
      if (f) return f;
    }
    return null;
  }
  if (v && typeof v === 'object') {
    for (const [k, val] of Object.entries(v)) {
      if (/phone/i.test(k)) return `${path}.${k}`;
      const f = findPhone(val, `${path}.${k}`);
      if (f) return f;
    }
    return null;
  }
  if (typeof v === 'string' && /^\+\d{8,15}$/.test(v)) return path;
  return null;
}

beforeAll(async () => {
  ctx = await startApp();
  await resetDb(ctx);
  await createUser(ctx, {
    username: 'designer',
    role: 'QUESTION_DESIGNER',
    phone: '+989120000002',
  });
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN', phone: '+989120000001' });
  candidateId = (await createUser(ctx, { username: 'cand1' })).id;
  designer = await login(ctx, 'designer', 'admin');
  admin = await login(ctx, 'boss', 'admin');
  candidate = await login(ctx, 'cand1', 'candidate');
  const t = await call(ctx, 'POST', '/api/v1/admin/tags', {
    cookie: admin,
    body: { name: 'Debtor' },
  });
  tagId = t.body.id;
});
afterAll(async () => {
  await ctx.app.close();
});

const ADMIN_ONLY: [string, string, unknown?][] = [
  ['GET', '/api/v1/admin/users'],
  ['GET', `/api/v1/admin/users/${NIL}`],
  [
    'POST',
    '/api/v1/admin/users',
    { firstName: 'a', lastName: 'b', username: 'xx1', role: 'CANDIDATE', generatePassword: true },
  ],
  ['PATCH', `/api/v1/admin/users/${NIL}`, { firstName: 'x' }],
  ['POST', '/api/v1/admin/users/bulk-tags', { userIds: [NIL], tagIds: [NIL], action: 'add' }],
  ['POST', `/api/v1/admin/users/${NIL}/deactivate`],
  ['POST', `/api/v1/admin/users/${NIL}/reactivate`],
  ['POST', `/api/v1/admin/users/${NIL}/reset-password`],
  ['POST', `/api/v1/admin/users/${NIL}/revoke-sessions`],
  ['GET', '/api/v1/admin/tags'],
  ['POST', '/api/v1/admin/tags', { name: 'x' }],
  ['PATCH', `/api/v1/admin/tags/${NIL}`, { name: 'y' }],
  ['DELETE', `/api/v1/admin/tags/${NIL}`],
  ['GET', '/api/v1/admin/audit'],
  ['GET', '/api/v1/admin/audit/entities'],
  ['GET', '/api/v1/admin/imports/users/template'],
  ['POST', '/api/v1/admin/imports/users'],
  ['GET', `/api/v1/admin/imports/${NIL}`],
  ['POST', `/api/v1/admin/imports/${NIL}/confirm`],
  ['GET', `/api/v1/admin/imports/${NIL}/credentials`],
];

describe('RBAC (acceptance 6)', () => {
  it.each(ADMIN_ONLY)('designer gets 403 on %s %s', async (method, url, body) => {
    const r = await call(ctx, method as 'GET', url, { cookie: designer, body });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('FORBIDDEN');
  });

  it.each(ADMIN_ONLY)('candidate gets 403 on %s %s', async (method, url, body) => {
    const r = await call(ctx, method as 'GET', url, { cookie: candidate, body });
    expect(r.status).toBe(403);
  });

  it('super admin can reach the same routes', async () => {
    expect((await call(ctx, 'GET', '/api/v1/admin/users', { cookie: admin })).status).toBe(200);
    expect((await call(ctx, 'GET', '/api/v1/admin/tags', { cookie: admin })).status).toBe(200);
    expect((await call(ctx, 'GET', '/api/v1/admin/audit', { cookie: admin })).status).toBe(200);
    expect(
      (await call(ctx, 'GET', `/api/v1/admin/users/${candidateId}`, { cookie: admin })).body.phone,
    ).toBe('+989121234567');
  });

  it('staff cannot use candidate endpoints', async () => {
    for (const c of [admin, designer]) {
      expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie: c })).status).toBe(403);
    }
    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie: candidate })).status).toBe(200);
  });

  it('designer can use the shared admin endpoints', async () => {
    expect((await call(ctx, 'GET', '/api/v1/admin/dashboard', { cookie: designer })).status).toBe(
      200,
    );
  });
});

describe('phone never reaches designers (contract)', () => {
  it('no phone in any designer-visible payload', async () => {
    const r = await call(ctx, 'POST', '/api/v1/auth/login', {
      body: { username: 'designer', password: 'Password123', app: 'admin' },
    });
    const payloads = [
      r.body,
      (await call(ctx, 'GET', '/api/v1/auth/me', { cookie: designer })).body,
      (await call(ctx, 'GET', '/api/v1/admin/dashboard', { cookie: designer })).body,
      (await call(ctx, 'GET', '/api/v1/public/config')).body,
    ];
    for (const p of payloads) expect(findPhone(p)).toBeNull();
  });

  it('admins do see phones (sanity check of the detector)', async () => {
    const list = (await call(ctx, 'GET', '/api/v1/admin/users?scope=candidates', { cookie: admin }))
      .body;
    expect(findPhone(list)).not.toBeNull();
    void tagId;
  });

  it('stripPhones removes nested phone fields', () => {
    expect(
      stripPhones({
        a: 1,
        phone: 'x',
        nested: [{ phoneE164: 'y', ok: true, deep: { phone_e164: 'z' } }],
      }),
    ).toEqual({ a: 1, nested: [{ ok: true, deep: {} }] });
  });
});
