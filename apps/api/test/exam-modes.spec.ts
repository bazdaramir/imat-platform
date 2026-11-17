import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { textDoc } from '@imat/content';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
let designer: string;
let subjectId: string;
const HOUR = 3600_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

async function question(text: string) {
  const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId: subjectId,
      status: 'READY',
      stem: textDoc(text),
      options: ['A', 'B', 'C'].map((l) => ({ body: textDoc(l) })),
      correctIndex: 0,
    },
  });
  return r.body.currentVersion.id as string;
}
const create = (body: object) => call(ctx, 'POST', '/api/v1/admin/exams', { cookie: admin, body });
const patch = (id: string, body: object) =>
  call(ctx, 'PATCH', `/api/v1/admin/exams/${id}`, { cookie: admin, body });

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
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
  subjectId = (
    await ctx.prisma.subject.upsert({
      where: { code: 'PHYS' },
      create: { code: 'PHYS', name: 'Physics' },
      update: {},
    })
  ).id;
});

describe('exam presets (CR4 §5.2)', () => {
  it('a preset only fills settings; each one maps to the documented values', async () => {
    const expected: Record<string, object> = {
      MAIN: {
        resultsRelease: 'AT_SCHEDULED_TIME',
        rankingEnabled: true,
        scoreCorrect: 1,
        scoreWrong: 0,
        scoreBlank: 0,
      },
      MCQ_NEGATIVE: {
        resultsRelease: 'AT_SCHEDULED_TIME',
        rankingEnabled: true,
        scoreCorrect: 1.5,
        scoreWrong: -0.4,
      },
      MCQ_WEIGHTED: {
        resultsRelease: 'AT_SCHEDULED_TIME',
        rankingEnabled: true,
        scoreCorrect: 1.5,
        scoreWrong: -0.4,
      },
      INSTANT_REPORT: {
        resultsRelease: 'INSTANT_AFTER_SUBMIT',
        rankingEnabled: false,
        answerKeyRelease: 'WITH_RESULTS',
      },
    };
    for (const [code, want] of Object.entries(expected)) {
      const e = await create({ mode: 'blank', title: code, preset: code });
      expect(e.status, code).toBe(201);
      expect(e.body, code).toMatchObject({ presetCode: code, kind: 'MAIN', ...want });
    }
    // The default (no preset) is the IMAT main exam.
    expect((await create({ mode: 'blank', title: 'plain' })).body).toMatchObject({
      presetCode: 'MCQ_NEGATIVE',
      scoreWrong: -0.4,
      resultsRelease: 'AT_SCHEDULED_TIME',
    });
    // The make-up preset belongs to make-ups only.
    expect((await create({ mode: 'blank', title: 'x', preset: 'MAKEUP' })).status).toBe(400);
    expect((await create({ mode: 'blank', title: 'x', preset: 'NOPE' })).status).toBe(400);
  });

  it('every setting can still be changed after applying a preset', async () => {
    const e = (await create({ mode: 'blank', title: 'Custom', preset: 'INSTANT_REPORT' })).body;
    const r = await patch(e.id, {
      resultsRelease: 'MANUAL_BY_ADMIN',
      rankingEnabled: true,
      answerKeyRelease: 'AFTER_WINDOW_END',
      navigation: 'FORWARD_ONLY',
      shuffleQuestions: true,
      shuffleOptions: true,
      presetCode: null,
      scoreWrong: -1,
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      resultsRelease: 'MANUAL_BY_ADMIN',
      rankingEnabled: true,
      answerKeyRelease: 'AFTER_WINDOW_END',
      navigation: 'FORWARD_ONLY',
      shuffleQuestions: true,
      shuffleOptions: true,
      presetCode: null,
      scoreWrong: -1,
    });
  });
});

describe('settings rules', () => {
  it('a rank needs a shared release; instant exams have no release time', async () => {
    const e = (await create({ mode: 'blank', title: 'Rules' })).body;
    const bad = await patch(e.id, { resultsRelease: 'INSTANT_AFTER_SUBMIT' }); // ranking is still on
    expect(bad.status).toBe(400);
    expect(bad.body.issues[0].path).toBe('rankingEnabled');
    expect(
      (await patch(e.id, { resultsRelease: 'INSTANT_AFTER_SUBMIT', rankingEnabled: false })).status,
    ).toBe(200);
    const tm = await patch(e.id, { resultsReleaseAt: iso(30 * HOUR) });
    expect(tm.status).toBe(400);
    expect(tm.body.issues[0].path).toBe('resultsReleaseAt');
    // scheduled release may not precede the window end
    const sch = await patch(e.id, {
      resultsRelease: 'AT_SCHEDULED_TIME',
      windowStart: iso(24 * HOUR),
      windowEnd: iso(30 * HOUR),
      resultsReleaseAt: iso(29 * HOUR),
    });
    expect(sch.status).toBe(400);
    // the make-up-only preset is refused on a main exam
    expect((await patch(e.id, { presetCode: 'MAKEUP' })).status).toBe(400);
  });

  it('publishing checks the release time only for scheduled exams', async () => {
    const q = await question('Q');
    const mk = async (over: object) => {
      const e = (await create({ mode: 'blank', title: 'Pub' })).body;
      await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
        cookie: admin,
        body: { sections: [{ topicId: subjectId, title: 'S', questionVersionIds: [q] }] },
      });
      await patch(e.id, { windowStart: iso(24 * HOUR), windowEnd: iso(30 * HOUR), ...over });
      return e.id as string;
    };
    const scheduled = await mk({ resultsReleaseAt: null });
    const p1 = await call(ctx, 'POST', `/api/v1/admin/exams/${scheduled}/publish`, {
      cookie: admin,
    });
    expect(p1.status).toBe(400);
    expect(JSON.stringify(p1.body)).toMatch(/release time/i);
    const manual = await mk({ resultsRelease: 'MANUAL_BY_ADMIN', resultsReleaseAt: null });
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/exams/${manual}/publish`, { cookie: admin })).status,
    ).toBe(200);
    const instant = await mk({
      resultsRelease: 'INSTANT_AFTER_SUBMIT',
      rankingEnabled: false,
      resultsReleaseAt: null,
    });
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/exams/${instant}/publish`, { cookie: admin })).status,
    ).toBe(200);
  });

  it('once the window opens, the release mode is locked but the answer key rule and ranking switch are not', async () => {
    const q = await question('Q');
    const e = (await create({ mode: 'blank', title: 'Live' })).body;
    await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
      cookie: admin,
      body: { sections: [{ topicId: subjectId, title: 'S', questionVersionIds: [q] }] },
    });
    await patch(e.id, {
      windowStart: iso(-HOUR),
      windowEnd: iso(5 * HOUR),
      resultsReleaseAt: iso(6 * HOUR),
    });
    await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
    for (const body of [
      { resultsRelease: 'MANUAL_BY_ADMIN' },
      { navigation: 'FORWARD_ONLY' },
      { shuffleQuestions: true },
      { presetCode: 'MAIN' },
    ])
      expect((await patch(e.id, body)).status, JSON.stringify(body)).toBe(409);
    expect((await patch(e.id, { answerKeyRelease: 'NEVER' })).status).toBe(200);
    expect((await patch(e.id, { rankingEnabled: false })).status).toBe(200);
  });
});

describe('section weights (CR4)', () => {
  it('are saved with the structure, copied with the exam and composed sections', async () => {
    const a = await question('A');
    const b = await question('B');
    const e = (await create({ mode: 'blank', title: 'Weighted', preset: 'MCQ_WEIGHTED' })).body;
    const s = await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
      cookie: admin,
      body: {
        sections: [
          { topicId: subjectId, title: 'Heavy', weight: 2.5, questionVersionIds: [a] },
          { topicId: subjectId, title: 'Normal', questionVersionIds: [b] },
        ],
      },
    });
    expect(s.body.sections.map((x: { weight: number }) => x.weight)).toEqual([2.5, 1]);
    expect(
      (
        await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
          cookie: admin,
          body: {
            sections: [{ topicId: subjectId, title: 'X', weight: -1, questionVersionIds: [a] }],
          },
        })
      ).status,
    ).toBe(400);
    const copy = (await create({ mode: 'copy', sourceExamId: e.id })).body;
    expect(copy.sections.map((x: { weight: number }) => x.weight)).toEqual([2.5, 1]);
    expect(copy).toMatchObject({ presetCode: 'MCQ_WEIGHTED', resultsRelease: 'AT_SCHEDULED_TIME' });
    const composed = (
      await create({ mode: 'compose', title: 'Composed', sectionIds: [s.body.sections[0].id] })
    ).body;
    expect(composed.sections[0].weight).toBe(2.5);
  });
});

describe('copying keeps the mode', () => {
  it('copy of an instant exam stays instant, without a rank', async () => {
    const e = (await create({ mode: 'blank', title: 'Inst', preset: 'INSTANT_REPORT' })).body;
    await patch(e.id, {
      answerKeyRelease: 'NEVER',
      navigation: 'FORWARD_ONLY',
      shuffleOptions: true,
    });
    const copy = (await create({ mode: 'copy', sourceExamId: e.id })).body;
    expect(copy).toMatchObject({
      resultsRelease: 'INSTANT_AFTER_SUBMIT',
      rankingEnabled: false,
      answerKeyRelease: 'NEVER',
      navigation: 'FORWARD_ONLY',
      shuffleOptions: true,
    });
  });
});
