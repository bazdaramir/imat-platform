import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { importExams, parseKeyCsv } from '../src/import-exams';
import { retireDemo, DEMO_EXAM_TITLES } from '../src/retire-demo';
import { QuestionsService } from '../src/questions/questions.service';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
let admin: string;
let dir: string;

const p = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const q = (n: number) => ({
  n,
  stem: p(`Imported question ${n}`),
  options: ['A', 'B', 'C', 'D', 'E'].map((l) => p(`Option ${l}`)),
  missingFigures: n === 2 ? ['figure.png'] : [],
});
const source = {
  title: 'IMAT Mock Exam 1',
  sourceFile: 'printform.html',
  durationMinutes: 100,
  sections: [
    { key: 'LOGIC', title: 'Logical reasoning & general knowledge', from: 1, to: 2 },
    { key: 'BIO', title: 'Biology', from: 3, to: 4 },
  ],
  questions: [1, 2, 3, 4].map(q),
};

beforeAll(async () => {
  ctx = await startApp();
  dir = mkdtempSync(join(tmpdir(), 'exams-'));
  writeFileSync(join(dir, 'mock-01.json'), JSON.stringify(source));
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  admin = await login(ctx, 'boss', 'admin');
});

const qs = () => ctx.app.get(QuestionsService) as never;

describe('answer key as CSV', () => {
  it('reads q,answer pairs in any order and refuses gaps, repeats and unknown lines', () => {
    expect(parseKeyCsv('q,answer\r\n2,c\r\n1,B\r\n"3";"D"\r\n', 3, 'mock-01')).toBe('BCD');
    expect(() => parseKeyCsv('1,A\n3,B', 3, 'mock-01')).toThrow(/question\(s\) 2/);
    expect(() => parseKeyCsv('1,A\n1,B', 2, 'mock-01')).toThrow(/twice/);
    expect(() => parseKeyCsv('1,Z', 1, 'mock-01')).toThrow(/line 1/);
    expect(() => parseKeyCsv('5,A', 4, 'mock-01')).toThrow(/no question 5/);
  });
});

describe('importing the previous platform’s exams', () => {
  it('creates a draft exam with sections, questions without a key (draft, tagged) and does not run twice', async () => {
    await importExams(ctx.prisma, qs(), dir);
    const exam = await ctx.prisma.exam.findFirstOrThrow({
      where: { title: 'IMAT Mock Exam 1', deletedAt: null },
      include: { sections: { include: { questions: true }, orderBy: { sortOrder: 'asc' } } },
    });
    expect(exam.status).toBe('DRAFT');
    expect(exam.durationMinutes).toBe(100);
    expect(exam.sections.map((s) => [s.title, s.questions.length])).toEqual([
      ['Logical reasoning & general knowledge', 2],
      ['Biology', 2],
    ]);
    const qn = await ctx.prisma.question.findMany({ include: { tags: true } });
    expect(qn).toHaveLength(4);
    expect(qn.every((x) => x.status === 'DRAFT')).toBe(true);
    expect(qn.every((x) => x.tags.some((t) => t.tag === 'no-answer-key'))).toBe(true);
    expect(qn.filter((x) => x.tags.some((t) => t.tag === 'missing-figure'))).toHaveLength(1);

    await importExams(ctx.prisma, qs(), dir); // second run: nothing new
    expect(await ctx.prisma.exam.count({ where: { title: 'IMAT Mock Exam 1' } })).toBe(1);
    expect(await ctx.prisma.question.count()).toBe(4);
  });

  it('such an exam cannot be published until it has an answer key', async () => {
    await importExams(ctx.prisma, qs(), dir);
    const exam = await ctx.prisma.exam.findFirstOrThrow({ where: { title: 'IMAT Mock Exam 1' } });
    const r = await call(ctx, 'POST', `/api/v1/admin/exams/${exam.id}/publish`, { cookie: admin });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('answer key');
  });

  it('an answer key replaces the unkeyed draft with READY questions that carry the right answers', async () => {
    await importExams(ctx.prisma, qs(), dir);
    writeFileSync(join(dir, 'keys.json'), JSON.stringify({ 'mock-01': 'BCDA' }));
    await importExams(ctx.prisma, qs(), dir);
    const exams = await ctx.prisma.exam.findMany({
      where: { title: 'IMAT Mock Exam 1', deletedAt: null },
    });
    expect(exams).toHaveLength(1);
    const live = await ctx.prisma.question.findMany({
      where: { deletedAt: null },
      include: { currentVersion: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(live).toHaveLength(4);
    expect(live.every((x) => x.status === 'READY')).toBe(true);
    const letters = live.map((x) => {
      const opts = x.currentVersion!.options as { id: string }[];
      return 'ABCDE'[opts.findIndex((o) => o.id === x.currentVersion!.correctOptionId)];
    });
    expect(letters.join('')).toBe('BCDA');
    writeFileSync(join(dir, 'keys.json'), JSON.stringify({ 'mock-01': 'BC' }));
    await expect(importExams(ctx.prisma, qs(), dir)).rejects.toThrow(/answer key has 2 letters/); // a wrong-length key is refused
    writeFileSync(join(dir, 'keys.json'), '{}');
  });
});

describe('retiring the demo content', () => {
  it('dry run changes nothing; --content --yes removes only the showcase exams and questions', async () => {
    const author = await ctx.prisma.user.findFirstOrThrow({ where: { username: 'boss' } });
    const topic = await ctx.prisma.topic.findFirstOrThrow({ where: { parentId: null } });
    const demoExam = await ctx.prisma.exam.create({
      data: {
        title: DEMO_EXAM_TITLES[0]!,
        windowStart: new Date(),
        windowEnd: new Date(Date.now() + 3600_000),
        durationMinutes: 60,
        createdById: author.id,
      },
    });
    const realExam = await ctx.prisma.exam.create({
      data: {
        title: 'IMAT Mock Exam 7',
        windowStart: new Date(),
        windowEnd: new Date(Date.now() + 3600_000),
        durationMinutes: 100,
        createdById: author.id,
      },
    });
    const made = await (
      ctx.app.get(QuestionsService) as unknown as {
        create: (a: unknown, b: unknown) => Promise<{ id: string }>;
      }
    ).create(
      {
        topicId: topic.id,
        status: 'READY',
        tags: ['showcase'],
        stem: p('demo'),
        options: ['a', 'b', 'c'].map((t) => ({ body: p(t) })),
        correctIndex: 0,
      },
      { auth: { userId: author.id, username: 'boss', role: 'SUPER_ADMIN' }, ip: 'test' },
    );
    const dry = await retireDemo(ctx.prisma, { yes: false, content: true });
    expect(dry.exams).toEqual([DEMO_EXAM_TITLES[0]]);
    expect(dry.questions).toBe(1);
    expect(
      (await ctx.prisma.exam.findUniqueOrThrow({ where: { id: demoExam.id } })).deletedAt,
    ).toBeNull();

    await retireDemo(ctx.prisma, { yes: true, content: true, owner: 'boss' });
    expect(
      (await ctx.prisma.exam.findUniqueOrThrow({ where: { id: demoExam.id } })).deletedAt,
    ).not.toBeNull();
    expect(
      (await ctx.prisma.exam.findUniqueOrThrow({ where: { id: realExam.id } })).deletedAt,
    ).toBeNull();
    expect(
      (await ctx.prisma.question.findUniqueOrThrow({ where: { id: made.id } })).deletedAt,
    ).not.toBeNull();
  });
});

describe('retiring demo accounts', () => {
  it('keeps the named accounts and the owner, retires the rest, and never leaves zero Super Admins', async () => {
    await createUser(ctx, { username: 'leila.moradi', role: 'SUPER_ADMIN' });
    await createUser(ctx, { username: 'sara.ahmadi', role: 'CANDIDATE' });
    await createUser(ctx, { username: 'ali.ghasemi', role: 'CANDIDATE' });
    await createUser(ctx, { username: 'e2e.something', role: 'CANDIDATE' });
    const dry = await retireDemo(ctx.prisma, {
      yes: false,
      content: false,
      owner: 'boss',
      keep: ['leila.moradi', 'sara.ahmadi'],
    });
    expect(dry.accounts.sort()).toEqual(['ali.ghasemi', 'e2e.something']);
    await retireDemo(ctx.prisma, {
      yes: true,
      content: false,
      owner: 'boss',
      keep: ['leila.moradi', 'sara.ahmadi'],
    });
    const live = (await ctx.prisma.user.findMany({ where: { deletedAt: null } }))
      .map((u) => u.username)
      .sort();
    expect(live).toEqual(['boss', 'leila.moradi', 'sara.ahmadi']);
    // the owner is never retired even when listed nowhere
    const again = await retireDemo(ctx.prisma, { yes: true, content: false, owner: 'boss' });
    expect(again.accounts.sort()).toEqual(['leila.moradi', 'sara.ahmadi']);
    expect(
      (await ctx.prisma.user.findFirstOrThrow({ where: { username: 'boss' } })).deletedAt,
    ).toBeNull();
  });
});
