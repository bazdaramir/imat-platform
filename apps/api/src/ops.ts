/**
 * Operator commands that must work when the admin panel (IR only) cannot reach this server, e.g. on
 * INTL during a cut link (CR6 §4). Every command needs a signature made on the main server with the
 * shared secret, so a stolen shell on its own cannot extend an exam.
 *
 *   node dist/ops.js sign extend-window <examId> <INTL|IR> <ISO time>
 *   node dist/ops.js extend-window --exam <id> --region INTL --until <ISO> --reason "…" --signature <hex>
 *   node dist/ops.js sign extra-time <attemptId> <minutes>
 *   node dist/ops.js extra-time --attempt <id> --minutes 15 --reason "…" --signature <hex>
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const secret = process.env.SYNC_SHARED_SECRET ?? '';

const sig = (...parts: string[]) =>
  createHmac('sha256', secret)
    .update(['ops', ...parts].join('|'))
    .digest('hex');

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  if (!v) throw new Error(`Missing --${name}`);
  return v;
}

function check(expected: string, given: string) {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error('Invalid signature.');
}

async function main() {
  if (!secret) throw new Error('SYNC_SHARED_SECRET is not set.');
  const [cmd, sub, ...rest] = process.argv.slice(2);

  if (cmd === 'sign') {
    if (sub === 'extend-window') {
      const [exam, region, until] = rest;
      console.log(sig('extend-window', exam!, region!, new Date(until!).toISOString()));
    } else if (sub === 'extra-time') {
      const [attempt, minutes] = rest;
      console.log(sig('extra-time', attempt!, String(Number(minutes))));
    } else throw new Error('sign extend-window|extra-time …');
    return;
  }

  const prisma = new PrismaClient();
  try {
    const admin = await prisma.user.findFirstOrThrow({
      where: { role: 'SUPER_ADMIN', deletedAt: null },
    });
    if (cmd === 'extend-window') {
      const exam = arg('exam');
      const region = arg('region') as 'IR' | 'INTL';
      const until = new Date(arg('until'));
      const reason = arg('reason');
      check(sig('extend-window', exam, region, until.toISOString()), arg('signature'));
      const e = await prisma.exam.findUniqueOrThrow({ where: { id: exam } });
      if (until <= e.windowEnd)
        throw new Error('The new end must be later than the exam window end.');
      await prisma.examRegionOverride.upsert({
        where: { examId_region: { examId: exam, region } },
        create: { examId: exam, region, windowEndOverride: until, reason, createdById: admin.id },
        update: { windowEndOverride: until, reason, createdById: admin.id },
      });
      await prisma.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'ops.extend_window',
          entity: 'exam',
          entityId: exam,
          diff: { region, until: until.toISOString(), reason },
        },
      });
      console.log(
        `Extended ${region} until ${until.toISOString()}. Repeat the command on the main server so both sides agree.`,
      );
    } else if (cmd === 'extra-time') {
      const attempt = arg('attempt');
      const minutes = Number(arg('minutes'));
      const reason = arg('reason');
      check(sig('extra-time', attempt, String(minutes)), arg('signature'));
      const a = await prisma.attempt.findUniqueOrThrow({ where: { id: attempt } });
      await prisma.attempt.update({
        where: { id: attempt },
        data: {
          extraMinutes: a.extraMinutes + minutes,
          ...(a.submittedAt ? { submittedAt: null, submitReason: null } : {}),
        },
      });
      await prisma.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'ops.extra_time',
          entity: 'attempt',
          entityId: attempt,
          diff: { minutes, reason },
        },
      });
      console.log(`Added ${minutes} minute(s) to attempt ${attempt}.`);
    } else {
      throw new Error('Commands: sign | extend-window | extra-time');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(1);
});
