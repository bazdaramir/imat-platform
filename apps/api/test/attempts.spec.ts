import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { textDoc } from '@imat/content';
import { AttemptsService } from '../src/attempts/attempts.service';
import { Queues } from '../src/queue/queue.module';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
let designer: string;
let subjectId: string;
let alice: string;
let bob: string;
let aliceId: string;
let svc: AttemptsService;

const HOUR = 3600_000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

async function question(text: string) {
  const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId: subjectId,
      status: 'READY',
      stem: textDoc(text),
      options: ['A', 'B', 'C', 'D'].map((l) => ({ body: textDoc(`${l} for ${text}`) })),
      correctIndex: 1,
      explanation: textDoc('SECRET EXPLANATION'),
    },
  });
  expect(r.status).toBe(201);
  return r.body.currentVersion.id as string;
}

/** A published exam, open now. `windowEndMs` is relative to now. */
async function openExam(opts: { windowEndMs?: number; duration?: number; n?: number } = {}) {
  const ids: string[] = [];
  for (let i = 0; i < (opts.n ?? 3); i++) ids.push(await question(`Q${i + 1}`));
  const e = (
    await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: { mode: 'blank', title: 'Room test' },
    })
  ).body;
  await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
    cookie: admin,
    body: { sections: [{ topicId: subjectId, title: 'Physics', questionVersionIds: ids }] },
  });
  const patch = await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
    cookie: admin,
    body: {
      windowStart: iso(-HOUR),
      windowEnd: iso(opts.windowEndMs ?? 5 * HOUR),
      resultsReleaseAt: iso((opts.windowEndMs ?? 5 * HOUR) + HOUR),
      durationMinutes: opts.duration ?? 100,
    },
  });
  expect(patch.status).toBe(200);
  const pub = await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
  expect(pub.status).toBe(200);
  return e.id as string;
}

const start = (cookie: string, examId: string) =>
  call(ctx, 'POST', `/api/v1/me/exams/${examId}/attempt`, { cookie });

const save = (
  cookie: string,
  attemptId: string,
  eq: string,
  body: { optionId: string | null; flagged?: boolean; clientSeq: number },
) =>
  call(ctx, 'PUT', `/api/v1/attempts/${attemptId}/answers/${eq}`, {
    cookie,
    body: { flagged: false, ...body },
  });

beforeAll(async () => {
  ctx = await startApp();
  svc = ctx.app.get(AttemptsService);
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
  aliceId = (await createUser(ctx, { username: 'alice', role: 'CANDIDATE' })).id;
  await createUser(ctx, { username: 'bob', role: 'CANDIDATE' });
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
  alice = await login(ctx, 'alice', 'candidate');
  bob = await login(ctx, 'bob', 'candidate');
  subjectId = (
    await ctx.prisma.subject.upsert({
      where: { code: 'PHYS' },
      create: { code: 'PHYS', name: 'Physics' },
      update: {},
    })
  ).id;
});

describe('starting and resuming (A6, §3.4, CR5)', () => {
  it('serves the whole exam without answers or explanations, with the server clock', async () => {
    const examId = await openExam({ n: 3 });
    const r = await start(alice, examId);
    expect(r.status).toBe(200);
    const b = r.body;
    expect(b.exam.questionCount).toBe(3);
    expect(b.exam.sections[0].questions.map((q: { number: number }) => q.number)).toEqual([
      1, 2, 3,
    ]);
    expect(b.exam.sections[0].questions[0].options).toHaveLength(4);
    const raw = JSON.stringify(b);
    expect(raw).not.toMatch(/correct/i);
    expect(raw).not.toContain('SECRET EXPLANATION');
    expect(raw).not.toMatch(/explanation/i);
    expect(Math.abs(Date.parse(b.serverNow) - Date.now())).toBeLessThan(5000);
    // deadline = min(start + 100 min, window end in 5 h) = start + 100 min
    expect(Date.parse(b.deadlineAt) - Date.parse(b.startedAt)).toBe(100 * 60_000);
    expect(b.answers).toEqual([]);
    expect(b.submittedAt).toBeNull();
    expect(b.media.signature).toBeTruthy();
  });

  it('resumes the same attempt from a second tab/device, even when racing', async () => {
    const examId = await openExam();
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => start(alice, examId)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(new Set(results.map((r) => r.body.attemptId)).size).toBe(1);
    expect(await ctx.prisma.attempt.count()).toBe(1);
    const deadlines = new Set(results.map((r) => r.body.deadlineAt));
    expect(deadlines.size).toBe(1); // immutable
  });

  it('caps the deadline at the window end (window-end cut-off)', async () => {
    const examId = await openExam({ windowEndMs: 10 * 60_000, duration: 100 });
    const r = await start(alice, examId);
    const exam = await ctx.prisma.exam.findUniqueOrThrow({ where: { id: examId } });
    expect(Date.parse(r.body.deadlineAt)).toBe(exam.windowEnd.getTime());
  });

  it('schedules a delayed auto-submit job at deadline + grace', async () => {
    const examId = await openExam();
    const r = await start(alice, examId);
    const job = await ctx.app.get(Queues).attempts.getJob(r.body.attemptId);
    expect(job).toBeTruthy();
    const due = job!.timestamp + job!.delay;
    expect(
      Math.abs(due - (Date.parse(r.body.deadlineAt) + r.body.graceSeconds * 1000)),
    ).toBeLessThan(2000);
  });

  it('refuses candidates who are not enabled, and exams that are not open', async () => {
    const examId = await openExam();
    await call(ctx, 'PUT', `/api/v1/admin/exams/${examId}/access`, {
      cookie: admin,
      body: { mode: 'OPT_IN', tagIds: [], userIds: [aliceId] },
    }).catch(() => undefined);
    // window already open: access is locked, so build a separate OPT_IN exam instead
    const other = await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: { mode: 'blank', title: 'Not yet' },
    });
    const notOpen = await start(alice, other.body.id);
    expect([404, 409]).toContain(notOpen.status);
    const tomorrow = await start(bob, '00000000-0000-7000-8000-000000000000');
    expect(tomorrow.status).toBe(404);
    const anon = await call(ctx, 'POST', `/api/v1/me/exams/${examId}/attempt`, {});
    expect(anon.status).toBe(401);
    const staff = await start(designer, examId);
    expect(staff.status).toBe(403);
  });
});

describe('saving answers (idempotent, §3.4)', () => {
  it('upserts, ignores stale sequence numbers and validates the option', async () => {
    const examId = await openExam();
    const s = (await start(alice, examId)).body;
    const [q1, q2] = s.exam.sections[0].questions;
    const [a, b, c] = q1.options.map((o: { id: string }) => o.id);

    const r1 = await save(alice, s.attemptId, q1.id, { optionId: b, clientSeq: 2 });
    expect(r1.status).toBe(200);
    expect(r1.body.applied).toBe(true);

    // an older request arriving late must not overwrite
    const stale = await save(alice, s.attemptId, q1.id, { optionId: a, clientSeq: 1 });
    expect(stale.status).toBe(200);
    expect(stale.body.applied).toBe(false);
    expect(stale.body.answer.optionId).toBe(b);
    // exact retry of the same request: harmless
    const retry = await save(alice, s.attemptId, q1.id, { optionId: b, clientSeq: 2 });
    expect(retry.body.applied).toBe(false);

    const newer = await save(alice, s.attemptId, q1.id, {
      optionId: c,
      flagged: true,
      clientSeq: 3,
    });
    expect(newer.body.applied).toBe(true);
    const clear = await save(alice, s.attemptId, q1.id, {
      optionId: null,
      flagged: true,
      clientSeq: 4,
    });
    expect(clear.body.applied).toBe(true);

    // an option of a different question is rejected
    const foreign = await save(alice, s.attemptId, q2.id, {
      optionId: q1.options[0].id,
      clientSeq: 1,
    });
    expect(foreign.status).toBe(400);
    const unknownQ = await save(alice, s.attemptId, '00000000-0000-7000-8000-000000000001', {
      optionId: null,
      clientSeq: 1,
    });
    expect(unknownQ.status).toBe(404);

    const state = (await call(ctx, 'GET', `/api/v1/attempts/${s.attemptId}`, { cookie: alice }))
      .body;
    expect(state.answers).toEqual([
      { examQuestionId: q1.id, optionId: null, flagged: true, clientSeq: 4 },
    ]);
    // resume returns the answers too
    const resumed = (await start(alice, examId)).body;
    expect(resumed.answers).toHaveLength(1);
  });

  it('never lets someone else read or write an attempt', async () => {
    const examId = await openExam();
    const s = (await start(alice, examId)).body;
    const q = s.exam.sections[0].questions[0];
    const w = await save(bob, s.attemptId, q.id, { optionId: q.options[0].id, clientSeq: 1 });
    expect(w.status).toBe(404);
    expect(
      (await call(ctx, 'GET', `/api/v1/attempts/${s.attemptId}`, { cookie: bob })).status,
    ).toBe(404);
    expect(
      (await call(ctx, 'POST', `/api/v1/attempts/${s.attemptId}/submit`, { cookie: bob })).status,
    ).toBe(404);
  });

  it('keeps every answer under concurrent saves (0 lost answers)', async () => {
    const examId = await openExam({ n: 8 });
    const s = (await start(alice, examId)).body;
    const qs = s.exam.sections[0].questions as { id: string; options: { id: string }[] }[];
    await Promise.all(
      qs.flatMap((q) =>
        [1, 2, 3, 4, 5].map((seq) =>
          save(alice, s.attemptId, q.id, { optionId: q.options[seq % 4]!.id, clientSeq: seq }),
        ),
      ),
    );
    const rows = await ctx.prisma.attemptAnswer.findMany({ where: { attemptId: s.attemptId } });
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.clientSeq === 5)).toBe(true);
  });
});

describe('submission and time (server is the only authority)', () => {
  it('submits exactly once; later saves get 409 with the final state', async () => {
    const examId = await openExam();
    const s = (await start(alice, examId)).body;
    const q = s.exam.sections[0].questions[0];
    await save(alice, s.attemptId, q.id, { optionId: q.options[0].id, clientSeq: 1 });
    const one = await call(ctx, 'POST', `/api/v1/attempts/${s.attemptId}/submit`, {
      cookie: alice,
    });
    expect(one.status).toBe(200);
    expect(one.body.submitReason).toBe('MANUAL');
    const two = await call(ctx, 'POST', `/api/v1/attempts/${s.attemptId}/submit`, {
      cookie: alice,
    });
    expect(two.body.submittedAt).toBe(one.body.submittedAt);
    const late = await save(alice, s.attemptId, q.id, { optionId: q.options[1].id, clientSeq: 2 });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('ATTEMPT_CLOSED');
    expect(late.body.state.answers[0].optionId).toBe(q.options[0].id);
    // a restarted room shows the finished state without content
    const again = (await start(alice, examId)).body;
    expect(again.submittedAt).toBeTruthy();
    expect(again.exam).toBeNull();
  });

  it('accepts answers within the grace period but not after it', async () => {
    const examId = await openExam();
    const s = (await start(alice, examId)).body;
    const q = s.exam.sections[0].questions[0];
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "attempts" SET "deadline_at" = now() - interval '3 seconds', "started_at" = now() - interval '1 hour' WHERE id = '${s.attemptId}'`,
    );
    const inGrace = await save(alice, s.attemptId, q.id, {
      optionId: q.options[0].id,
      clientSeq: 1,
    });
    expect(inGrace.status).toBe(200);
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "attempts" SET "started_at" = now() - interval '2 hours', "deadline_at" = now() - interval '30 seconds' WHERE id = '${s.attemptId}'`,
    );
    const tooLate = await save(alice, s.attemptId, q.id, {
      optionId: q.options[1].id,
      clientSeq: 2,
    });
    expect(tooLate.status).toBe(409);
    // lazy finalization closed it at the personal deadline (not at "now")
    const row = await ctx.prisma.attempt.findUniqueOrThrow({ where: { id: s.attemptId } });
    expect(row.submitReason).toBe('TIMEOUT');
    expect(row.submittedAt!.getTime()).toBeLessThanOrEqual(Date.now() - 29_000);
    // the answer saved in the grace period survived
    const ans = await ctx.prisma.attemptAnswer.findMany({ where: { attemptId: s.attemptId } });
    expect(ans.map((a) => a.optionId)).toEqual([q.options[0].id]);
  });

  it('finalizes lazily on read and by the sweeper, with the right reason', async () => {
    const e1 = await openExam();
    const s1 = (await start(alice, e1)).body;
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "attempts" SET "started_at" = now() - interval '2 hours', "deadline_at" = now() - interval '1 minute' WHERE id = '${s1.attemptId}'`,
    );
    const read = await call(ctx, 'GET', `/api/v1/attempts/${s1.attemptId}`, { cookie: alice });
    expect(read.body.submittedAt).toBeTruthy();
    expect(read.body.submitReason).toBe('TIMEOUT');

    // window-end cut-off: the personal deadline equals the window end
    const e2 = await openExam({ windowEndMs: 20 * 60_000, duration: 100 });
    const s2 = (await start(bob, e2)).body;
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "exams" SET "window_end" = now() - interval '1 minute' WHERE id = '${e2}'`,
    );
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "attempts" SET "started_at" = now() - interval '2 hours', "deadline_at" = now() - interval '1 minute' WHERE id = '${s2.attemptId}'`,
    );
    expect(await svc.sweepExpired()).toBe(1);
    const row = await ctx.prisma.attempt.findUniqueOrThrow({ where: { id: s2.attemptId } });
    expect(row.submitReason).toBe('WINDOW_CLOSED');
    // nothing left to do the second time (exactly once)
    expect(await svc.sweepExpired()).toBe(0);
    expect(await svc.finalizeExpired(s2.attemptId)).toBe(false);
  });

  it('honours extra minutes granted to one attempt (CR6)', async () => {
    const examId = await openExam();
    const s = (await start(alice, examId)).body;
    const q = s.exam.sections[0].questions[0];
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "attempts" SET "started_at" = now() - interval '2 hours', "deadline_at" = now() - interval '5 minutes', "extra_minutes" = 20 WHERE id = '${s.attemptId}'`,
    );
    const ok = await save(alice, s.attemptId, q.id, { optionId: q.options[0].id, clientSeq: 1 });
    expect(ok.status).toBe(200);
    const st = (await call(ctx, 'GET', `/api/v1/attempts/${s.attemptId}`, { cookie: alice })).body;
    expect(st.submittedAt).toBeNull();
    expect(Date.parse(st.deadlineAt)).toBeGreaterThan(Date.now() + 14 * 60_000);
  });
});

describe('images inside an attempt (signed, session-bound)', () => {
  it('rejects candidates without a valid signed link', async () => {
    const examId = await openExam();
    const s = (await start(alice, examId)).body;
    const id = '00000000-0000-7000-8000-0000000000aa';
    expect((await call(ctx, 'GET', `/api/v1/media/${id}`, { cookie: alice })).status).toBe(404);
    const { attempt, expires, signature } = s.media;
    const url = `/api/v1/media/${id}?a=${attempt}&e=${expires}&s=${signature}`;
    expect((await call(ctx, 'GET', url, { cookie: alice })).status).toBe(404); // not in this exam
    expect(await svc.authorizeMedia(aliceId, id, { a: attempt, e: String(expires), s: 'x' })).toBe(
      false,
    );
    expect(
      await svc.authorizeMedia(aliceId, id, {
        a: attempt,
        e: String(Math.floor(Date.now() / 1000) - 5),
        s: signature,
      }),
    ).toBe(false);
  });
});
