import 'reflect-metadata';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { Prisma, PrismaClient } from '@prisma/client';
import { textDoc } from '@imat/content';
import { env } from './config/env';
import { QUESTIONS, SUBTOPICS, type Q } from './seed-showcase.content';

/**
 * Showcase (demo) data for a client presentation, created once when SHOWCASE=true:
 * a real-looking question bank (48 questions in sub-topics), three exams (one finished with results for 20 candidates,
 * one open now, one coming up), registration plans and universities, the payment settings and a short sample video.
 * Idempotent: it does nothing if it has run before (settings row "showcase").
 */
const MARK = 'showcase';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function exec(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: 'ignore' });
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`${bin} exited with ${c}`))));
  });
}

export async function seedShowcase(prisma: PrismaClient): Promise<void> {
  if (await prisma.setting.findUnique({ where: { key: MARK } })) {
    console.log('Showcase data already present — skipping.');
    return;
  }
  const cfg = env();
  const author = await prisma.user.findFirstOrThrow({ where: { username: 'nima.jafari' } });
  const admin = await prisma.user.findFirstOrThrow({
    where: { role: 'SUPER_ADMIN', deletedAt: null },
  });

  // The real services (validation, versioning) are used for the questions and the video.
  const { AppModule } = await import('./app.module');
  const { QuestionsService } = await import('./questions/questions.service');
  const { VideoTranscoder } = await import('./videos/video.transcoder');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    // ── topics ──
    const roots = await prisma.subject.findMany();
    const rootTopic = new Map<string, string>();
    for (const r of roots) rootTopic.set(r.code, r.id);
    const subId = new Map<string, string>();
    for (const [code, subs] of Object.entries(SUBTOPICS)) {
      const parentId = rootTopic.get(code);
      if (!parentId) throw new Error(`Default topic ${code} is missing — run the base seed first.`);
      const parent = await prisma.topic.findUniqueOrThrow({ where: { id: parentId } });
      let order = 0;
      for (const name of subs) {
        let t = await prisma.topic.findFirst({ where: { parentId, name } });
        if (!t) {
          const id = randomUUID();
          t = await prisma.topic.create({
            data: { id, parentId, name, path: `${parent.path}/${id}`, sortOrder: order },
          });
        }
        subId.set(`${code}/${name}`, t.id);
        order++;
      }
    }

    // ── questions ──
    const qs = app.get(QuestionsService);
    const actor = {
      auth: { userId: author.id, username: author.username, role: author.role },
      ip: 'seed',
    } as never;
    const byRoot = new Map<Q['root'], { versionId: string; id: string }[]>();
    for (const q of QUESTIONS) {
      const made = await qs.create(
        {
          topicId: subId.get(`${q.root}/${q.sub}`)!,
          status: 'READY',
          difficulty: 2,
          tags: ['showcase'],
          stem: textDoc(q.stem),
          options: q.options.map((o) => ({ body: textDoc(o) })),
          correctIndex: q.correct,
          explanation: textDoc(q.why),
        } as never,
        actor,
      );
      const list = byRoot.get(q.root) ?? [];
      list.push({ id: made.id, versionId: made.currentVersion.id });
      byRoot.set(q.root, list);
    }

    // ── exams ──
    const day = 86400_000;
    const now = Date.now();
    const at = (offsetDays: number, hours = 0) =>
      new Date(now + offsetDays * day + hours * 3600_000);
    const rootNames: Record<Q['root'], string> = {
      BIO: 'Biology',
      CHEM: 'Chemistry',
      PHYS: 'Physics',
      MATH: 'Mathematics',
      LOGIC: 'Logical reasoning',
      READ_GK: 'Reading skills & general knowledge',
    };
    const mkExam = async (
      title: string,
      description: string,
      status: 'CLOSED' | 'OPEN' | 'SCHEDULED',
      win: [Date, Date],
      minutes: number,
      release: Date | null,
      sections: { root: Q['root']; take: number }[],
    ) => {
      const exam = await prisma.exam.create({
        data: {
          title,
          description,
          windowStart: win[0],
          windowEnd: win[1],
          durationMinutes: minutes,
          resultsReleaseAt: release,
          status,
          presetCode: 'MCQ_NEGATIVE',
          createdById: admin.id,
        },
      });
      const out: { sectionId: string; examQuestionIds: string[] }[] = [];
      let n = 0;
      for (const [i, s] of sections.entries()) {
        const sec = await prisma.examSection.create({
          data: {
            examId: exam.id,
            topicId: rootTopic.get(s.root)!,
            title: rootNames[s.root],
            sortOrder: i,
          },
        });
        const ids: string[] = [];
        for (const [j, q] of (byRoot.get(s.root) ?? []).slice(0, s.take).entries()) {
          const eq = await prisma.examQuestion.create({
            data: {
              examId: exam.id,
              sectionId: sec.id,
              questionVersionId: q.versionId,
              sortOrder: j,
            },
          });
          ids.push(eq.id);
          n++;
        }
        out.push({ sectionId: sec.id, examQuestionIds: ids });
      }
      console.log(`Showcase exam "${title}" (${status}, ${n} questions)`);
      return { exam, sections: out };
    };
    const mock1 = await mkExam(
      'IMAT Mock 1 — Foundations',
      'Biology, chemistry and logical reasoning. Results and answer key are released.',
      'CLOSED',
      [at(-12), at(-10)],
      60,
      at(-9),
      [
        { root: 'BIO', take: 8 },
        { root: 'CHEM', take: 8 },
        { root: 'LOGIC', take: 8 },
      ],
    );
    await mkExam(
      'IMAT Mock 2 — Open practice',
      'Physics, mathematics and reading skills. Open now: sign in as a candidate and take it.',
      'OPEN',
      [at(-1), at(30)],
      60,
      at(31),
      [
        { root: 'PHYS', take: 8 },
        { root: 'MATH', take: 8 },
        { root: 'READ_GK', take: 8 },
      ],
    );
    await mkExam(
      'IMAT Mock 3 — Full simulation',
      'All six areas under exam conditions. Opens in four days.',
      'SCHEDULED',
      [at(4), at(6)],
      90,
      at(7),
      (['BIO', 'CHEM', 'PHYS', 'MATH', 'LOGIC', 'READ_GK'] as const).map((root) => ({
        root,
        take: 5,
      })),
    );

    // ── 20 candidates have taken Mock 1 (results are scored when first opened) ──
    const takers = await prisma.user.findMany({
      where: { role: 'CANDIDATE', status: 'ACTIVE', deletedAt: null, homeRegion: 'IR' },
      orderBy: { username: 'asc' },
      take: 20,
    });
    // Demo national IDs (obviously fake) so the video watermark shows a full identity for the showcase candidates.
    const { CryptoService } = await import('./common/crypto.service');
    const crypto = app.get(CryptoService);
    const FAKE_IDS: Record<string, string> = {
      'sara.ahmadi': '0012345678',
      'ali.ghasemi': '0023456789',
      'maryam.zamani': '0034567891',
      'hossein.mohammadi': '0045678912',
    };
    for (const [username, nid] of Object.entries(FAKE_IDS)) {
      await prisma.user.updateMany({
        where: { username, nationalIdEnc: null },
        data: {
          nationalIdEnc: crypto.encrypt(nid),
          nationalIdHmac: crypto.hmac(nid),
          nationalIdType: 'IR_NATIONAL',
        },
      });
    }
    const allEq = mock1.sections.flatMap((s) => s.examQuestionIds);
    const eqs = await prisma.examQuestion.findMany({
      where: { id: { in: allEq } },
      include: { questionVersion: true },
    });
    const rand = rng(1405);
    for (const [i, u] of takers.entries()) {
      const ability = 0.38 + 0.5 * (((i * 7) % 20) / 20);
      const started = new Date(at(-11).getTime() + Math.floor(rand() * 20) * 3600_000);
      const took = (32 + Math.floor(rand() * 26)) * 60_000;
      const attempt = await prisma.attempt.create({
        data: {
          examId: mock1.exam.id,
          userId: u.id,
          region: 'IR',
          startedAt: started,
          deadlineAt: new Date(started.getTime() + 60 * 60_000),
          submittedAt: new Date(started.getTime() + took),
          submitReason: 'MANUAL',
        },
      });
      const rows: Prisma.AttemptAnswerCreateManyInput[] = eqs.map((eq) => {
        const opts = eq.questionVersion.options as { id: string }[];
        const r = rand();
        let optionId: string | null;
        if (r < 0.05)
          optionId = null; // left blank
        else if (rand() < ability) optionId = eq.questionVersion.correctOptionId;
        else {
          const wrong = opts.filter((o) => o.id !== eq.questionVersion.correctOptionId);
          optionId = wrong[Math.floor(rand() * wrong.length)]!.id;
        }
        return {
          attemptId: attempt.id,
          examQuestionId: eq.id,
          optionId,
          clientSeq: 1,
          answeredAt: optionId ? new Date(started.getTime() + took / 2) : null,
        };
      });
      await prisma.attemptAnswer.createMany({ data: rows });
    }
    console.log(`Showcase: ${takers.length} candidates took Mock 1.`);

    // ── registration: plans, universities, payment details, a rate ──
    const intake = await prisma.tag.findFirst({ where: { name: 'Intake 1405' } });
    const plans = [
      ['Starter', 'One full mock exam with results, ranking and answer review.', 12],
      ['Preparation', 'Five mock exams, answer review and the analysis videos of each exam.', 45],
      ['Intensive', 'Ten mock exams, analysis videos and a personal performance review.', 80],
    ] as const;
    for (const [i, [title, description, price]] of plans.entries())
      await prisma.registrationPlan.create({
        data: {
          title,
          description,
          priceEur: price,
          sortOrder: i,
          grantsTagIds: intake ? [intake.id] : [],
        },
      });
    const unis: [string, string][] = [
      ['University of Milan', 'Milan'],
      ['University of Pavia', 'Pavia'],
      ['Sapienza University of Rome', 'Rome'],
      ['University of Bari Aldo Moro', 'Bari'],
      ['University of Naples Federico II', 'Naples'],
      ['University of Padua', 'Padua'],
    ];
    for (const [i, [name, city]] of unis.entries())
      await prisma.university.create({ data: { name, country: 'Italy', city, sortOrder: i } });
    const reg = await prisma.setting.findUnique({ where: { key: 'registration' } });
    const value = {
      ...((reg?.value as object | undefined) ?? {}),
      cardNumber: '6037-0000-0000-0000',
      holderName: 'Exam Abad (demo account)',
      iban: '',
      manualInstructions: 'Demo deployment: no real payment is needed. Use any receipt image.',
      pinManualRate: true,
    };
    await prisma.setting.upsert({
      where: { key: 'registration' },
      create: { key: 'registration', value },
      update: { value },
    });
    await prisma.exchangeRate.create({
      data: { pair: 'EUR_IRR', rate: 1_100_000, kind: 'SELL', source: 'MANUAL' },
    });

    // ── a short sample video, converted by the real pipeline ──
    try {
      const id = randomUUID();
      const dir = path.resolve(cfg.STORAGE_DIR, 'videos', id);
      await fs.mkdir(dir, { recursive: true });
      await exec(cfg.FFMPEG_PATH, [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=1280x720:rate=24:duration=24',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=300:duration=24',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        path.join(dir, 'source.mp4'),
      ]);
      await prisma.video.create({
        data: {
          id,
          title: 'Mock 1 — worked solutions (sample clip)',
          description:
            'A short sample clip: shows the protected player and your personal watermark.',
          accessExamId: mock1.exam.id,
          sourceName: 'sample.mp4',
          published: false,
          createdById: admin.id,
        },
      });
      await app.get(VideoTranscoder).run(id);
      await prisma.video.update({ where: { id }, data: { published: true } });
      console.log('Showcase: sample video ready.');
    } catch (e) {
      console.warn(`Showcase: sample video skipped (${(e as Error).message}).`);
    }

    await prisma.setting.create({ data: { key: MARK, value: { at: new Date().toISOString() } } });
    console.log('Showcase data created.');
  } finally {
    await app.close();
  }
}
