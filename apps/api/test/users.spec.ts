import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
let adminId: string;

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  adminId = (await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' })).id;
  admin = await login(ctx, 'boss', 'admin');
});

const newCandidate = (over: object = {}) => ({
  firstName: 'Mani',
  lastName: 'Rostami',
  phone: '۰۹۱۲ ۳۴۵ ۶۷۸۹',
  username: 'Mani.R',
  role: 'CANDIDATE',
  homeRegion: 'IR',
  password: 'Secret123',
  ...over,
});

describe('user management', () => {
  it('creates a candidate: normalized username & E.164 phone, audited', async () => {
    const r = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate(),
    });
    expect(r.status).toBe(201);
    expect(r.body.user.username).toBe('mani.r');
    expect(r.body.user.phone).toBe('+989123456789');
    expect(r.body.user.mustChangePassword).toBe(false);
    expect(r.body.generatedPassword).toBeUndefined();
    const audit = await ctx.prisma.auditLog.findFirst({
      where: { action: 'user.create', entityId: r.body.user.id },
    });
    expect(audit?.actorId).toBe(adminId);
    expect(JSON.stringify(audit?.diff)).not.toContain('Secret123');
    expect((await login(ctx, 'mani.r', 'candidate', 'Secret123')).startsWith('sid=')).toBe(true);
  });

  it('generates a password when asked and returns it once', async () => {
    const r = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ password: undefined, generatePassword: true }),
    });
    expect(r.status).toBe(201);
    expect(r.body.generatedPassword).toMatch(/^[A-Za-z0-9]{10}$/);
    await login(ctx, 'mani.r', 'candidate', r.body.generatedPassword);
  });

  it('validates input', async () => {
    const bad = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ phone: '123' }),
    });
    expect(bad.status).toBe(400);
    const noPhone = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ phone: '' }),
    });
    expect(noPhone.status).toBe(400);
    const badUser = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ username: 'a b' }),
    });
    expect(badUser.status).toBe(400);
    const shortPw = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ password: 'short' }),
    });
    expect(shortPw.status).toBe(400);
  });

  it('rejects duplicate usernames case-insensitively', async () => {
    await call(ctx, 'POST', '/api/v1/admin/users', { cookie: admin, body: newCandidate() });
    const dup = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ username: 'MANI.r' }),
    });
    expect(dup.status).toBe(409);
  });

  it('admins default to a forced password change', async () => {
    const r = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: newCandidate({ username: 'designer2', role: 'QUESTION_DESIGNER', phone: null }),
    });
    expect(r.status).toBe(201);
    expect(r.body.user.mustChangePassword).toBe(true);
  });

  it('lists with search, filters, sorting and pagination', async () => {
    const tag = (
      await call(ctx, 'POST', '/api/v1/admin/tags', {
        cookie: admin,
        body: { name: 'Intake 1405' },
      })
    ).body;
    for (let i = 0; i < 7; i++) {
      await call(ctx, 'POST', '/api/v1/admin/users', {
        cookie: admin,
        body: newCandidate({
          username: `cand${i}`,
          firstName: `First${i}`,
          phone: `0912000000${i}`,
          tagIds: i % 2 === 0 ? [tag.id] : [],
          homeRegion: i === 6 ? 'INTL' : 'IR',
        }),
      });
    }
    const page = await call(
      ctx,
      'GET',
      '/api/v1/admin/users?scope=candidates&pageSize=3&page=2&sort=username&order=asc',
      {
        cookie: admin,
      },
    );
    expect(page.body.total).toBe(7);
    expect(page.body.items.map((u: { username: string }) => u.username)).toEqual([
      'cand3',
      'cand4',
      'cand5',
    ]);

    const byTag = await call(ctx, 'GET', `/api/v1/admin/users?tagId=${tag.id}`, { cookie: admin });
    expect(byTag.body.total).toBe(4);
    const byPhone = await call(ctx, 'GET', '/api/v1/admin/users?q=09120000003', { cookie: admin });
    expect(byPhone.body.items.map((u: { username: string }) => u.username)).toEqual(['cand3']);
    const byName = await call(ctx, 'GET', '/api/v1/admin/users?q=first5', { cookie: admin });
    expect(byName.body.total).toBe(1);
    const intl = await call(ctx, 'GET', '/api/v1/admin/users?homeRegion=INTL', { cookie: admin });
    expect(intl.body.total).toBe(1);
    const admins = await call(ctx, 'GET', '/api/v1/admin/users?scope=admins', { cookie: admin });
    expect(admins.body.total).toBe(1);
  });

  it('edits, resets passwords, revokes sessions and bulk-tags', async () => {
    const created = (
      await call(ctx, 'POST', '/api/v1/admin/users', { cookie: admin, body: newCandidate() })
    ).body.user;
    const t1 = (
      await call(ctx, 'POST', '/api/v1/admin/tags', {
        cookie: admin,
        body: { name: 'Debtor', color: '#dc2626' },
      })
    ).body;
    const t2 = (
      await call(ctx, 'POST', '/api/v1/admin/tags', {
        cookie: admin,
        body: { name: 'Installments' },
      })
    ).body;

    const upd = await call(ctx, 'PATCH', `/api/v1/admin/users/${created.id}`, {
      cookie: admin,
      body: { lastName: 'Rostami-Updated', tagIds: [t1.id], homeRegion: 'INTL' },
    });
    expect(upd.status).toBe(200);
    expect(upd.body.lastName).toBe('Rostami-Updated');
    expect(upd.body.tags.map((t: { name: string }) => t.name)).toEqual(['Debtor']);

    const candCookie = await login(ctx, 'mani.r', 'candidate', 'Secret123');
    const reset = await call(ctx, 'POST', `/api/v1/admin/users/${created.id}/reset-password`, {
      cookie: admin,
    });
    expect(reset.status).toBe(200);
    expect(reset.body.user.mustChangePassword).toBe(true);
    expect((await call(ctx, 'GET', '/api/v1/auth/me', { cookie: candCookie })).status).toBe(401);
    await login(ctx, 'mani.r', 'candidate', reset.body.password);

    const bulk = await call(ctx, 'POST', '/api/v1/admin/users/bulk-tags', {
      cookie: admin,
      body: { userIds: [created.id], tagIds: [t1.id, t2.id], action: 'add' },
    });
    expect(bulk.body.affected).toBe(1);
    const removed = await call(ctx, 'POST', '/api/v1/admin/users/bulk-tags', {
      cookie: admin,
      body: { userIds: [created.id], tagIds: [t1.id], action: 'remove' },
    });
    expect(removed.body.affected).toBe(1);
    const tags = (await call(ctx, 'GET', '/api/v1/admin/tags', { cookie: admin })).body;
    expect(tags.find((t: { name: string }) => t.name === 'Installments').userCount).toBe(1);

    const audit = await call(ctx, 'GET', `/api/v1/admin/audit?actorId=${adminId}&entity=user`, {
      cookie: admin,
    });
    const actions = audit.body.items.map((a: { action: string }) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'user.create',
        'user.update',
        'user.reset_password',
        'user.bulk_tag_add',
        'user.bulk_tag_remove',
      ]),
    );
  });

  it('protects the last super admin and self', async () => {
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/users/${adminId}/deactivate`, { cookie: admin }))
        .status,
    ).toBe(409);
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/users/${adminId}`, {
          cookie: admin,
          body: { role: 'CANDIDATE' },
        })
      ).status,
    ).toBe(409);
  });

  it('tags: unique names, delete untags users', async () => {
    const t = (
      await call(ctx, 'POST', '/api/v1/admin/tags', { cookie: admin, body: { name: 'Debtor' } })
    ).body;
    expect(
      (await call(ctx, 'POST', '/api/v1/admin/tags', { cookie: admin, body: { name: 'debtor' } }))
        .status,
    ).toBe(409);
    expect(
      (
        await call(ctx, 'POST', '/api/v1/admin/tags', {
          cookie: admin,
          body: { name: 'x', color: 'red' },
        })
      ).status,
    ).toBe(400);
    const u = (
      await call(ctx, 'POST', '/api/v1/admin/users', {
        cookie: admin,
        body: newCandidate({ tagIds: [t.id] }),
      })
    ).body.user;
    expect(
      (await call(ctx, 'DELETE', `/api/v1/admin/tags/${t.id}`, { cookie: admin })).status,
    ).toBe(200);
    const after = (await call(ctx, 'GET', `/api/v1/admin/users/${u.id}`, { cookie: admin })).body;
    expect(after.tags).toEqual([]);
  });
});
