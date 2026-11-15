import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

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

const outbox = (entity = 'users') =>
  ctx.prisma.syncOutbox.findMany({ where: { entity }, orderBy: { id: 'asc' } });

describe('transactional outbox (acceptance 8)', () => {
  it('creating a user writes exactly one sync_outbox row', async () => {
    const u = await createUser(ctx, { username: 'cand1' });
    const rows = await outbox();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity: 'users', entityId: u.id, op: 'UPSERT' });
    expect((rows[0]!.payload as { username: string }).username).toBe('cand1');
  });

  it('updating a user writes exactly one more row; bookkeeping-only updates write none', async () => {
    const u = await createUser(ctx, { username: 'cand1' });
    await ctx.prisma.user.update({ where: { id: u.id }, data: { lastName: 'Changed' } });
    expect(await outbox()).toHaveLength(2);
    await ctx.prisma.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    expect(await outbox()).toHaveLength(2);
  });

  it('a rolled-back transaction writes no outbox row', async () => {
    await expect(
      ctx.prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            username: 'ghost',
            firstName: 'G',
            lastName: 'H',
            role: 'CANDIDATE',
            passwordHash: 'x',
          },
        });
        expect(await tx.syncOutbox.count()).toBe(1); // visible inside the tx …
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await ctx.prisma.syncOutbox.count()).toBe(0); // … and gone after rollback
    expect(await ctx.prisma.user.count({ where: { username: 'ghost' } })).toBe(0);
  });

  it('deletes are captured as DELETE ops', async () => {
    const u = await createUser(ctx, { username: 'cand1' });
    await ctx.prisma.user.delete({ where: { id: u.id } });
    const rows = await outbox();
    expect(rows.map((r) => r.op)).toEqual(['UPSERT', 'DELETE']);
  });

  it('writes made by the sync ingest (app.sync_ingest=on) are not echoed', async () => {
    await ctx.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL app.sync_ingest = 'on'`);
      await tx.user.create({
        data: {
          username: 'replica',
          firstName: 'R',
          lastName: 'P',
          role: 'CANDIDATE',
          passwordHash: 'x',
        },
      });
    });
    expect(await ctx.prisma.syncOutbox.count()).toBe(0);
  });

  it('API user creation (no tags) writes exactly one users row; tags & user_tags are captured too', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const admin = await login(ctx, 'boss', 'admin');
    await ctx.prisma.syncOutbox.deleteMany();

    const r = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: {
        firstName: 'A',
        lastName: 'B',
        phone: '09121112233',
        username: 'apiuser',
        role: 'CANDIDATE',
        password: 'Secret123',
      },
    });
    expect(r.status).toBe(201);
    const rows = await ctx.prisma.syncOutbox.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity: 'users', entityId: r.body.user.id });

    const tag = (
      await call(ctx, 'POST', '/api/v1/admin/tags', { cookie: admin, body: { name: 'Debtor' } })
    ).body;
    await call(ctx, 'PATCH', `/api/v1/admin/users/${r.body.user.id}`, {
      cookie: admin,
      body: { tagIds: [tag.id] },
    });
    expect(await outbox('tags')).toHaveLength(1);
    expect(await outbox('user_tags')).toHaveLength(1);
    // Sessions/login attempts/audit are region-local and never replicated.
    expect(
      await ctx.prisma.syncOutbox.count({
        where: { entity: { in: ['sessions', 'audit_log', 'login_attempts'] } },
      }),
    ).toBe(0);
  });
});
