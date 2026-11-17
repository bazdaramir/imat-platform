import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { textDoc } from '@imat/content';
import { evaluateAccess, effectiveExamStatus } from '@imat/shared';
import { ExamsService } from '../src/exams/exams.service';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
let designer: string;
let phys: string;
let bio: string;

const HOUR = 3600_000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

async function question(
  subjectId: string,
  text: string,
): Promise<{ id: string; versionId: string }> {
  const r = await call(ctx, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId: subjectId,
      status: 'READY',
      stem: textDoc(text),
      options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({
        body: textDoc(`${label} for ${text}`),
      })),
      correctIndex: 1,
    },
  });
  expect(r.status).toBe(201);
  return { id: r.body.id, versionId: r.body.currentVersion.id };
}

async function createExam(
  title: string,
  sections: { subjectId: string; title: string; ids: string[] }[],
) {
  const e = (
    await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: { mode: 'blank', title },
    })
  ).body;
  const s = await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
    cookie: admin,
    body: {
      sections: sections.map((x) => ({
        topicId: x.subjectId,
        title: x.title,
        questionVersionIds: x.ids,
      })),
    },
  });
  expect(s.status).toBe(200);
  return s.body;
}

/** Window open now (started 1 h ago, ends in 5 h); results 1 h after the end. */
async function openNow(examId: string, extra: Record<string, unknown> = {}) {
  const r = await call(ctx, 'PATCH', `/api/v1/admin/exams/${examId}`, {
    cookie: admin,
    body: {
      windowStart: iso(-HOUR),
      windowEnd: iso(5 * HOUR),
      resultsReleaseAt: iso(6 * HOUR),
      ...extra,
    },
  });
  expect(r.status).toBe(200);
  return r.body;
}

const shape = (exam: {
  sections: {
    title: string;
    topic: { name: string } | null;
    questions: { questionVersionId: string }[];
  }[];
}) =>
  exam.sections.map((s) => ({
    title: s.title,
    subject: s.topic?.name,
    q: s.questions.map((q) => q.questionVersionId),
  }));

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
  phys = (
    await ctx.prisma.subject.upsert({
      where: { code: 'PHYS' },
      create: { code: 'PHYS', name: 'Physics' },
      update: {},
    })
  ).id;
  bio = (
    await ctx.prisma.subject.upsert({
      where: { code: 'BIO' },
      create: { code: 'BIO', name: 'Biology' },
      update: {},
    })
  ).id;
});

describe('creating exams (A4)', () => {
  it('from a template: sections, duration and scoring come from the template', async () => {
    const t = await ctx.prisma.examTemplate.upsert({
      where: { name: 'Mini template' },
      create: {
        name: 'Mini template',
        sections: {
          durationMinutes: 45,
          scoring: { correct: 2, wrong: -0.5, blank: 0 },
          sections: [
            { subjectCode: 'BIO', title: 'Biology', questionCount: 3 },
            { subjectCode: 'PHYS', title: 'Physics', questionCount: 2 },
          ],
        },
      },
      update: {},
    });
    const r = await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: designer,
      body: { mode: 'template', title: 'Mock 1', templateId: t.id },
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      status: 'DRAFT',
      kind: 'MAIN',
      durationMinutes: 45,
      scoreCorrect: 2,
      scoreWrong: -0.5,
      accessMode: 'OPT_OUT',
    });
    expect(r.body.sections.map((s: { title: string }) => s.title)).toEqual(['Biology', 'Physics']);
    expect(r.body.publishIssues).toContain('Section "Biology" has no questions.');
  });

  it('full copy is an exact snapshot (same immutable versions, order, rules) — later bank edits do not leak in', async () => {
    const q1 = await question(phys, 'Newton');
    const q2 = await question(phys, 'Kepler');
    const q3 = await question(bio, 'Mitosis');
    const src = await createExam('Mock A', [
      { subjectId: bio, title: 'Biology', ids: [q3.versionId] },
      { subjectId: phys, title: 'Physics', ids: [q2.versionId, q1.versionId] },
    ]);
    const tag = (
      await call(ctx, 'POST', '/api/v1/admin/tags', { cookie: admin, body: { name: 'Debtor' } })
    ).body;
    await call(ctx, 'PUT', `/api/v1/admin/exams/${src.id}/access`, {
      cookie: admin,
      body: { mode: 'OPT_OUT', tagIds: [tag.id] },
    });
    await call(ctx, 'PATCH', `/api/v1/admin/exams/${src.id}`, {
      cookie: admin,
      body: { durationMinutes: 90, scoreWrong: -0.5 },
    });

    // Edit a bank question after the source exam was built.
    await call(ctx, 'PUT', `/api/v1/admin/questions/${q1.id}`, {
      cookie: designer,
      body: {
        topicId: phys,
        status: 'READY',
        stem: textDoc('Newton (edited)'),
        options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ body: textDoc(label) })),
        correctIndex: 0,
      },
    });

    const copy = await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: { mode: 'copy', sourceExamId: src.id },
    });
    expect(copy.status).toBe(201);
    const srcNow = (await call(ctx, 'GET', `/api/v1/admin/exams/${src.id}`, { cookie: admin }))
      .body;
    expect(shape(copy.body)).toEqual(shape(srcNow));
    expect(copy.body).toMatchObject({
      title: 'Copy of Mock A',
      status: 'DRAFT',
      durationMinutes: 90,
      scoreWrong: -0.5,
      accessMode: 'OPT_OUT',
    });
    expect(copy.body.rules.map((r: { tag: { name: string } }) => r.tag.name)).toEqual(['Debtor']);
    const newton = copy.body.sections[1].questions[1];
    expect(newton.version).toBe(1);
    expect(newton.latestVersion).toBe(2); // the editor can see a newer version exists
  });

  it('compose: picks sections from several exams in the chosen order; duplicates are skipped', async () => {
    const [a, b, c] = [
      await question(phys, 'P1'),
      await question(phys, 'P2'),
      await question(bio, 'B1'),
    ];
    const e1 = await createExam('Exam 1', [
      { subjectId: phys, title: 'Physics', ids: [a.versionId, b.versionId] },
    ]);
    const e2 = await createExam('Exam 2', [
      { subjectId: bio, title: 'Biology', ids: [c.versionId] },
      { subjectId: phys, title: 'Physics again', ids: [b.versionId] },
    ]);
    const r = await call(ctx, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: {
        mode: 'compose',
        title: 'Composed',
        sectionIds: [e2.sections[0].id, e1.sections[0].id, e2.sections[1].id],
      },
    });
    expect(r.status).toBe(201);
    expect(shape(r.body)).toEqual([
      { title: 'Biology', subject: 'Biology', q: [c.versionId] },
      { title: 'Physics', subject: 'Physics', q: [a.versionId, b.versionId] },
      { title: 'Physics again', subject: 'Physics', q: [] },
    ]);
  });
});

describe('structure, settings and lifecycle', () => {
  it('reorders sections and questions; rejects duplicates', async () => {
    const [a, b, c] = [
      await question(phys, 'P1'),
      await question(phys, 'P2'),
      await question(bio, 'B1'),
    ];
    const e = await createExam('Order', [
      { subjectId: phys, title: 'Physics', ids: [a.versionId, b.versionId] },
      { subjectId: bio, title: 'Biology', ids: [c.versionId] },
    ]);
    const r = await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
      cookie: designer,
      body: {
        sections: [
          {
            id: e.sections[1].id,
            topicId: bio,
            title: 'Biology',
            questionVersionIds: [c.versionId, b.versionId],
          },
          {
            id: e.sections[0].id,
            topicId: phys,
            title: 'Physics',
            questionVersionIds: [a.versionId],
          },
        ],
      },
    });
    expect(shape(r.body)).toEqual([
      { title: 'Biology', subject: 'Biology', q: [c.versionId, b.versionId] },
      { title: 'Physics', subject: 'Physics', q: [a.versionId] },
    ]);
    const dup = await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
      cookie: admin,
      body: {
        sections: [{ topicId: phys, title: 'X', questionVersionIds: [a.versionId, a.versionId] }],
      },
    });
    expect(dup.status).toBe(400);
  });

  it('validates the schedule and blocks publishing until the exam is complete', async () => {
    const e = (
      await call(ctx, 'POST', '/api/v1/admin/exams', {
        cookie: admin,
        body: { mode: 'blank', title: 'Empty' },
      })
    ).body;
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
          cookie: admin,
          body: { windowStart: iso(5 * HOUR), windowEnd: iso(HOUR) },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
          cookie: admin,
          body: { windowEnd: iso(48 * HOUR), resultsReleaseAt: iso(30 * HOUR) },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
          cookie: admin,
          body: { displayTz: 'Mars/Olympus' },
        })
      ).status,
    ).toBe(400);
    const pub = await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
    expect(pub.status).toBe(400);
    expect(pub.body.issues.map((i: { message: string }) => i.message)).toContain(
      'Add at least one section.',
    );
    // Designers build exams but cannot publish or set access.
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: designer })).status,
    ).toBe(403);
    expect(
      (
        await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/access`, {
          cookie: designer,
          body: { mode: 'OPT_OUT' },
        })
      ).status,
    ).toBe(403);
  });

  it('publishing with auto make-up creates the make-up (same questions & rules, window after the main exam)', async () => {
    const a = await question(phys, 'P1');
    const e = await createExam('Main', [{ subjectId: phys, title: 'Physics', ids: [a.versionId] }]);
    const end = iso(30 * HOUR);
    const until = iso(24 * 10 * HOUR);
    await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
      cookie: admin,
      body: {
        windowStart: iso(24 * HOUR),
        windowEnd: end,
        resultsReleaseAt: end,
        autoMakeup: true,
        makeupUntil: until,
      },
    });
    const p = await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
    expect(p.status).toBe(200);
    expect(p.body.status).toBe('SCHEDULED');
    expect(p.body.makeups).toHaveLength(1);
    const m = (
      await call(ctx, 'GET', `/api/v1/admin/exams/${p.body.makeups[0].id}`, { cookie: admin })
    ).body;
    expect(m).toMatchObject({
      kind: 'MAKEUP',
      parentExamId: e.id,
      status: 'SCHEDULED',
      resultsReleaseAt: null,
      windowStart: end,
      windowEnd: until,
    });
    expect(shape(m)).toEqual(shape(p.body));
    // A7: a make-up shows its report card right after each attempt, with no rank.
    const row = await ctx.prisma.exam.findUniqueOrThrow({ where: { id: m.id } });
    expect(row).toMatchObject({
      resultsRelease: 'INSTANT_AFTER_SUBMIT',
      rankingEnabled: false,
      excludeParentParticipants: true,
    });
    // Unpublish → draft; publishing again does not create a second make-up.
    await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/unpublish`, { cookie: admin });
    const again = await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
    expect(again.body.makeups).toHaveLength(1);
  });

  it('locks questions/access once the window opens; the window can only be extended', async () => {
    const a = await question(phys, 'P1');
    const e = await createExam('Live', [{ subjectId: phys, title: 'Physics', ids: [a.versionId] }]);
    await openNow(e.id);
    const pub = await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
    expect(pub.body.status).toBe('OPEN');
    expect(pub.body.editable).toEqual({ structure: false, access: false, schedule: false });
    expect(
      (
        await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
          cookie: admin,
          body: { sections: [] },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(ctx, 'PUT', `/api/v1/admin/exams/${e.id}/access`, {
          cookie: admin,
          body: { mode: 'OPT_IN' },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
          cookie: admin,
          body: { durationMinutes: 10 },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
          cookie: admin,
          body: { windowEnd: iso(HOUR) },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
          cookie: admin,
          body: { windowEnd: iso(5.5 * HOUR) },
        })
      ).status,
    ).toBe(200);
    expect(
      (await call(ctx, 'DELETE', `/api/v1/admin/exams/${e.id}`, { cookie: admin })).status,
    ).toBe(409);
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/archive`, { cookie: admin })).status,
    ).toBe(409);
  });

  it('the lifecycle job materializes SCHEDULED → OPEN → CLOSED', async () => {
    const a = await question(phys, 'P1');
    const e = await createExam('Clock', [
      { subjectId: phys, title: 'Physics', ids: [a.versionId] },
    ]);
    await openNow(e.id);
    await call(ctx, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin });
    const svc = ctx.app.get(ExamsService);
    expect(await svc.lifecycleTick()).toEqual({ opened: 1, closed: 0 });
    expect((await ctx.prisma.exam.findUniqueOrThrow({ where: { id: e.id } })).status).toBe('OPEN');
    expect(await svc.lifecycleTick(new Date(Date.now() + 6 * HOUR))).toEqual({
      opened: 0,
      closed: 1,
    });
    expect((await ctx.prisma.exam.findUniqueOrThrow({ where: { id: e.id } })).status).toBe(
      'CLOSED',
    );
    expect(
      await ctx.prisma.syncOutbox.count({ where: { entity: 'exams', entityId: e.id } }),
    ).toBeGreaterThan(0);
  });
});

describe('access matrix: candidates see only exams enabled for them (A2, A7, C5, §3.6)', () => {
  it('tags, users, opt-in/opt-out, make-up exclusion and home region', async () => {
    const t1405 = (
      await call(ctx, 'POST', '/api/v1/admin/tags', {
        cookie: admin,
        body: { name: 'Intake 1405' },
      })
    ).body.id;
    const tDebt = (
      await call(ctx, 'POST', '/api/v1/admin/tags', { cookie: admin, body: { name: 'Debtor' } })
    ).body.id;
    const mk = async (
      username: string,
      tags: string[],
      o: { homeRegion?: 'IR' | 'INTL'; status?: 'ACTIVE' | 'DISABLED' } = {},
    ) => {
      const u = await createUser(ctx, { username, status: o.status });
      await ctx.prisma.user.update({
        where: { id: u.id },
        data: {
          homeRegion: o.homeRegion ?? 'IR',
          tags: { create: tags.map((tagId) => ({ tagId })) },
        },
      });
      return u.id;
    };
    const ids = {
      alice: await mk('alice', [t1405]),
      bob: await mk('bob', [t1405, tDebt]),
      carol: await mk('carol', []),
      dario: await mk('dario', [t1405], { homeRegion: 'INTL' }),
      erin: await mk('erin', [t1405], { status: 'DISABLED' }),
    };
    const q = await question(phys, 'P1');

    // 1) Main exam, opt-out excluding Debtor, with an auto make-up.
    const main = await createExam('Main (no debtors)', [
      { subjectId: phys, title: 'Physics', ids: [q.versionId] },
    ]);
    await openNow(main.id, { autoMakeup: true, makeupUntil: iso(72 * HOUR) });
    await call(ctx, 'PUT', `/api/v1/admin/exams/${main.id}/access`, {
      cookie: admin,
      body: { mode: 'OPT_OUT', tagIds: [tDebt] },
    });
    const pub = await call(ctx, 'POST', `/api/v1/admin/exams/${main.id}/publish`, {
      cookie: admin,
    });
    expect(pub.status).toBe(200);
    const makeupId: string = pub.body.makeups[0].id;
    // Make-up window = after main end; move it to "now" to check visibility.
    await ctx.prisma.exam.update({
      where: { id: makeupId },
      data: { windowStart: new Date(Date.now() - HOUR) },
    });

    // 2) Opt-in exam: tag 1405 + carol individually.
    const optIn = await createExam('Opt-in', [
      { subjectId: phys, title: 'Physics', ids: [q.versionId] },
    ]);
    await openNow(optIn.id);
    await call(ctx, 'PUT', `/api/v1/admin/exams/${optIn.id}/access`, {
      cookie: admin,
      body: { mode: 'OPT_IN', tagIds: [t1405], userIds: [ids.carol] },
    });
    await call(ctx, 'POST', `/api/v1/admin/exams/${optIn.id}/publish`, { cookie: admin });

    // 3) Opt-in, nobody but bob.
    const bobOnly = await createExam('Bob only', [
      { subjectId: phys, title: 'Physics', ids: [q.versionId] },
    ]);
    await openNow(bobOnly.id);
    await call(ctx, 'PUT', `/api/v1/admin/exams/${bobOnly.id}/access`, {
      cookie: admin,
      body: { mode: 'OPT_IN', userIds: [ids.bob] },
    });
    await call(ctx, 'POST', `/api/v1/admin/exams/${bobOnly.id}/publish`, { cookie: admin });

    // 4) A draft is invisible to everyone.
    await createExam('Draft', [{ subjectId: phys, title: 'Physics', ids: [q.versionId] }]);

    // Alice took the main exam → excluded from its make-up.
    await ctx.prisma.attempt.create({
      data: {
        examId: main.id,
        userId: ids.alice,
        region: 'IR',
        deadlineAt: new Date(Date.now() + HOUR),
      },
    });

    const expected: Record<string, string[]> = {
      alice: ['Main (no debtors)', 'Opt-in'],
      bob: ['Main (no debtors) — Make-up', 'Bob only', 'Opt-in'].sort(),
      carol: ['Main (no debtors)', 'Main (no debtors) — Make-up', 'Opt-in'],
      dario: ['Main (no debtors)', 'Main (no debtors) — Make-up', 'Opt-in'],
    };
    expected.bob = ['Bob only', 'Opt-in']; // bob is a debtor: excluded from main and its make-up (same rules)

    const seen: Record<
      string,
      { title: string; canStart: boolean; reason: string; homeSiteUrl: string | null }[]
    > = {};
    for (const name of ['alice', 'bob', 'carol', 'dario'] as const) {
      const cookie = await login(ctx, name, 'candidate');
      const r = await call(ctx, 'GET', '/api/v1/me/exams', { cookie });
      expect(r.status).toBe(200);
      seen[name] = r.body.items;
      expect(r.body.items.map((i: { title: string }) => i.title).sort(), name).toEqual(
        [...expected[name]!].sort(),
      );
    }
    // Home region: dario (INTL) sees the exams but must start them on his own site.
    for (const i of seen.dario!)
      expect(i).toMatchObject({ canStart: false, reason: 'OTHER_REGION' });
    for (const i of seen.carol!)
      expect(i).toMatchObject({ canStart: true, reason: 'OK', homeSiteUrl: null });
    // Disabled users cannot sign in at all; their listing would be empty.
    expect(
      (
        await call(ctx, 'POST', '/api/v1/auth/login', {
          body: { username: 'erin', password: 'Password123' },
        })
      ).status,
    ).toBe(403);

    // A non-eligible exam is a 404 (no information leak).
    const bobCookie = await login(ctx, 'bob', 'candidate');
    expect(
      (await call(ctx, 'GET', `/api/v1/me/exams/${main.id}`, { cookie: bobCookie })).status,
    ).toBe(404);
    expect(
      (await call(ctx, 'GET', `/api/v1/me/exams/${bobOnly.id}`, { cookie: bobCookie })).status,
    ).toBe(200);

    // The SQL listing agrees with the shared rule for every (user, exam) pair.
    const exams = await ctx.prisma.exam.findMany({
      where: { deletedAt: null },
      include: { accessRules: true },
    });
    for (const [name, id] of Object.entries(ids)) {
      if (name === 'erin') continue;
      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { id }, include: { tags: true } });
      for (const e of exams) {
        const tookParent = e.parentExamId
          ? (await ctx.prisma.attempt.count({ where: { examId: e.parentExamId, userId: id } })) > 0
          : false;
        const d = evaluateAccess(
          {
            kind: e.kind,
            accessMode: e.accessMode,
            rules: e.accessRules,
            status: effectiveExamStatus(e),
          },
          {
            id,
            role: u.role,
            status: u.status,
            homeRegion: u.homeRegion,
            tagIds: u.tags.map((t) => t.tagId),
          },
          { region: 'IR', tookParentExam: tookParent },
        );
        expect(
          seen[name]!.some((i) => i.title === e.title),
          `${name} / ${e.title}`,
        ).toBe(d.visible);
      }
    }

    // Live "who can access" preview matches: main exam = everyone but debtors (alice, carol, dario).
    const prev = await call(
      ctx,
      'GET',
      `/api/v1/admin/exams/${main.id}/access-preview?mode=OPT_OUT&tagIds=${tDebt}`,
      { cookie: admin },
    );
    expect(prev.body).toMatchObject({ eligible: 3, byRegion: { IR: 2, INTL: 1 } });
    const prevMakeup = await call(
      ctx,
      'GET',
      `/api/v1/admin/exams/${makeupId}/access-preview?mode=OPT_OUT&tagIds=${tDebt}`,
      { cookie: admin },
    );
    expect(prevMakeup.body.eligible).toBe(2); // alice took the main exam
    expect(
      (
        await call(ctx, 'GET', `/api/v1/admin/exams/${main.id}/access-preview?mode=OPT_OUT`, {
          cookie: designer,
        })
      ).status,
    ).toBe(403);
  });
});
