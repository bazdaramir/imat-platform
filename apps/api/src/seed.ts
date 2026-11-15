/**
 * Idempotent seed (§5.2): subjects (both sets), the two exam templates, the SUPER_ADMIN from env,
 * and — only when SEED_DEMO=true — a demo admin, a demo designer and 5 demo candidates with tags.
 * Run: `pnpm db:seed` (dev) or `node dist/seed.js` (container).
 */
import { PrismaClient, Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { normalizeUsername } from '@imat/shared';
import { env } from './config/env';

const SUBJECTS = [
  // Client 5-subject set
  { code: 'LOGIC_GK', name: 'Logic & General Knowledge', sortOrder: 10, color: '#7c3aed' },
  { code: 'BIO', name: 'Biology', sortOrder: 20, color: '#16a34a' },
  { code: 'CHEM', name: 'Chemistry', sortOrder: 30, color: '#ea580c' },
  { code: 'PHYS', name: 'Physics', sortOrder: 40, color: '#2563eb' },
  { code: 'MATH', name: 'Mathematics', sortOrder: 50, color: '#db2777' },
  // Official IMAT sections
  { code: 'READ_GK', name: 'Reading Skills & General Knowledge', sortOrder: 60, color: '#0891b2' },
  { code: 'LOGIC', name: 'Logical Reasoning & Problem Solving', sortOrder: 70, color: '#9333ea' },
  { code: 'MATH_PHYS', name: 'Mathematics & Physics', sortOrder: 80, color: '#4f46e5' },
];

const SCORING = { correct: 1.5, wrong: -0.4, blank: 0 };

const TEMPLATES = [
  {
    name: 'Official IMAT',
    sections: {
      durationMinutes: 100,
      scoring: SCORING,
      sections: [
        { subjectCode: 'READ_GK', title: 'Reading Skills & General Knowledge', questionCount: 4 },
        { subjectCode: 'LOGIC', title: 'Logical Reasoning & Problem Solving', questionCount: 5 },
        { subjectCode: 'BIO', title: 'Biology', questionCount: 23 },
        { subjectCode: 'CHEM', title: 'Chemistry', questionCount: 15 },
        { subjectCode: 'MATH_PHYS', title: 'Mathematics & Physics', questionCount: 13 },
      ],
    },
  },
  {
    // Section sizes are an assumption (see docs/OPEN_QUESTIONS.md) — editable per exam.
    name: 'Client 5-subject',
    sections: {
      durationMinutes: 100,
      scoring: SCORING,
      sections: [
        { subjectCode: 'LOGIC_GK', title: 'Logic & General Knowledge', questionCount: 9 },
        { subjectCode: 'BIO', title: 'Biology', questionCount: 23 },
        { subjectCode: 'CHEM', title: 'Chemistry', questionCount: 15 },
        { subjectCode: 'PHYS', title: 'Physics', questionCount: 7 },
        { subjectCode: 'MATH', title: 'Mathematics', questionCount: 6 },
      ],
    },
  },
];

const ARGON = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

const DEMO_TAGS = [
  { name: 'Intake 1405', color: '#2563eb', description: 'Candidates of the 1405 intake' },
  { name: 'Installments', color: '#ca8a04', description: 'Paying in installments' },
  { name: 'Debtor', color: '#dc2626', description: 'Missed a payment' },
];

const DEMO_CANDIDATES = [
  {
    username: 'cand1',
    firstName: 'Mani',
    lastName: 'Rostami',
    phone: '+989121111111',
    tags: ['Intake 1405'],
  },
  {
    username: 'cand2',
    firstName: 'Sara',
    lastName: 'Karimi',
    phone: '+989122222222',
    tags: ['Intake 1405', 'Installments'],
  },
  {
    username: 'cand3',
    firstName: 'Reza',
    lastName: 'Ahmadi',
    phone: '+989123333333',
    tags: ['Intake 1405', 'Installments', 'Debtor'],
  },
  // Persian name fixture for the bidi/isolation tests (user-entered content).
  {
    username: 'cand4',
    firstName: 'مانی',
    lastName: 'احمدی',
    phone: '+989124444444',
    tags: ['Intake 1405'],
  },
  {
    username: 'cand5',
    firstName: 'Giulia',
    lastName: 'Bianchi',
    phone: '+393123456789',
    tags: [],
    homeRegion: 'INTL' as const,
  },
];

export async function seed(prisma: PrismaClient): Promise<void> {
  const cfg = env();

  for (const s of SUBJECTS) {
    await prisma.subject.upsert({
      where: { code: s.code },
      create: s,
      update: { name: s.name, sortOrder: s.sortOrder },
    });
  }
  for (const t of TEMPLATES) {
    await prisma.examTemplate.upsert({
      where: { name: t.name },
      create: { name: t.name, sections: t.sections as Prisma.InputJsonValue },
      update: { sections: t.sections as Prisma.InputJsonValue },
    });
  }

  if (cfg.SEED_ADMIN_PASSWORD) {
    const username = normalizeUsername(cfg.SEED_ADMIN_USERNAME);
    const exists = await prisma.user.findUnique({ where: { username } });
    if (!exists) {
      await prisma.user.create({
        data: {
          username,
          firstName: 'Super',
          lastName: 'Admin',
          role: 'SUPER_ADMIN',
          passwordHash: await argon2.hash(cfg.SEED_ADMIN_PASSWORD, ARGON),
          mustChangePassword: true,
        },
      });
      console.log(`Seeded SUPER_ADMIN "${username}" (must change password on first login).`);
    }
  } else {
    console.warn('SEED_ADMIN_PASSWORD is empty — no super admin seeded.');
  }

  if (!cfg.SEED_DEMO) return;

  const hash = await argon2.hash(cfg.SEED_DEMO_PASSWORD, ARGON);
  const tagIds = new Map<string, string>();
  for (const t of DEMO_TAGS) {
    const tag = await prisma.tag.upsert({ where: { name: t.name }, create: t, update: {} });
    tagIds.set(t.name, tag.id);
  }
  const demoStaff = [
    {
      username: 'demo.admin',
      firstName: 'Demo',
      lastName: 'Admin',
      role: 'SUPER_ADMIN' as const,
      phone: '+989120000001',
    },
    {
      username: 'designer',
      firstName: 'Demo',
      lastName: 'Designer',
      role: 'QUESTION_DESIGNER' as const,
      phone: '+989120000002',
    },
  ];
  for (const s of demoStaff) {
    await prisma.user.upsert({
      where: { username: s.username },
      create: {
        username: s.username,
        firstName: s.firstName,
        lastName: s.lastName,
        role: s.role,
        phoneE164: s.phone,
        passwordHash: hash,
      },
      update: {},
    });
  }
  for (const c of DEMO_CANDIDATES) {
    const u = await prisma.user.upsert({
      where: { username: c.username },
      create: {
        username: c.username,
        firstName: c.firstName,
        lastName: c.lastName,
        phoneE164: c.phone,
        role: 'CANDIDATE',
        homeRegion: c.homeRegion ?? 'IR',
        passwordHash: hash,
      },
      update: {},
    });
    for (const t of c.tags) {
      await prisma.userTag.upsert({
        where: { userId_tagId: { userId: u.id, tagId: tagIds.get(t)! } },
        create: { userId: u.id, tagId: tagIds.get(t)! },
        update: {},
      });
    }
  }
  console.log(
    'Seeded demo accounts: demo.admin, designer, cand1–cand5 (password: SEED_DEMO_PASSWORD).',
  );
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seed(prisma)
    .then(() => console.log('Seed complete.'))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
