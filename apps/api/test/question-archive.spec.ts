import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { textDoc } from '@imat/content';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let designer: string;
let admin: string;
let candidate: string;
let topicId: string;

const make = async (text: string, status: 'DRAFT' | 'READY' = 'READY', options = 5) => {
  const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId,
      status,
      stem: textDoc(text),
      options: Array.from({ length: options }, (_, i) => ({ body: textDoc(`opt ${i}`) })),
      correctIndex: 0,
    },
  });
  expect(r.status).toBe(201);
  return r.body as { id: string; currentVersion: { id: string } };
};
const list = async (qs = '') =>
  (await call(ctx, 'GET', `/api/v1/admin/questions${qs}`, { cookie: designer })).body;
const texts = (body: { items: { id: string }[] }) => body.items.map((i) => i.id);

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
  await createUser(ctx, { username: 'cand1' });
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
  candidate = await login(ctx, 'cand1', 'candidate');
  topicId = (
    await ctx.prisma.subject.upsert({
      where: { code: 'PHYS' },
      create: { code: 'PHYS', name: 'Physics' },
      update: {},
    })
  ).id;
});

describe('archive, restore and bulk actions', () => {
  it('the archive stays out of the way: hidden by default, shown on request, counted', async () => {
    const a = await make('keep');
    const b = await make('old');
    const c = await make('draft one', 'DRAFT');
    const arch = await call(ctx, 'PATCH', `/api/v1/admin/questions/${b.id}/status`, {
      cookie: designer,
      body: { status: 'ARCHIVED' },
    });
    expect(arch.status).toBe(200);
    expect(arch.body.status).toBe('ARCHIVED');

    expect(texts(await list()).sort()).toEqual([a.id, c.id].sort());
    expect(texts(await list('?status=ARCHIVED'))).toEqual([b.id]);
    expect((await list('?status=ALL')).total).toBe(3);
    expect(texts(await list('?status=DRAFT'))).toEqual([c.id]);
    const counts = (await call(ctx, 'GET', '/api/v1/admin/questions/counts', { cookie: designer }))
      .body;
    expect(counts).toEqual({ draft: 1, ready: 1, archived: 1 });

    // Restore: back among the ready ones, the content is untouched (no new version).
    const back = await call(ctx, 'PATCH', `/api/v1/admin/questions/${b.id}/status`, {
      cookie: designer,
      body: { status: 'READY' },
    });
    expect(back.body.status).toBe('READY');
    expect(back.body.version).toBe(1);
    expect((await list()).total).toBe(3);
  });

  it('bulk: archive, restore, draft, ready and delete many at once; unknown ids are just not counted', async () => {
    const q = [await make('1'), await make('2'), await make('3')];
    const ids = q.map((x) => x.id);
    const bulk = (action: string, list = ids) =>
      call(ctx, 'POST', '/api/v1/admin/questions/bulk', {
        cookie: designer,
        body: { ids: list, action },
      });

    expect((await bulk('archive')).body).toEqual({ updated: 3 });
    expect((await list()).total).toBe(0);
    expect((await list('?status=ARCHIVED')).total).toBe(3);
    expect((await bulk('restore', [ids[0]!, '00000000-0000-7000-8000-000000000000'])).body).toEqual(
      { updated: 1 },
    );
    expect((await bulk('draft', [ids[0]!])).body).toEqual({ updated: 1 });
    expect(texts(await list('?status=DRAFT'))).toEqual([ids[0]]);
    expect((await bulk('ready', [ids[0]!])).body).toEqual({ updated: 1 });
    expect((await bulk('delete', [ids[1]!, ids[2]!])).body).toEqual({ updated: 2 });
    expect((await list('?status=ALL')).total).toBe(1);

    // Input is validated and limited.
    expect((await bulk('explode')).status).toBe(400);
    expect((await bulk('archive', [])).status).toBe(400);
    const audit = await ctx.prisma.auditLog.count({
      where: { action: { startsWith: 'question.bulk_' } },
    });
    expect(audit).toBe(5);
  });

  it('only staff may do it', async () => {
    const q = await make('x');
    for (const [m, u, body] of [
      ['PATCH', `/api/v1/admin/questions/${q.id}/status`, { status: 'ARCHIVED' }],
      ['POST', '/api/v1/admin/questions/bulk', { ids: [q.id], action: 'archive' }],
      ['GET', '/api/v1/admin/questions/counts', undefined],
    ] as const) {
      expect((await call(ctx, m, u, { cookie: candidate, body })).status).toBe(403);
    }
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/questions/${q.id}/status`, {
          cookie: admin,
          body: { status: 'ARCHIVED' },
        })
      ).status,
    ).toBe(200);
  });

  it('an archived question cannot be added to an exam, but one already in an exam stays', async () => {
    const a = await make('in the exam');
    const b = await make('to archive');
    const exam = (
      await call(ctx, 'POST', '/api/v1/admin/exams', {
        cookie: admin,
        body: { mode: 'blank', title: 'Archive rules' },
      })
    ).body;
    const put = (versionIds: string[]) =>
      call(ctx, 'PUT', `/api/v1/admin/exams/${exam.id}/structure`, {
        cookie: admin,
        body: { sections: [{ topicId, title: 'S', questionVersionIds: versionIds }] },
      });
    expect((await put([a.currentVersion.id])).status).toBe(200);

    // Archiving a question that is already in the exam does not remove it or block saving the exam.
    await call(ctx, 'PATCH', `/api/v1/admin/questions/${a.id}/status`, {
      cookie: designer,
      body: { status: 'ARCHIVED' },
    });
    expect((await put([a.currentVersion.id])).status).toBe(200);

    // A newly archived one cannot be added.
    await call(ctx, 'PATCH', `/api/v1/admin/questions/${b.id}/status`, {
      cookie: designer,
      body: { status: 'ARCHIVED' },
    });
    const bad = await put([a.currentVersion.id, b.currentVersion.id]);
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toMatch(/archived/i);
    // Restore it, and it can be added.
    await call(ctx, 'PATCH', `/api/v1/admin/questions/${b.id}/status`, {
      cookie: designer,
      body: { status: 'READY' },
    });
    expect((await put([a.currentVersion.id, b.currentVersion.id])).status).toBe(200);
  });

  it('a question can have more than 5 options (up to 7), and not more', async () => {
    for (const n of [3, 6, 7]) {
      const q = await make(`with ${n}`, 'READY', n);
      const got = (await call(ctx, 'GET', `/api/v1/admin/questions/${q.id}`, { cookie: designer }))
        .body;
      expect(got.currentVersion.options).toHaveLength(n);
    }
    const eight = await call(ctx, 'POST', '/api/v1/admin/questions', {
      cookie: designer,
      body: {
        topicId,
        status: 'READY',
        stem: textDoc('too many'),
        options: Array.from({ length: 8 }, () => ({ body: textDoc('o') })),
        correctIndex: 0,
      },
    });
    expect(eight.status).toBe(400);
  });
});
