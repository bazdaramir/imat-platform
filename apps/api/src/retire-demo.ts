/**
 * Retires the demo and test accounts before a real launch.
 *
 *   node dist/retire-demo.js            → dry run: lists what would be retired, changes nothing
 *   node dist/retire-demo.js --yes      → soft-deletes them and revokes their sessions
 *
 * "Retired" = the same soft delete the admin panel uses: the account is disabled, hidden and can no longer
 * sign in; its audit trail, authored questions and orders stay. Matches: the demo seed accounts, the accounts of
 * earlier demo seeds and the accounts the e2e suite creates (`e2e.*`, `pw.*`). It never touches the owner account
 * (SEED_ADMIN_USERNAME) and refuses to run unless a Super Admin that is not a demo account remains.
 * Demo CONTENT (sample questions, exams, plans, universities, the sample video) is not removed here; the report
 * lists the counts so the team can delete or archive it in the admin panel.
 */
import { PrismaClient } from '@prisma/client';
import { DEMO_CANDIDATES, DEMO_STAFF, LEGACY_DEMO_USERNAMES } from './seed-demo';

const yes = process.argv.includes('--yes');
const owner = (process.env.SEED_ADMIN_USERNAME ?? 'admin').toLowerCase();

const DEMO = new Set(
  [...DEMO_STAFF, ...DEMO_CANDIDATES, ...LEGACY_DEMO_USERNAMES.map((username) => ({ username }))]
    .map((u) => u.username.toLowerCase())
    .filter((u) => u !== owner),
);
const isTestName = (u: string) => /^(e2e\.|pw\.)/.test(u);

async function main() {
  const prisma = new PrismaClient();
  try {
    const live = await prisma.user.findMany({
      where: { deletedAt: null },
      select: { id: true, username: true, role: true, status: true },
    });
    const hit = live.filter((u) => {
      const n = u.username.toLowerCase();
      return n !== owner && (DEMO.has(n) || isTestName(n));
    });
    const keepAdmins = live.filter(
      (u) => u.role === 'SUPER_ADMIN' && u.status === 'ACTIVE' && !hit.some((h) => h.id === u.id),
    );

    console.log(`Accounts to retire: ${hit.length} of ${live.length} live accounts`);
    for (const u of hit) console.log(`  - ${u.username} (${u.role})`);
    console.log(
      `Super Admins that stay: ${keepAdmins.map((u) => u.username).join(', ') || 'NONE'}`,
    );

    const [questions, exams, plans, universities, videos] = await Promise.all([
      prisma.question.count({ where: { deletedAt: null } }),
      prisma.exam.count({ where: { deletedAt: null } }),
      prisma.registrationPlan.count(),
      prisma.university.count(),
      prisma.video.count(),
    ]);
    console.log(
      `Content that stays (review it in the admin panel): ${questions} questions, ${exams} exams, ${plans} plans, ${universities} universities, ${videos} videos.`,
    );

    if (!keepAdmins.length) {
      console.error('Refusing: no Super Admin would remain. Create the real owner account first.');
      process.exitCode = 1;
      return;
    }
    if (!yes) {
      console.log('Dry run. Nothing changed. Run again with --yes to retire these accounts.');
      return;
    }
    const ids = hit.map((u) => u.id);
    const now = new Date();
    const r = await prisma.user.updateMany({
      where: { id: { in: ids } },
      data: { deletedAt: now, status: 'DISABLED' },
    });
    await prisma.session.updateMany({
      where: { userId: { in: ids }, revokedAt: null },
      data: { revokedAt: now },
    });
    console.log(`Retired ${r.count} account(s) and ended their sessions.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
