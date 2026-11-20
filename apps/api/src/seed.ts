/**
 * Idempotent seed (§5.2): subjects (both sets), the two exam templates, the SUPER_ADMIN from env,
 * and — only when SEED_DEMO=true — fake staff and candidates with tags (see seed-demo.ts).
 * Run: `pnpm db:seed` (dev) or `node dist/seed.js` (container).
 */
import { PrismaClient, Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { normalizeUsername } from '@imat/shared';
import { env } from './config/env';
import { seedShowcase } from './seed-showcase';
import { DEMO_CANDIDATES, DEMO_STAFF, DEMO_TAGS, LEGACY_DEMO_USERNAMES } from './seed-demo';

/**
 * Default top-level topics (CR-01 §4). They are ordinary topics: Super Admins can rename, move, archive
 * or extend them. The `subjects` rows only exist so exam templates can name a topic by code; a new
 * subject row creates its topic with the same id (database trigger).
 */
const SUBJECTS = [
  { code: 'READ_GK', name: 'Reading skills & general knowledge', sortOrder: 10, color: '#0891b2' },
  { code: 'LOGIC', name: 'Logical reasoning', sortOrder: 20, color: '#9333ea' },
  { code: 'BIO', name: 'Biology', sortOrder: 30, color: '#16a34a' },
  { code: 'CHEM', name: 'Chemistry', sortOrder: 40, color: '#ea580c' },
  { code: 'MATH', name: 'Mathematics', sortOrder: 50, color: '#db2777' },
  { code: 'PHYS', name: 'Physics', sortOrder: 60, color: '#2563eb' },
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
        { subjectCode: null, title: 'Mathematics & Physics', questionCount: 13 },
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
        { subjectCode: 'LOGIC', title: 'Logic & General Knowledge', questionCount: 9 },
        { subjectCode: 'BIO', title: 'Biology', questionCount: 23 },
        { subjectCode: 'CHEM', title: 'Chemistry', questionCount: 15 },
        { subjectCode: 'PHYS', title: 'Physics', questionCount: 7 },
        { subjectCode: 'MATH', title: 'Mathematics', questionCount: 6 },
      ],
    },
  },
];

const ARGON = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export async function seed(prisma: PrismaClient): Promise<void> {
  const cfg = env();

  for (const s of SUBJECTS) {
    await prisma.subject.upsert({
      where: { code: s.code },
      create: s,
      update: {},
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

  // Retire the accounts of earlier demo seeds (soft delete keeps their audit trail and authored questions).
  const retired = await prisma.user.updateMany({
    where: { username: { in: LEGACY_DEMO_USERNAMES }, deletedAt: null },
    data: { deletedAt: new Date(), status: 'DISABLED' },
  });
  if (retired.count) {
    await prisma.session.updateMany({
      where: { user: { username: { in: LEGACY_DEMO_USERNAMES } }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    console.log(`Retired ${retired.count} old demo account(s).`);
  }

  const hash = await argon2.hash(cfg.SEED_DEMO_PASSWORD, ARGON);
  const tagIds = new Map<string, string>();
  for (const t of DEMO_TAGS) {
    const tag = await prisma.tag.upsert({ where: { name: t.name }, create: t, update: {} });
    tagIds.set(t.name, tag.id);
  }
  for (const u of [...DEMO_STAFF, ...DEMO_CANDIDATES]) {
    const user = await prisma.user.upsert({
      where: { username: u.username },
      create: {
        username: u.username,
        firstName: u.firstName,
        lastName: u.lastName,
        phoneE164: u.phone,
        role: u.role,
        status: u.status ?? 'ACTIVE',
        homeRegion: u.homeRegion ?? 'IR',
        notes: u.notes ?? null,
        passwordHash: hash,
      },
      update: {},
    });
    for (const t of u.tags ?? []) {
      await prisma.userTag.upsert({
        where: { userId_tagId: { userId: user.id, tagId: tagIds.get(t)! } },
        create: { userId: user.id, tagId: tagIds.get(t)! },
        update: {},
      });
    }
  }
  console.log(
    `Seeded fake demo data: ${DEMO_STAFF.length} staff, ${DEMO_CANDIDATES.length} candidates, ${DEMO_TAGS.length} tags (password: SEED_DEMO_PASSWORD).`,
  );
  if (cfg.SHOWCASE) await seedShowcase(prisma);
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
