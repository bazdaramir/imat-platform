/**
 * Load-test support (CR5). Two commands, run against the SAME database the stack uses:
 *
 *   node dist/loadtest.js seed     creates LT_USERS fake candidates (lt.0001 …) and one open exam
 *                                  "LOADTEST exam" with LT_QUESTIONS questions
 *   node dist/loadtest.js verify   checks that every answer the k6 run saved is in the database
 *
 * Everything is fake. k6 picks each answer with `answerIndex()` below (also mirrored in
 * loadtest/exam-day.js), so `verify` can recompute exactly what must be stored.
 */
import * as argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';

const USERS = Number(process.env.LT_USERS ?? 1000);
const QUESTIONS = Number(process.env.LT_QUESTIONS ?? 60);
const PASSWORD = process.env.LT_PASSWORD ?? 'LoadTest123';
const TITLE = 'LOADTEST exam';

/** Final answer of virtual user `vu` (1-based) for question number `q` (1-based). */
export const answerIndex = (vu: number, q: number, options: number): number =>
  (vu * 7 + q * 3) % options;

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

async function seed(prisma: PrismaClient) {
  const admin = await prisma.user.findFirstOrThrow({
    where: { role: 'SUPER_ADMIN', deletedAt: null },
  });
  let topic = await prisma.topic.findFirst({
    where: { parentId: null, archivedAt: null },
    orderBy: { sortOrder: 'asc' },
  });
  if (!topic) {
    const s = await prisma.subject.create({ data: { code: 'LT', name: 'Load test' } });
    topic = await prisma.topic.findUnique({ where: { id: s.id } });
  }
  if (!topic) throw new Error('No topic available for the load test.');
  const topicId = topic.id;

  const hash = await argon2.hash(PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const data = Array.from({ length: USERS }, (_, i) => ({
    username: `lt.${String(i + 1).padStart(4, '0')}`,
    firstName: 'Load',
    lastName: `Tester ${i + 1}`,
    role: 'CANDIDATE' as const,
    status: 'ACTIVE' as const,
    homeRegion: 'IR' as const,
    passwordHash: hash,
  }));
  const made = await prisma.user.createMany({ data, skipDuplicates: true });

  await prisma.$transaction(
    async (tx) => {
      const exam = await tx.exam.create({
        data: {
          title: TITLE,
          kind: 'MAIN',
          status: 'SCHEDULED',
          windowStart: new Date(Date.now() - 3600_000),
          windowEnd: new Date(Date.now() + 8 * 3600_000),
          resultsReleaseAt: new Date(Date.now() + 9 * 3600_000),
          durationMinutes: 120,
          createdById: admin.id,
        },
      });
      const section = await tx.examSection.create({
        data: {
          examId: exam.id,
          topicId,
          title: 'Load test',
          sortOrder: 0,
        },
      });
      for (let n = 1; n <= QUESTIONS; n++) {
        const q = await tx.question.create({
          data: {
            topicId,
            status: 'READY',
            createdById: admin.id,
          },
        });
        const options = Array.from({ length: 5 }, (_, i) => ({
          id: crypto.randomUUID(),
          body: doc(`Option ${'ABCDE'[i]} for load-test question ${n}`),
        }));
        const vid = crypto.randomUUID();
        await tx.$executeRaw`
      INSERT INTO "question_versions"
        ("id", "question_id", "version", "stem", "options", "correct_option_id", "created_by", "created_at", "updated_at")
      VALUES (${vid}::uuid, ${q.id}::uuid, 1, ${JSON.stringify(doc(`Load-test question ${n}. I am Mani.`))}::jsonb,
        ${JSON.stringify(options)}::jsonb, ${options[n % 5]!.id}::uuid, ${admin.id}::uuid, now(), now())`;
        await tx.question.update({ where: { id: q.id }, data: { currentVersionId: vid } });
        await tx.examQuestion.create({
          data: { examId: exam.id, sectionId: section.id, questionVersionId: vid, sortOrder: n },
        });
      }
      console.log(
        JSON.stringify({
          examId: exam.id,
          usersCreated: made.count,
          users: USERS,
          questions: QUESTIONS,
          password: PASSWORD,
        }),
      );
    },
    { timeout: 120_000 },
  ); // all or nothing: a failed seed leaves no half-built exam
}

async function verify(prisma: PrismaClient) {
  const exam = await prisma.exam.findFirstOrThrow({
    where: { title: TITLE },
    orderBy: { createdAt: 'desc' },
  });
  const eqs = await prisma.examQuestion.findMany({
    where: { examId: exam.id },
    orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { id: 'asc' }],
    select: { id: true, questionVersion: { select: { options: true } } },
  });
  const attempts = await prisma.attempt.findMany({
    where: { examId: exam.id },
    select: {
      id: true,
      submittedAt: true,
      submitReason: true,
      user: { select: { username: true } },
    },
  });
  const answers = await prisma.attemptAnswer.findMany({
    where: { attemptId: { in: attempts.map((a) => a.id) } },
    select: { attemptId: true, examQuestionId: true, optionId: true, clientSeq: true },
  });
  const byKey = new Map(answers.map((a) => [`${a.attemptId}:${a.examQuestionId}`, a]));
  const expectedFinalSeq = Number(process.env.LT_FINAL_SEQ ?? 2);

  let expected = 0;
  let ok = 0;
  let missing = 0;
  let wrong = 0;
  let stale = 0;
  for (const a of attempts) {
    const vu = Number(a.user.username.split('.')[1]);
    eqs.forEach((eq, i) => {
      expected += 1;
      const row = byKey.get(`${a.id}:${eq.id}`);
      if (!row) return void (missing += 1);
      const opts = eq.questionVersion.options as { id: string }[];
      const want = opts[answerIndex(vu, i + 1, opts.length)]!.id;
      if (row.clientSeq < expectedFinalSeq) stale += 1;
      else if (row.optionId !== want) wrong += 1;
      else ok += 1;
    });
  }
  const out = {
    exam: exam.id,
    attempts: attempts.length,
    submitted: attempts.filter((a) => a.submittedAt).length,
    submitReasons: attempts.reduce<Record<string, number>>((m, a) => {
      const k = a.submitReason ?? 'OPEN';
      m[k] = (m[k] ?? 0) + 1;
      return m;
    }, {}),
    expectedAnswers: expected,
    stored: ok,
    lost: missing,
    stale,
    wrong,
    duplicates:
      answers.length - new Set(answers.map((a) => `${a.attemptId}:${a.examQuestionId}`)).size,
  };
  console.log(JSON.stringify(out, null, 2));
  if (missing + stale + wrong > 0 || out.duplicates > 0) process.exitCode = 1;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const cmd = process.argv[2];
    if (cmd === 'seed') await seed(prisma);
    else if (cmd === 'verify') await verify(prisma);
    else throw new Error('usage: node dist/loadtest.js seed|verify');
  } finally {
    await prisma.$disconnect();
  }
}
if (require.main === module) void main();
