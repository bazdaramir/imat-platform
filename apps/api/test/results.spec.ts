import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { chromium } from 'playwright-core';
import { textDoc } from '@imat/content';
import { call, createUser, login, resetDb, startApp, TestCtx, waitFor } from './helpers';

let ctx: TestCtx;
let admin: string;
let designer: string;
let subjectId: string;
const HOUR = 3600_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const cands: Record<string, string> = {};

const hasChromium = (() => {
  try {
    return existsSync(process.env.PDF_CHROMIUM_PATH || chromium.executablePath());
  } catch {
    return false;
  }
})();

async function question(text: string, latex?: string) {
  const stem = textDoc(text) as { content: unknown[] };
  if (latex) stem.content.push({ type: 'mathBlock', attrs: { latex } });
  const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId: subjectId,
      status: 'READY',
      stem,
      options: ['A', 'B', 'C', 'D'].map((l) => ({ body: textDoc(`${l} for ${text}`) })),
      correctIndex: 1,
      explanation: textDoc(`Because of ${text}`),
    },
  });
  expect(r.status).toBe(201);
  return r.body.currentVersion.id as string;
}

/** Published exam, open now: section "Physics" (2 questions) and "Biology" (1). */
async function openExam(over: Record<string, unknown> = {}, db: Record<string, unknown> = {}) {
  const v = [await question('Q1', 'E = mc^2'), await question('Q2'), await question('Q3')];
  const e = (
    await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: { mode: 'blank', title: 'Results test' },
    })
  ).body;
  await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
    cookie: admin,
    body: {
      sections: [
        { topicId: subjectId, title: 'Physics', questionVersionIds: [v[0], v[1]] },
        { topicId: subjectId, title: 'Biology', questionVersionIds: [v[2]] },
      ],
    },
  });
  const p = await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
    cookie: admin,
    body: {
      windowStart: iso(-HOUR),
      windowEnd: iso(5 * HOUR),
      resultsReleaseAt: iso(6 * HOUR),
      ...over,
    },
  });
  expect(p.status).toBe(200);
  expect(
    (await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin })).status,
  ).toBe(200);
  if (Object.keys(db).length)
    await ctx.prisma.exam.update({ where: { id: e.id }, data: db as never });
  return e.id as string;
}

/** Plays an attempt: `picks[i]` = option index per question (null = skip); optionally submits. */
async function play(user: string, examId: string, picks: (number | null)[], submit = true) {
  const cookie = cands[user]!;
  const s = (await call(ctx, 'POST', `/api/v1/me/exams/${examId}/attempt`, { cookie })).body;
  const qs = s.exam.sections.flatMap((x: { questions: unknown[] }) => x.questions) as {
    id: string;
    options: { id: string }[];
  }[];
  for (let i = 0; i < qs.length; i++) {
    const pick = picks[i];
    if (pick === null || pick === undefined) continue;
    const r = await call(ctx, 'PUT', `/api/v1/attempts/${s.attemptId}/answers/${qs[i]!.id}`, {
      cookie,
      body: { optionId: qs[i]!.options[pick]!.id, flagged: false, clientSeq: 1 },
    });
    expect(r.status).toBe(200);
  }
  if (submit)
    expect(
      (await call(ctx, 'POST', `/api/v1/attempts/${s.attemptId}/submit`, { cookie })).status,
    ).toBe(200);
  return s.attemptId as string;
}

/** Window and release time are in the past, as after a finished exam day. */
const finish = (examId: string) =>
  ctx.prisma.exam.update({
    where: { id: examId },
    data: {
      windowStart: new Date(Date.now() - 4 * HOUR),
      windowEnd: new Date(Date.now() - 2 * HOUR),
      resultsReleaseAt: new Date(Date.now() - HOUR),
    },
  });

const card = (user: string, examId: string) =>
  call(ctx, 'GET', `/api/v1/me/results/${examId}`, { cookie: cands[user]! });
const review = (user: string, examId: string) =>
  call(ctx, 'GET', `/api/v1/me/results/${examId}/review`, { cookie: cands[user]! });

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
  for (const n of ['ann', 'ben', 'cid', 'dee'])
    await createUser(ctx, { username: n, role: 'CANDIDATE' });
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
  for (const n of ['ann', 'ben', 'cid', 'dee']) cands[n] = await login(ctx, n, 'candidate');
  subjectId = (
    await ctx.prisma.subject.upsert({
      where: { code: 'PHYS' },
      create: { code: 'PHYS', name: 'Physics' },
      update: {},
    })
  ).id;
});

describe('main exam: nothing is visible until the release time (A7, C4)', () => {
  it('blocks report card, review and list; archive shows only that it was taken', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]);
    for (const r of [await card('ann', examId), await review('ann', examId)]) {
      expect(r.status).toBe(403);
      expect(r.body.code).toBe('RESULTS_NOT_RELEASED');
      expect(JSON.stringify(r.body)).not.toMatch(/score|correct(?!ion)|rank/i);
    }
    expect(
      (await call(ctx, 'GET', '/api/v1/me/results', { cookie: cands.ann! })).body.items,
    ).toEqual([]);
    const arch = (await call(ctx, 'GET', '/api/v1/me/archive', { cookie: cands.ann! })).body.items;
    expect(arch).toHaveLength(1);
    expect(arch[0]).toMatchObject({ examId, released: false });
    expect(arch[0].resultsAt).toBeTruthy();
    expect(JSON.stringify(arch)).not.toMatch(/score/i);
  });

  it('after the release time: scores, rank 1-2-2-4, averages, section results', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]); // 3 correct = 4.5
    await play('ben', examId, [1, 1, 0]); // 2 correct 1 wrong = 2.6
    await play('cid', examId, [0, 1, 1]); // 2 correct 1 wrong = 2.6
    await play('dee', examId, [null, null, null]); // all blank = 0
    await finish(examId);

    const a = (await card('ann', examId)).body;
    expect(a).toMatchObject({
      totalScore: 4.5,
      maxScore: 4.5,
      scorePercent: 100,
      correct: 3,
      wrong: 0,
      blank: 0,
      total: 3,
      percent: 100,
    });
    expect(a.rank).toEqual({ rank: 1, participants: 4, percentile: 75, status: 'FINAL' });
    expect(
      a.sections.map((s: { title: string; correct: number; total: number }) => [
        s.title,
        s.correct,
        s.total,
      ]),
    ).toEqual([
      ['Physics', 2, 2],
      ['Biology', 1, 1],
    ]);
    // Both sections sit under the same top-level topic: one grouped row (CR-01 §4).
    expect(a.topics).toHaveLength(1);
    expect(a.topics[0]).toMatchObject({
      topicId: subjectId,
      correct: 3,
      wrong: 0,
      blank: 0,
      total: 3,
      percent: 100,
    });
    expect(a.average).toBeCloseTo(2.425, 1); // (4.5 + 2.6 + 2.6 + 0) / 4
    expect(a.highest).toBe(4.5);
    expect(a.participants).toBe(4);
    expect(a.answerKeyAvailable).toBe(true);
    const ranks = Object.fromEntries(
      await Promise.all(
        ['ann', 'ben', 'cid', 'dee'].map(async (n) => [n, (await card(n, examId)).body.rank.rank]),
      ),
    );
    expect(ranks).toEqual({ ann: 1, ben: 2, cid: 2, dee: 4 });
    expect((await card('ben', examId)).body).toMatchObject({
      totalScore: 2.6,
      correct: 2,
      wrong: 1,
    });
    expect((await card('dee', examId)).body).toMatchObject({ totalScore: 0, blank: 3 });
    expect(
      (await call(ctx, 'GET', '/api/v1/me/results', { cookie: cands.ann! })).body.items[0],
    ).toMatchObject({ examId, rank: 1, participants: 4 });
  });

  it('review shows own answer, the correct answer and the explanation; strangers get nothing', async () => {
    const examId = await openExam();
    await play('ann', examId, [0, 1, null]);
    await finish(examId);
    const r = (await review('ann', examId)).body;
    expect(r.questions.map((q: { status: string }) => q.status)).toEqual([
      'wrong',
      'correct',
      'blank',
    ]);
    const q1 = r.questions[0];
    expect(q1.correctOptionId).toBe(q1.options[1].id);
    expect(q1.chosenOptionId).toBe(q1.options[0].id);
    expect(JSON.stringify(q1.explanation)).toContain('Because of Q1');
    expect(r.media.signature).toBeTruthy();
    // someone who never took the exam, and staff on the candidate route, get 404 / 403
    expect((await card('ben', examId)).status).toBe(404);
    expect(
      (await call(ctx, 'GET', `/api/v1/me/results/${examId}`, { cookie: designer })).status,
    ).toBe(403);
    expect((await call(ctx, 'GET', `/api/v1/me/results/${examId}`)).status).toBe(401);
  });

  it('an unfinished attempt past its deadline is closed on first read and can see results later', async () => {
    const examId = await openExam();
    const attemptId = await play('ann', examId, [1, null, null], false);
    await finish(examId);
    await ctx.prisma.$executeRawUnsafe(
      `UPDATE "attempts" SET "started_at" = now() - interval '5 hours', "deadline_at" = now() - interval '3 hours' WHERE id = '${attemptId}'`,
    );
    const c = await card('ann', examId);
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ correct: 1, blank: 2 });
  });
});

describe('instant mode (make-up style) and answer-key rules (CR4)', () => {
  it('results right after submit, no rank; the key follows its own rule', async () => {
    const examId = await openExam(
      {},
      {
        resultsRelease: 'INSTANT_AFTER_SUBMIT',
        rankingEnabled: false,
        answerKeyRelease: 'AFTER_WINDOW_END',
      },
    );
    const attemptId = await play('ann', examId, [1, 1, 1], false);
    expect((await card('ann', examId)).status).toBe(404); // not submitted yet: nothing exists to show
    await call(ctx, 'POST', `/api/v1/attempts/${attemptId}/submit`, { cookie: cands.ann! });
    const c = await card('ann', examId);
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ totalScore: 4.5, rank: null, answerKeyAvailable: false });
    const k = await review('ann', examId);
    expect(k.status).toBe(403);
    expect(k.body.code).toBe('ANSWER_KEY_NOT_RELEASED');
    await finish(examId);
    expect((await review('ann', examId)).status).toBe(200);
  });

  it('answer key NEVER stays closed even after the window', async () => {
    const examId = await openExam(
      {},
      { resultsRelease: 'INSTANT_AFTER_SUBMIT', rankingEnabled: false, answerKeyRelease: 'NEVER' },
    );
    await play('ann', examId, [1, 1, 1]);
    await finish(examId);
    expect((await card('ann', examId)).status).toBe(200);
    expect((await review('ann', examId)).body.code).toBe('ANSWER_KEY_NOT_RELEASED');
  });

  it('manual release: hidden until a Super Admin publishes (and only after the window for ranked exams)', async () => {
    const examId = await openExam({}, { resultsRelease: 'MANUAL_BY_ADMIN' });
    await play('ann', examId, [1, 1, 1]);
    await play('ben', examId, [1, 0, 0]);
    await finish(examId);
    expect((await card('ann', examId)).status).toBe(403); // release time passed, but it is manual
    expect(
      (
        await call(ctx, 'POST', `/api/v1/admin/exams/${examId}/results/publish`, {
          cookie: designer,
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/exams/${examId}/results/publish`, { cookie: admin }))
        .status,
    ).toBe(200);
    expect((await card('ann', examId)).body.rank).toMatchObject({ rank: 1, participants: 2 });
    expect((await card('ben', examId)).body.rank).toMatchObject({ rank: 2 });

    const early = await openExam({}, { resultsRelease: 'MANUAL_BY_ADMIN' });
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/exams/${early}/results/publish`, { cookie: admin }))
        .status,
    ).toBe(409);
  });

  it('custom coefficients and section weights decide the score (CR4)', async () => {
    const examId = await openExam({ scoreCorrect: 2, scoreWrong: -1, scoreBlank: 0.25 });
    await ctx.prisma.examSection.updateMany({
      where: { examId, title: 'Biology' },
      data: { weight: 2 },
    });
    await play('ann', examId, [1, 0, null]); // Physics: 2 − 1 = 1 ; Biology blank: 0.25 × 2 = 0.5
    await finish(examId);
    const c = (await card('ann', examId)).body;
    expect(c.sections.map((s: { score: number }) => s.score)).toEqual([1, 0.5]);
    expect(c.totalScore).toBe(1.5);
    expect(c.maxScore).toBe(8); // 2 × 2 + 2 × 1 × 2
    expect(c.scoring).toEqual({ correct: 2, wrong: -1, blank: 0.25 });
  });
});

describe('admin results and exports (A8)', () => {
  it('Super Admin sees the table with ranks; designers and candidates never do', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]);
    await play('ben', examId, [1, 1, 0]);
    await finish(examId);
    const r = await call(ctx, 'GET', `/api/v1/admin/exams/${examId}/results`, { cookie: admin });
    expect(r.status).toBe(200);
    expect(r.body.stats).toMatchObject({ started: 2, submitted: 2, scored: 2, highest: 4.5 });
    expect(
      r.body.items.map((i: { username: string; score: number }) => [i.username, i.score]),
    ).toEqual([
      ['ann', 4.5],
      ['ben', 2.6],
    ]);
    expect(JSON.stringify(r.body)).not.toMatch(/phone|\+98/);
    expect(
      (await call(ctx, 'GET', `/api/v1/admin/exams/${examId}/results`, { cookie: designer }))
        .status,
    ).toBe(403);
    expect(
      (await call(ctx, 'GET', `/api/v1/admin/exams/${examId}/results`, { cookie: cands.ann! }))
        .status,
    ).toBe(403);
    const q = await call(ctx, 'GET', `/api/v1/admin/exams/${examId}/results?q=ben`, {
      cookie: admin,
    });
    expect(q.body.items.map((i: { username: string }) => i.username)).toEqual(['ben']);
  });

  async function exportOf(examId: string, body: object) {
    const c = await call(ctx, 'POST', `/api/v1/admin/exams/${examId}/exports`, {
      cookie: admin,
      body,
    });
    expect(c.status).toBe(202);
    for (let i = 0; i < 100; i++) {
      const s = (await call(ctx, 'GET', `/api/v1/admin/exports/${c.body.id}`, { cookie: admin }))
        .body;
      if (s.status === 'COMPLETED' || s.status === 'FAILED') {
        if (s.status === 'FAILED') return { status: s.status, job: s, file: null };
        return {
          status: s.status,
          job: s,
          file: await call(ctx, 'GET', `/api/v1/admin/exports/${c.body.id}/download`, {
            cookie: admin,
          }),
        };
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('export did not finish');
  }

  it('Excel export holds one row per candidate with scores, ranks and no phone numbers', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]);
    await play('ben', examId, [1, 1, 0]);
    await finish(examId);
    const r = await exportOf(examId, { kind: 'RESULTS_XLSX' });
    expect(r.status).toBe('COMPLETED');
    expect(r.file!.headers['content-type']).toContain('spreadsheetml');
    expect(r.file!.headers['content-disposition']).toContain('.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.file!.raw as never);
    const ws = wb.getWorksheet('Results')!;
    const header = (ws.getRow(1).values as unknown[]).slice(1);
    expect(header.slice(0, 3)).toEqual(['Rank', 'Username', 'First name']);
    expect(header).toContain('Physics score');
    const body = ws.getRows(2, 2)!.map((row) => (row.values as unknown[]).slice(1));
    const col = (h: string) => header.indexOf(h);
    expect(header).toEqual(expect.arrayContaining(['University', 'IMAT score']));
    expect(body.map((x) => [x[col('Rank')], x[col('Username')], x[col('Score')]])).toEqual([
      [1, 'ann', 4.5],
      [2, 'ben', 2.6],
    ]);
    expect(JSON.stringify(header)).not.toMatch(/phone/i);
    // not for designers / candidates
    expect(
      (
        await call(ctx, 'POST', `/api/v1/admin/exams/${examId}/exports`, {
          cookie: designer,
          body: { kind: 'RESULTS_XLSX' },
        })
      ).status,
    ).toBe(403);
  });

  it('whole exam as JSON: settings, sections, questions, correct answers, explanations, no candidate data; not for designers', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]);
    const r = await exportOf(examId, { kind: 'EXAM_JSON', withAnswers: true });
    expect(r.status, JSON.stringify(r.job)).toBe('COMPLETED');
    expect(r.file!.headers['content-type']).toContain('application/json');
    expect(r.file!.headers['content-disposition']).toContain('.json');
    const j = JSON.parse(r.file!.raw.toString('utf8'));
    expect(j.format).toBe('exam-abad-exam/1');
    expect(j.questionCount).toBeGreaterThan(0);
    const q = j.sections[0].questions[0];
    expect(q.number).toBe(1);
    expect(q.options.length).toBeGreaterThanOrEqual(2);
    expect(q.correctLabel).toMatch(/^[A-G]$/);
    expect(j.exam.durationMinutes).toBeGreaterThan(0);
    // no candidate data and no internal ownership fields
    expect(JSON.stringify(j)).not.toMatch(/"(username|phone|nationalId|createdById)"/);
    expect(
      (
        await call(ctx, 'POST', `/api/v1/admin/exams/${examId}/exports`, {
          cookie: designer,
          body: { kind: 'EXAM_JSON' },
        })
      ).status,
    ).toBe(403);
  });

  it.skipIf(!hasChromium)(
    'PDFs: questions (with and without the answer key) and report cards',
    async () => {
      const examId = await openExam();
      await play('ann', examId, [1, 1, 1]);
      await play('ben', examId, [0, 1, null]);
      await finish(examId);
      for (const [body, name] of [
        [{ kind: 'QUESTIONS_PDF', withAnswers: false }, 'questions-'],
        [{ kind: 'QUESTIONS_PDF', withAnswers: true }, 'answer-key-'],
        [{ kind: 'REPORTCARD_PDF' }, 'report-cards-'],
      ] as const) {
        const r = await exportOf(examId, body);
        expect(r.status, JSON.stringify(r.job)).toBe('COMPLETED');
        expect(r.file!.raw.subarray(0, 5).toString()).toBe('%PDF-');
        expect(r.file!.raw.length).toBeGreaterThan(5_000);
        expect(r.file!.headers['content-disposition']).toContain(name);
      }
      const one = await ctx.prisma.attempt.findFirstOrThrow({
        where: { examId, user: { username: 'ben' } },
      });
      expect((await exportOf(examId, { kind: 'REPORTCARD_PDF', attemptId: one.id })).status).toBe(
        'COMPLETED',
      );
    },
    120_000,
  );
});

describe('client feedback: live correction, recalculate, IMAT score, universities', () => {
  type Q = { id: string; options: { id: string }[] };
  const roomQuestions = async (user: string, examId: string) => {
    const r = await call(ctx, 'POST', `/api/v1/me/exams/${examId}/attempt`, {
      cookie: cands[user]!,
    });
    return {
      s: r.body,
      qs: r.body.exam.sections.flatMap((x: { questions: Q[] }) => x.questions) as Q[],
    };
  };
  /** The bank question behind an exam-room question id, as the editor loads it. */
  const sourceOf = async (examQuestionId: string) => {
    const row = await ctx.prisma.examQuestion.findUniqueOrThrow({
      where: { id: examQuestionId },
      select: { questionVersion: { select: { questionId: true } } },
    });
    const r = await call(ctx, 'GET', `/api/v1/admin/questions/${row.questionVersion.questionId}`, {
      cookie: admin,
    });
    return r.body;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editBody = (q: any, over: object) => ({
    topicId: q.topic.id,
    status: 'READY',
    stem: q.currentVersion.stem,
    options: q.currentVersion.options,
    correctOptionId: q.currentVersion.correctOptionId,
    explanation: q.currentVersion.explanation,
    baseVersion: q.currentVersion.version,
    ...over,
  });
  const patchQuestion = (id: string, body: object) =>
    call(ctx, 'PUT', `/api/v1/admin/questions/${id}`, { cookie: admin, body });
  const stateOf = async (user: string, attemptId: string) =>
    (await call(ctx, 'GET', `/api/v1/attempts/${attemptId}`, { cookie: cands[user]! })).body;

  it('a correction reaches candidates already in the room; their answers stay attached', async () => {
    const examId = await openExam();
    const { s, qs } = await roomQuestions('ann', examId);
    const first = qs[0]!;
    const answerUrl = `/api/v1/attempts/${s.attemptId}/answers/${first.id}`;
    await call(ctx, 'PUT', answerUrl, {
      cookie: cands.ann!,
      body: { optionId: first.options[2]!.id, flagged: false, clientSeq: 1 },
    });

    // without the switch exams keep the old version
    const q = await sourceOf(first.id);
    expect((await patchQuestion(q.id, editBody(q, { stem: textDoc('Quiet change') }))).status).toBe(
      200,
    );
    expect((await stateOf('ann', s.attemptId)).contentRev).toBe(s.contentRev);

    const row = await ctx.prisma.examQuestion.findUniqueOrThrow({
      where: { id: first.id },
      select: { questionVersion: { select: { questionId: true } } },
    });
    const latest = (
      await call(ctx, 'GET', `/api/v1/admin/questions/${row.questionVersion.questionId}`, {
        cookie: admin,
      })
    ).body;
    const applied = await patchQuestion(
      latest.id,
      editBody(latest, { stem: textDoc('CORRECTED STEM'), applyToExams: true }),
    );
    expect(applied.status).toBe(200);
    const state = await stateOf('ann', s.attemptId);
    expect(state.contentRev).toBeGreaterThan(s.contentRev);
    expect(state.answers).toHaveLength(1);
    const after = await roomQuestions('ann', examId);
    expect(JSON.stringify(after.s.exam)).toContain('CORRECTED STEM');
    expect(after.qs[0]!.id).toBe(first.id);
    expect(after.qs[0]!.options.map((o) => o.id)).toEqual(first.options.map((o) => o.id));
    const save = await call(ctx, 'PUT', answerUrl, {
      cookie: cands.ann!,
      body: { optionId: first.options[1]!.id, flagged: false, clientSeq: 2 },
    });
    expect(save.status).toBe(200);
  });

  it('fixing the key and recalculating updates scores, ranks and the report card', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]); // all "B" = the original key
    await play('ben', examId, [2, 1, 1]);
    await finish(examId);
    const before = (await card('ann', examId)).body;
    expect(before.correct).toBe(3);
    expect(before.imatScore).toBe(4.5);
    expect(before.extremes).toMatchObject({ highestScore: 4.5, lowestScore: 2.6 });
    expect(before.sections[0].highestPercent).toBe(100);
    expect((await card('ben', examId)).body.rank.rank).toBe(2);

    // the right answer of the first question was really C
    const row = await ctx.prisma.examQuestion.findFirstOrThrow({
      where: { examId },
      orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
    });
    const q = await sourceOf(row.id);
    await patchQuestion(
      q.id,
      editBody(q, { correctOptionId: q.currentVersion.options[2].id, applyToExams: true }),
    );
    const url = `/api/v1/admin/exams/${examId}/recalculate`;
    const re = await call(ctx, 'POST', url, { cookie: admin });
    expect(re.status).toBe(202);
    const job = await waitFor(
      async () => (await call(ctx, 'GET', url, { cookie: admin })).body,
      (j) => j.state === 'DONE' || j.state === 'FAILED',
    );
    expect(job).toMatchObject({ state: 'DONE', done: 2, total: 2, changed: 2, republished: true });
    const ben = (await card('ben', examId)).body;
    const ann = (await card('ann', examId)).body;
    expect(ben.correct).toBe(3);
    expect(ben.rank.rank).toBe(1);
    expect(ann.correct).toBe(2);
    expect(ann.imatScore).toBe(2.6);
    expect(ann.rank.rank).toBe(2);
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'exam.recalculate' } });
    expect(audit?.entityId).toBe(examId);
    expect((await call(ctx, 'POST', url, { cookie: designer })).status).toBe(403);
  });

  it('the Super Admin sees every answer of an attempt even before release; others cannot', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 2, null]);
    const ann = await ctx.prisma.user.findUniqueOrThrow({ where: { username: 'ann' } });
    const url = `/api/v1/admin/users/${ann.id}/results/${examId}/answers`;
    const r = await call(ctx, 'GET', url, { cookie: admin });
    expect(r.status).toBe(200);
    expect(r.body.questions.map((q: { status: string }) => q.status)).toEqual([
      'correct',
      'wrong',
      'blank',
    ]);
    expect(r.body.questions[1].chosenOptionId).not.toBe(r.body.questions[1].correctOptionId);
    expect((await call(ctx, 'GET', url, { cookie: designer })).status).toBe(403);
    expect((await call(ctx, 'GET', url, { cookie: cands.ann! })).status).toBe(403);
  });

  it('the ranking filters by tags, sorts, and the exports hold exactly those rows', async () => {
    const examId = await openExam();
    const tag = async (name: string) =>
      (await ctx.prisma.tag.create({ data: { name: `${name} ${Date.now()}` } })).id;
    const fede = await tag('Federico II');
    const bologna = await tag('Bologna');
    const give = async (username: string, tagId: string) => {
      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { username } });
      await ctx.prisma.userTag.create({ data: { userId: u.id, tagId } });
    };
    await give('ann', bologna);
    await give('ben', fede);
    await play('ann', examId, [1, 1, 1]);
    await play('ben', examId, [1, 1, 0]);
    await finish(examId);
    const base = `/api/v1/admin/exams/${examId}/results`;
    const list = async (query = '') =>
      (await call(ctx, 'GET', `${base}${query}`, { cookie: admin })).body;
    const all = await list();
    expect(all.tags.map((u: { id: string }) => u.id).sort()).toEqual([bologna, fede].sort());
    const one = await list(`?tagIds=${fede}`);
    expect(one.items).toHaveLength(1);
    expect(one.total).toBe(1);
    expect(one.items[0]).toMatchObject({ username: 'ben', groupRank: 1, rank: 2, imatScore: 2.6 });
    expect(one.items[0].standing).toBeLessThan(5000);
    expect((await list(`?tagIds=${fede},${bologna}`)).items).toHaveLength(2);
    const byName = await list('?sort=name');
    const names = byName.items.map(
      (x: { lastName: string; firstName: string }) => `${x.lastName} ${x.firstName}`,
    );
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));

    const runExport = async (kind: string) => {
      const c = await call(ctx, 'POST', `/api/v1/admin/exams/${examId}/exports`, {
        cookie: admin,
        body: { kind, tagIds: [fede], sort: 'imat' },
      });
      expect(c.status).toBe(202);
      const job = await waitFor(
        async () =>
          (await call(ctx, 'GET', `/api/v1/admin/exports/${c.body.id}`, { cookie: admin })).body,
        (j) => j.status === 'COMPLETED' || j.status === 'FAILED',
      );
      expect(job.status).toBe('COMPLETED');
      return { id: c.body.id as string, job };
    };
    const xlsx = await runExport('RESULTS_XLSX');
    expect(xlsx.job.fileName).toMatch(
      /^ranking-results-test-federico-ii-\d+-\d{4}-\d{2}-\d{2}\.xlsx$/,
    );
    const file = await call(ctx, 'GET', `/api/v1/admin/exports/${xlsx.id}/download`, {
      cookie: admin,
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.raw as never);
    const ws = wb.getWorksheet('Results')!;
    expect(ws.rowCount).toBe(2);
    expect(JSON.stringify(ws.getRow(2).values)).toContain('ben');
    if (hasChromium) {
      const pdf = await runExport('RANKING_PDF');
      expect(pdf.job.fileName).toMatch(/^ranking-.*\.pdf$/);
    }
  });

  it('the report card has the per-subject table with the other participants, and follows the rules', async () => {
    const examId = await openExam();
    await play('ann', examId, [1, 1, 1]); // 3 right
    await play('ben', examId, [1, 0, null]); // 1 right, 1 wrong, 1 blank
    await finish(examId);
    const mine = (await card('ben', examId)).body;
    expect(mine.imatMax).toBe(4.5);
    expect(mine.table.map((x: { title: string }) => x.title)).toEqual([
      'Physics',
      'Biology',
      'Total',
    ]);
    const [physics, biology, total] = mine.table;
    // r = 0.4/1.5: physics (1 − 0.2667) / 2 = 36.67 %, biology blank = 0 %
    expect(physics).toMatchObject({
      percent: 36.67,
      outOf20: 7.33,
      rank: 2,
      standing: 4000,
      status: 'FAIR',
      imatPoints: 1.1,
    });
    expect(physics.others).toEqual({ lowest: 36.67, highest: 100, average: 68.33 });
    expect(biology).toMatchObject({ percent: 0, rank: 2, status: 'WEAK', blank: 1 });
    expect(total).toMatchObject({
      sectionId: null,
      questions: 3,
      correct: 1,
      wrong: 1,
      blank: 1,
      percent: 24.44,
      rank: 2,
      status: 'WEAK',
    });

    // the old platform's ratio, set by the admin
    const rules = { negativeRatio: 0.25, fairFrom: 25, goodFrom: 50, excellentFrom: 75 };
    const put = await call(ctx, 'PUT', '/api/v1/admin/site/results-rules', {
      cookie: admin,
      body: rules,
    });
    expect(put.status).toBe(200);
    const after = (await card('ben', examId)).body.table;
    expect(after[0].percent).toBe(37.5);
    expect(after[2]).toMatchObject({ percent: 25, status: 'FAIR' });
    expect(
      (
        await call(ctx, 'PUT', '/api/v1/admin/site/results-rules', {
          cookie: admin,
          body: { ...rules, goodFrom: 10 },
        })
      ).status,
    ).toBe(400);
    await call(ctx, 'PUT', '/api/v1/admin/site/results-rules', {
      cookie: admin,
      body: { ...rules, negativeRatio: 0.4 / 1.5 },
    });
  });

  it('the answer-sheet grid gives nothing of the key away before the key is released', async () => {
    const examId = await openExam({}, { answerKeyRelease: 'NEVER' });
    await play('ann', examId, [1, 2, null]);
    const url = `/api/v1/me/results/${examId}/sheet`;
    expect((await call(ctx, 'GET', url, { cookie: cands.ann! })).status).toBe(403);
    await finish(examId);
    const hidden = (await call(ctx, 'GET', url, { cookie: cands.ann! })).body;
    expect(hidden.keyAvailable).toBe(false);
    expect(hidden.questions.map((q: { chosen: number | null }) => q.chosen)).toEqual([1, 2, null]);
    expect(
      hidden.questions.every(
        (q: { correct: unknown; status: unknown }) => q.correct === null && q.status === null,
      ),
    ).toBe(true);
    expect(JSON.stringify(hidden)).not.toMatch(/correctOptionId/);
    await ctx.prisma.exam.update({
      where: { id: examId },
      data: { answerKeyRelease: 'WITH_RESULTS' },
    });
    // another process-wide cache may hold the release fields for a moment: they are read fresh each time
    const shown = (await call(ctx, 'GET', url, { cookie: cands.ann! })).body;
    expect(shown.keyAvailable).toBe(true);
    expect(shown.questions.map((q: { correct: number }) => q.correct)).toEqual([1, 1, 1]);
    expect(shown.questions.map((q: { status: string }) => q.status)).toEqual([
      'correct',
      'wrong',
      'blank',
    ]);
    expect(shown.questions[0].answeredAt).toBeTruthy();
  });

  it('removing a chosen option clears that answer and keeps the others', async () => {
    const examId = await openExam();
    const { s, qs } = await roomQuestions('ann', examId);
    for (const i of [0, 1])
      await call(ctx, 'PUT', `/api/v1/attempts/${s.attemptId}/answers/${qs[i]!.id}`, {
        cookie: cands.ann!,
        body: { optionId: qs[i]!.options[3]!.id, flagged: false, clientSeq: 1 },
      });
    const q = await sourceOf(qs[0]!.id);
    const r = await patchQuestion(
      q.id,
      editBody(q, { options: q.currentVersion.options.slice(0, 3), applyToExams: true }),
    );
    expect(r.status).toBe(200);
    const state = await stateOf('ann', s.attemptId);
    const chosen = new Map(
      state.answers.map((a: { examQuestionId: string; optionId: string | null }) => [
        a.examQuestionId,
        a.optionId,
      ]),
    );
    expect(chosen.get(qs[0]!.id)).toBeNull();
    expect(chosen.get(qs[1]!.id)).toBe(qs[1]!.options[3]!.id);
  });

  it('"Report a problem": the candidate asks, the Super Admin answers, the candidate sees it', async () => {
    const examId = await openExam();
    const post = (user: string, body: object) =>
      call(ctx, 'POST', `/api/v1/me/exams/${examId}/reports`, { cookie: cands[user]!, body });
    // not while the exam is still being taken, nor by someone who did not take it
    await play('ann', examId, [1], false);
    expect((await post('ann', { questionNumber: 1, message: 'Something' })).status).toBe(404);
    expect((await post('ben', { questionNumber: 1, message: 'Something' })).status).toBe(404);
    await play('ben', examId, [1, 1, 1]);
    expect((await post('ben', { questionNumber: 99, message: 'Something' })).status).toBe(400);
    const made = await post('ben', { questionNumber: 2, message: 'Option B looks wrong' });
    expect(made.status).toBe(201);
    const inbox = (await call(ctx, 'GET', '/api/v1/admin/reports', { cookie: admin })).body;
    expect(inbox.open).toBe(1);
    expect(inbox.items[0]).toMatchObject({ username: 'ben', questionNumber: 2, status: 'OPEN' });
    expect((await call(ctx, 'GET', '/api/v1/admin/reports', { cookie: designer })).status).toBe(
      403,
    );
    await call(ctx, 'PATCH', `/api/v1/admin/reports/${made.body.id}`, {
      cookie: admin,
      body: { status: 'ANSWERED', reply: 'You are right, fixed.' },
    });
    const mine = (await call(ctx, 'GET', '/api/v1/me/reports', { cookie: cands.ben! })).body;
    expect(mine.items[0]).toMatchObject({ status: 'ANSWERED', reply: 'You are right, fixed.' });
    expect(
      (await call(ctx, 'GET', '/api/v1/me/reports', { cookie: cands.ann! })).body.items,
    ).toHaveLength(0);
  });
});
