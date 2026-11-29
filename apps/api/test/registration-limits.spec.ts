import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

// Strict limits for this file only (the app reads them when it starts).
process.env.REGISTER_PER_IP_PER_HOUR = '5';
process.env.REGISTER_PER_PHONE_PER_HOUR = '2';
process.env.CAPTCHA_MAX_NUMBER = '500';

let ctx: TestCtx;
let admin: string;
let planId: string;
let uniId: string;

async function solve(): Promise<string | null> {
  const res = await call(ctx, 'GET', '/api/v1/public/captcha');
  if (res.status === 429) return null; // the captcha endpoint itself is rate limited
  const ch = res.body;
  for (let n = 0; n <= ch.maxnumber; n++)
    if (createHash('sha256').update(`${ch.salt}${n}`).digest('hex') === ch.challenge)
      return Buffer.from(JSON.stringify({ ...ch, number: n })).toString('base64');
  throw new Error('unsolvable');
}
function nid(n: number): string {
  const base = String(200_000_000 + n).padStart(9, '0');
  const sum = [...base].reduce((a, d, i) => a + Number(d) * (10 - i), 0);
  const r = sum % 11;
  return base + (r < 2 ? r : 11 - r);
}

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  await ctx.prisma.$executeRawUnsafe(
    'TRUNCATE "orders", "registration_plans", "universities", "exchange_rates", "settings" CASCADE',
  );
  // sign-up is closed by default (client decision): these tests open it
  await ctx.prisma.setting.upsert({
    where: { key: 'registration' },
    create: { key: 'registration', value: { enabled: true } },
    update: { value: { enabled: true } },
  });
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  admin = await login(ctx, 'boss', 'admin');
  planId = (
    await call(ctx, 'POST', '/api/v1/admin/plans', {
      cookie: admin,
      body: { title: 'P', priceEur: 30 },
    })
  ).body.id;
  uniId = (
    await call(ctx, 'POST', '/api/v1/admin/universities', { cookie: admin, body: { name: 'U' } })
  ).body.id;
  await call(ctx, 'POST', '/api/v1/admin/rates/manual', {
    cookie: admin,
    body: { rateIrr: 700_000 },
  });
});

const body = async (k: number, over: Record<string, unknown> = {}) => ({
  firstName: 'Bot',
  lastName: `N${k}`,
  phone: `09${String(100000000 + k)}`,
  nationalIdType: 'IR_NATIONAL',
  nationalId: nid(k),
  universityId: uniId,
  username: `bot.${k}`,
  password: 'Passw0rd!x',
  confirmPassword: 'Passw0rd!x',
  planId,
  acceptTerms: true,
  captcha: (await solve()) ?? 'limited',
  ...over,
});

describe('bot protection (CR1)', () => {
  it('50 rapid sign-ups from one address: only the allowed few get through, the rest are 429', async () => {
    const codes: number[] = [];
    for (let k = 1; k <= 50; k++) {
      const b = await body(k);
      // Out of captcha challenges (limited to 30/min per address) counts as blocked too.
      codes.push(
        b.captcha === 'limited'
          ? 429
          : (await call(ctx, 'POST', '/api/v1/public/register', { body: b })).status,
      );
    }
    expect(codes.filter((c) => c === 201)).toHaveLength(5);
    expect(codes.filter((c) => c === 429)).toHaveLength(45);
    expect(await ctx.prisma.user.count({ where: { registrationSource: 'SELF' } })).toBe(5);
  });

  it('every attempt costs a captcha: without a solved one nothing is created, even under the limit', async () => {
    for (let k = 1; k <= 3; k++) {
      const r = await call(ctx, 'POST', '/api/v1/public/register', {
        body: await body(k, { captcha: 'A'.repeat(40) }),
      });
      expect(r.body.code).toBe('CAPTCHA_FAILED');
    }
    expect(await ctx.prisma.user.count({ where: { registrationSource: 'SELF' } })).toBe(0);
  });

  it('one phone number can only be tried a couple of times per hour', async () => {
    const phone = '09120000001';
    const a = await call(ctx, 'POST', '/api/v1/public/register', {
      body: await body(1, { phone }),
    });
    const b = await call(ctx, 'POST', '/api/v1/public/register', {
      body: await body(2, { phone }),
    }); // duplicate phone → 409, still counts
    const c = await call(ctx, 'POST', '/api/v1/public/register', {
      body: await body(3, { phone }),
    });
    expect([a.status, b.status, c.status]).toEqual([201, 409, 429]);
  });

  it('the public lookups are rate limited too', async () => {
    let limited = 0;
    for (let i = 0; i < 70; i++)
      if (
        (await call(ctx, 'GET', '/api/v1/public/availability?field=username&value=abc')).status ===
        429
      )
        limited++;
    expect(limited).toBeGreaterThan(0);
  });

  it('phone and national-ID lookups (which reveal who is registered) are limited much harder', async () => {
    let limited = 0;
    for (let i = 0; i < 30; i++)
      if (
        (
          await call(
            ctx,
            'GET',
            `/api/v1/public/availability?field=phone&value=%2B98912000${String(1000 + i)}`,
          )
        ).status === 429
      )
        limited++;
    expect(limited).toBeGreaterThanOrEqual(8);
  });
});
