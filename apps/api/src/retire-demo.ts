/**
 * Retires the demo and test data before a real launch.
 *
 *   node dist/retire-demo.js                  → dry run: lists what would be retired, changes nothing
 *   node dist/retire-demo.js --yes            → soft-deletes the demo / e2e ACCOUNTS and ends their sessions
 *   node dist/retire-demo.js --content        → dry run for the demo CONTENT (exams and questions of the showcase)
 *   node dist/retire-demo.js --content --yes  → soft-deletes accounts AND the showcase exams and questions
 *   add --keep=name1,name2 to leave those accounts alone (e.g. one demo admin and one demo candidate to look around)
 *
 * "Retired" = the same soft delete the admin panel uses: nothing can sign in or see it any more; results, orders and
 * the audit trail stay. Accounts matched: the demo seed accounts, the accounts of earlier demo seeds and the accounts
 * the e2e suite creates (`e2e.*`, `pw.*`). It never touches the owner account (SEED_ADMIN_USERNAME) and refuses to
 * run unless a Super Admin that is not a demo account remains. Content matched: the three showcase exams (by title)
 * and every question tagged `showcase`. Imported real exams, plans, universities and the video are not touched.
 */
import { PrismaClient } from '@prisma/client';
import { DEMO_CANDIDATES, DEMO_STAFF, LEGACY_DEMO_USERNAMES } from './seed-demo';

export const DEMO_EXAM_TITLES = [
  'IMAT Mock 1 — Foundations',
  'IMAT Mock 2 — Open practice',
  'IMAT Mock 3 — Full simulation',
];

const isTestName = (u: string) => /^(e2e\.|pw\.)/.test(u);

export interface RetireResult {
  accounts: string[];
  exams: string[];
  questions: number;
  refused?: string;
}

export async function retireDemo(
  prisma: PrismaClient,
  opts: {
    yes: boolean;
    content: boolean;
    owner?: string;
    keep?: string[];
    log?: (s: string) => void;
  },
): Promise<RetireResult> {
  const log = opts.log ?? (() => undefined);
  const owner = (opts.owner ?? 'admin').toLowerCase();
  const keep = new Set((opts.keep ?? []).map((u) => u.toLowerCase()));
  const demo = new Set(
    [...DEMO_STAFF, ...DEMO_CANDIDATES, ...LEGACY_DEMO_USERNAMES.map((username) => ({ username }))]
      .map((u) => u.username.toLowerCase())
      .filter((u) => u !== owner && !keep.has(u)),
  );

  const live = await prisma.user.findMany({
    where: { deletedAt: null },
    select: { id: true, username: true, role: true, status: true },
  });
  const hit = live.filter((u) => {
    const n = u.username.toLowerCase();
    return n !== owner && !keep.has(n) && (demo.has(n) || isTestName(n));
  });
  const keepAdmins = live.filter(
    (u) => u.role === 'SUPER_ADMIN' && u.status === 'ACTIVE' && !hit.some((h) => h.id === u.id),
  );

  log(`Accounts to retire: ${hit.length} of ${live.length} live accounts`);
  for (const u of hit) log(`  - ${u.username} (${u.role})`);
  log(`Super Admins that stay: ${keepAdmins.map((u) => u.username).join(', ') || 'NONE'}`);

  const exams = opts.content
    ? await prisma.exam.findMany({
        where: { title: { in: DEMO_EXAM_TITLES }, deletedAt: null },
        select: { id: true, title: true },
      })
    : [];
  const tagged = opts.content
    ? await prisma.questionTag.findMany({
        where: { tag: 'showcase', question: { deletedAt: null } },
        select: { questionId: true },
      })
    : [];
  if (opts.content) {
    log(`Demo exams to retire: ${exams.length}`);
    for (const e of exams) log(`  - ${e.title}`);
    log(`Demo questions to retire: ${tagged.length}`);
  }
  const [questions, realExams, plans, universities, videos] = await Promise.all([
    prisma.question.count({ where: { deletedAt: null } }),
    prisma.exam.count({ where: { deletedAt: null } }),
    prisma.registrationPlan.count(),
    prisma.university.count(),
    prisma.video.count(),
  ]);
  log(
    `Now in the system: ${questions} questions, ${realExams} exams, ${plans} plans, ${universities} universities, ${videos} videos.`,
  );

  const result: RetireResult = {
    accounts: hit.map((u) => u.username),
    exams: exams.map((e) => e.title),
    questions: tagged.length,
  };
  if (!keepAdmins.length) {
    result.refused = 'Refusing: no Super Admin would remain. Create the real owner account first.';
    log(result.refused);
    return result;
  }
  if (!opts.yes) {
    log('Dry run. Nothing changed. Run again with --yes to apply.');
    return result;
  }

  const ids = hit.map((u) => u.id);
  const now = new Date();
  await prisma.user.updateMany({
    where: { id: { in: ids } },
    data: { deletedAt: now, status: 'DISABLED' },
  });
  await prisma.session.updateMany({
    where: { userId: { in: ids }, revokedAt: null },
    data: { revokedAt: now },
  });
  log(`Retired ${ids.length} account(s) and ended their sessions.`);
  if (opts.content) {
    await prisma.exam.updateMany({
      where: { id: { in: exams.map((e) => e.id) } },
      data: { deletedAt: now },
    });
    await prisma.question.updateMany({
      where: { id: { in: tagged.map((t) => t.questionId) } },
      data: { deletedAt: now },
    });
    log(`Retired ${exams.length} demo exam(s) and ${tagged.length} demo question(s).`);
  }
  return result;
}

if (require.main === module) {
  const prisma = new PrismaClient();
  retireDemo(prisma, {
    yes: process.argv.includes('--yes'),
    content: process.argv.includes('--content'),
    owner: process.env.SEED_ADMIN_USERNAME,
    keep: (process.argv.find((a) => a.startsWith('--keep=')) ?? '')
      .slice(7)
      .split(',')
      .filter(Boolean),
    log: (s) => console.log(s),
  })
    .then((r) => {
      if (r.refused) process.exitCode = 1;
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
