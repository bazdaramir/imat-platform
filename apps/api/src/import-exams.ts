import 'reflect-metadata';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';

/**
 * Loads the exams in `data/exams/mock-*.json` (made by `tools/parse-eazm.mjs` from the printed pages of the previous
 * platform) into the question bank and the exam list.
 *
 *   node dist/import-exams.js
 *
 * The printed pages carry NO answer key. Until there is one for an exam — a CSV file `mock-01.key.csv` with the
 * columns `q,answer`, or an entry in `data/exams/keys.json` (`{"mock-01": "BCDAE…"}`) — its questions are stored as DRAFT with the first option as a placeholder, tagged
 * `no-answer-key`, and the exam cannot be published (exams.service refuses it). When a key appears for an exam that
 * is still a draft, the imported copy is replaced by a keyed one (questions READY). Exams that already exist are
 * skipped, so running it on every start is safe.
 */
const NO_KEY = 'no-answer-key';
const ROOT_CODES = new Set(['LOGIC', 'BIO', 'CHEM', 'MATH', 'PHYS']);

interface SourceQuestion {
  n: number;
  stem: unknown;
  options: unknown[];
  missingFigures: string[];
}
interface SourceExam {
  title: string;
  sourceFile: string;
  durationMinutes: number;
  sections: { key: string; title: string; from: number; to: number }[];
  questions: SourceQuestion[];
}

/**
 * A key as CSV: one "question number, letter" pair per line (a `q,answer` header is optional). Every question
 * must appear exactly once, so a skipped or repeated line cannot shift the answers.
 */
export function parseKeyCsv(text: string, questions: number, id: string): string {
  const key: (string | undefined)[] = Array.from({ length: questions });
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || /^q\s*[,;]\s*answer$/i.test(line)) continue;
    const m = /^"?(\d+)"?\s*[,;]\s*"?([A-Ga-g])"?$/.exec(line);
    if (!m)
      throw new Error(`${id}.key.csv line ${i + 1}: expected "number,letter", found "${line}".`);
    const n = Number(m[1]);
    if (n < 1 || n > questions)
      throw new Error(`${id}.key.csv line ${i + 1}: there is no question ${n}.`);
    if (key[n - 1]) throw new Error(`${id}.key.csv: question ${n} appears twice.`);
    key[n - 1] = m[2]!.toUpperCase();
  }
  const missing = key.flatMap((v, i) => (v ? [] : [i + 1]));
  if (missing.length)
    throw new Error(`${id}.key.csv: no answer for question(s) ${missing.join(', ')}.`);
  return key.join('');
}

type QuestionsApi = {
  create: (input: never, actor: never) => Promise<{ currentVersion: { id: string } }>;
};

export async function importExams(
  prisma: PrismaClient,
  qs: QuestionsApi,
  dir?: string,
): Promise<void> {
  const base = dir ?? process.env.EXAMS_DATA_DIR ?? path.join(process.cwd(), 'data', 'exams');
  let files: string[];
  try {
    files = (await fs.readdir(base)).filter((f) => /^mock-\d+\.json$/.test(f)).sort();
  } catch {
    console.log(`No exam data folder at ${base} — nothing to import.`);
    return;
  }
  if (!files.length) return;
  let keys: Record<string, string> = {};
  try {
    keys = JSON.parse(await fs.readFile(path.join(base, 'keys.json'), 'utf8'));
  } catch {
    /* no keys yet */
  }

  const admin = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN', deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (!admin) {
    console.warn('No Super Admin yet — exams are not imported.');
    return;
  }
  const roots = await prisma.subject.findMany();
  const rootTopic = new Map(roots.filter((r) => ROOT_CODES.has(r.code)).map((r) => [r.code, r.id]));

  {
    const actor = {
      auth: { userId: admin.id, username: admin.username, role: admin.role },
      ip: 'import',
    } as never;
    const day = 86400_000;

    for (const f of files) {
      const id = f.replace(/\.json$/, '');
      const src = JSON.parse(await fs.readFile(path.join(base, f), 'utf8')) as SourceExam;
      const csv = await fs.readFile(path.join(base, `${id}.key.csv`), 'utf8').catch(() => null);
      const key =
        csv === null
          ? keys[id]?.toUpperCase().replace(/[^A-G]/g, '')
          : parseKeyCsv(csv, src.questions.length, id);
      if (key && key.length !== src.questions.length)
        throw new Error(
          `${id}: the answer key has ${key.length} letters, the exam has ${src.questions.length} questions.`,
        );

      const existing = await prisma.exam.findFirst({
        where: { title: src.title, deletedAt: null },
        select: {
          id: true,
          status: true,
          sections: {
            select: {
              questions: { select: { questionVersion: { select: { questionId: true } } } },
            },
          },
        },
      });
      if (existing) {
        const ids = existing.sections.flatMap((s) =>
          s.questions.map((q) => q.questionVersion.questionId),
        );
        const unkeyed = ids.length
          ? await prisma.questionTag.count({ where: { questionId: { in: ids }, tag: NO_KEY } })
          : 0;
        if (!(key && existing.status === 'DRAFT' && unkeyed > 0)) {
          console.log(`"${src.title}" already exists — skipped.`);
          continue;
        }
        // an answer key arrived for a draft that was imported without one: replace the copy
        const now = new Date();
        await prisma.question.updateMany({ where: { id: { in: ids } }, data: { deletedAt: now } });
        await prisma.exam.update({ where: { id: existing.id }, data: { deletedAt: now } });
        console.log(`"${src.title}": replacing the draft with the keyed version.`);
      }

      const exam = await prisma.exam.create({
        data: {
          title: src.title,
          description: key
            ? 'Imported from the previous platform.'
            : 'Imported from the previous platform. The answer key is missing: set the correct answers before publishing.',
          windowStart: new Date(Date.now() + 30 * day),
          windowEnd: new Date(Date.now() + 37 * day),
          durationMinutes: src.durationMinutes,
          presetCode: 'MCQ_NEGATIVE',
          status: 'DRAFT',
          createdById: admin.id,
        },
      });
      let missingKeys = 0;
      for (const [si, sec] of src.sections.entries()) {
        const topicId = rootTopic.get(sec.key) ?? [...rootTopic.values()][0];
        if (!topicId) throw new Error('The default topics are missing — run the base seed first.');
        const section = await prisma.examSection.create({
          data: { examId: exam.id, topicId, title: sec.title, sortOrder: si },
        });
        const inSection = src.questions.filter((q) => q.n >= sec.from && q.n <= sec.to);
        for (const [qi, q] of inSection.entries()) {
          const letter = key?.[q.n - 1];
          const correctIndex = letter ? Math.max(0, 'ABCDEFG'.indexOf(letter)) : 0;
          if (letter && correctIndex >= q.options.length)
            throw new Error(
              `${id} Q${q.n}: key letter ${letter} is not one of the ${q.options.length} options.`,
            );
          if (!letter) missingKeys += 1;
          const made = await qs.create(
            {
              topicId,
              status: letter ? 'READY' : 'DRAFT',
              tags: [
                id,
                ...(letter ? [] : [NO_KEY]),
                ...(q.missingFigures.length ? ['missing-figure'] : []),
              ],
              stem: q.stem,
              options: q.options.map((body) => ({ body })),
              correctIndex,
            } as never,
            actor,
          );
          await prisma.examQuestion.create({
            data: {
              examId: exam.id,
              sectionId: section.id,
              questionVersionId: made.currentVersion.id,
              sortOrder: qi,
            },
          });
        }
      }
      console.log(
        `Imported "${src.title}": ${src.questions.length} questions${missingKeys ? `, ${missingKeys} without an answer key` : ''}.`,
      );
    }
  }
}

if (require.main === module) {
  const prisma = new PrismaClient();
  (async () => {
    const { AppModule } = await import('./app.module');
    const { QuestionsService } = await import('./questions/questions.service');
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
    try {
      await importExams(prisma, app.get(QuestionsService) as never);
    } finally {
      await app.close();
    }
  })()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
