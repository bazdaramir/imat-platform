import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatToman, isValidIranianNationalId } from '@imat/shared';
import { stripPhones } from '../src/common/phone-strip.interceptor';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';
import { makeSmallPng } from './png';

process.env.REGISTER_PER_IP_PER_HOUR = '1000';
process.env.REGISTER_PER_PHONE_PER_HOUR = '1000';
process.env.CAPTCHA_MAX_NUMBER = '2000';

let ctx: TestCtx;
let admin: string;
let designer: string;
let planId: string;
let uniId: string;
let tagId: string;
const HOUR = 3600_000;
let counter = 0;

/** A valid Iranian national code made from 9 digits. */
function nid(n: number): string {
  const base = String(100_000_000 + n).padStart(9, '0');
  const sum = [...base].reduce((a, d, i) => a + Number(d) * (10 - i), 0);
  const r = sum % 11;
  return base + (r < 2 ? r : 11 - r);
}

export async function solveCaptcha(c: TestCtx): Promise<string> {
  const ch = (await call(c, 'GET', '/api/v1/public/captcha')).body;
  for (let n = 0; n <= ch.maxnumber; n++) {
    if (createHash('sha256').update(`${ch.salt}${n}`).digest('hex') === ch.challenge)
      return Buffer.from(
        JSON.stringify({
          algorithm: ch.algorithm,
          challenge: ch.challenge,
          number: n,
          salt: ch.salt,
          signature: ch.signature,
        }),
      ).toString('base64');
  }
  throw new Error('captcha unsolvable');
}

async function form(over: Record<string, unknown> = {}) {
  const k = ++counter;
  return {
    firstName: 'Reza',
    lastName: `Tester${k}`,
    phone: `0912${String(1000000 + k).slice(1)}0`.slice(0, 11),
    nationalIdType: 'IR_NATIONAL',
    nationalId: nid(k),
    email: `r${k}@example.com`,
    universityId: uniId,
    username: `reza.${k}`,
    password: 'Passw0rd!x',
    confirmPassword: 'Passw0rd!x',
    planId,
    paymentMethod: 'CARD_TO_CARD',
    acceptTerms: true,
    captcha: await solveCaptcha(ctx),
    ...over,
  };
}
const register = async (over: Record<string, unknown> = {}) =>
  call(ctx, 'POST', '/api/v1/public/register', { body: await form(over), csrf: true });
const setManualRate = (rateIrr: number) =>
  call(ctx, 'POST', '/api/v1/admin/rates/manual', { cookie: admin, body: { rateIrr } });
const settingsBody = (o: object = {}) => ({
  enabled: true,
  cardNumber: '6037991234567890',
  holderName: 'Ali Test',
  iban: 'IR120170000000123456789012',
  manualInstructions: 'Send EUR by bank transfer and write your username.',
  terms: 'T',
  privacy: 'P',
  quoteMinutes: 30,
  roundingIrr: 10000,
  rateKind: 'SELL',
  pinManualRate: false,
  ...o,
});

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await resetDb(ctx);
  await ctx.prisma.$executeRawUnsafe(
    'TRUNCATE "orders", "registration_plans", "universities", "exchange_rates", "settings" CASCADE',
  );
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
  tagId = (
    await call(ctx, 'POST', '/api/v1/admin/tags', { cookie: admin, body: { name: 'Intake 1405' } })
  ).body.id;
  planId = (
    await call(ctx, 'POST', '/api/v1/admin/plans', {
      cookie: admin,
      body: { title: 'IMAT 2026 course', priceEur: 30, grantsTagIds: [tagId] },
    })
  ).body.id;
  uniId = (
    await call(ctx, 'POST', '/api/v1/admin/universities', {
      cookie: admin,
      body: { name: 'University of Pavia', country: 'Italy' },
    })
  ).body.id;
  expect(
    (
      await call(ctx, 'PUT', '/api/v1/admin/settings/registration', {
        cookie: admin,
        body: settingsBody(),
      })
    ).status,
  ).toBe(200);
  expect((await setManualRate(700_123)).status).toBe(200);
});

describe('self-registration → payment → approval (CR1)', () => {
  it('the whole journey: register, quote in Toman, proof with receipt, approve, then the account works', async () => {
    const info = (await call(ctx, 'GET', '/api/v1/public/registration')).body;
    expect(info).toMatchObject({ open: true, cardAvailable: true });
    expect(info.plans[0]).toMatchObject({ title: 'IMAT 2026 course', priceEur: 30 });
    expect(JSON.stringify(info)).not.toContain('6037991234567890'); // card details only after sign-up

    const r = await register({ username: 'sara.new' });
    expect(r.status).toBe(201);
    // 30 € × 700,123 = 21,003,690 IRR → rounded UP to 21,010,000 IRR = 2,101,000 Toman
    expect(r.body.order).toMatchObject({
      status: 'QUOTED',
      paymentMethod: 'CARD_TO_CARD',
      amountIrr: 21_010_000,
      priceEur: 30,
      expired: false,
    });
    expect(formatToman(r.body.order.amountIrr)).toBe('2,101,000 Toman');
    expect(r.body.order.instructions).toMatchObject({
      cardNumber: '6037991234567890',
      holderName: 'Ali Test',
    });

    // The pending user can sign in, sees only the registration area.
    const cookie = await login(ctx, 'sara.new', 'candidate', 'Passw0rd!x');
    const me = await call(ctx, 'GET', '/api/v1/auth/me', { cookie });
    expect(me.body.user.status).toBe('PENDING_PAYMENT');
    const blocked = await call(ctx, 'GET', '/api/v1/me/exams', { cookie });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('REGISTRATION_PENDING');
    expect((await call(ctx, 'GET', '/api/v1/me/registration', { cookie })).status).toBe(200);

    // Proof with a receipt screenshot.
    const boundary = '----t';
    const png = makeSmallPng();
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="r.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await call(ctx, 'POST', '/api/v1/me/registration/receipt', {
      cookie,
      payload,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
    expect(up.status).toBe(201);
    const proof = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
      cookie,
      body: {
        payerCardLast4: '1234',
        bankReference: 'TRK-998877',
        paidAt: new Date(Date.now() - 60_000).toISOString(),
        amountPaidToman: 2_101_000,
        receiptMediaId: up.body.id,
      },
    });
    expect(proof.status).toBe(200);
    expect(proof.body).toMatchObject({
      status: 'SUBMITTED',
      hasReceipt: true,
      amountPaidIrr: 21_010_000,
    });

    // Admin queue: only super admins; approve.
    expect((await call(ctx, 'GET', '/api/v1/admin/payments', { cookie: designer })).status).toBe(
      403,
    );
    const q = (await call(ctx, 'GET', '/api/v1/admin/payments?status=SUBMITTED', { cookie: admin }))
      .body;
    expect(q.total).toBe(1);
    const detail = (
      await call(ctx, 'GET', `/api/v1/admin/payments/${q.items[0].id}`, { cookie: admin })
    ).body;
    expect(detail).toMatchObject({
      bankReference: 'TRK-998877',
      university: 'University of Pavia',
      warnings: [],
    });
    expect(detail.nationalIdMasked).toMatch(/^\*{6}\d{4}$/);
    const rec = await call(ctx, 'GET', `/api/v1/media/${detail.receiptMediaId}`, { cookie: admin });
    expect(rec.status).toBe(200); // receipt is visible to admins only
    expect(
      (await call(ctx, 'GET', `/api/v1/media/${detail.receiptMediaId}`, { cookie })).status,
    ).toBe(403);

    const ok = await call(ctx, 'POST', `/api/v1/admin/payments/${detail.id}/approve`, {
      cookie: admin,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('APPROVED');
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/payments/${detail.id}/approve`, { cookie: admin }))
        .status,
    ).toBe(409);

    // Now a normal candidate: tags from the plan, exam area open.
    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie })).status).toBe(200);
    const user = await ctx.prisma.user.findUniqueOrThrow({
      where: { username: 'sara.new' },
      include: { tags: true },
    });
    expect(user.status).toBe('ACTIVE');
    expect(user.tags.map((t) => t.tagId)).toEqual([tagId]);
    const audit = await ctx.prisma.auditLog.findMany({
      where: { action: { in: ['registration.created', 'payment.submitted', 'payment.approved'] } },
    });
    expect(audit.map((a) => a.action).sort()).toEqual([
      'payment.approved',
      'payment.submitted',
      'registration.created',
    ]);
  });

  it('reject needs a reason, the user sees it, can resubmit, and approval then works', async () => {
    await register({ username: 'rej.user' });
    const cookie = await login(ctx, 'rej.user', 'candidate', 'Passw0rd!x');
    const proofBody = {
      payerCardLast4: '4321',
      bankReference: 'ABC-1',
      paidAt: new Date(Date.now() - 1000).toISOString(),
    };
    await call(ctx, 'POST', '/api/v1/me/registration/proof', { cookie, body: proofBody });
    const id = (
      await call(ctx, 'GET', '/api/v1/admin/payments?status=SUBMITTED', { cookie: admin })
    ).body.items[0].id;
    expect(
      (
        await call(ctx, 'POST', `/api/v1/admin/payments/${id}/reject`, {
          cookie: admin,
          body: { reason: '' },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(ctx, 'POST', `/api/v1/admin/payments/${id}/reject`, {
          cookie: admin,
          body: { reason: 'Amount does not match' },
        })
      ).body.status,
    ).toBe('REJECTED');
    const mine = (await call(ctx, 'GET', '/api/v1/me/registration', { cookie })).body;
    expect(mine).toMatchObject({ status: 'REJECTED', rejectReason: 'Amount does not match' });
    const again = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
      cookie,
      body: { ...proofBody, bankReference: 'ABC-2' },
    });
    expect(again.body).toMatchObject({
      status: 'SUBMITTED',
      rejectReason: null,
      bankReference: 'ABC-2',
    });
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/payments/${id}/approve`, { cookie: admin })).body
        .status,
    ).toBe('APPROVED');
    expect((await call(ctx, 'GET', '/api/v1/me/exams', { cookie })).status).toBe(200);
  });

  it('warns about a reused tracking number and about the same amount at the same time', async () => {
    const mk = async (u: string, ref: string, paidAt: Date) => {
      await register({ username: u });
      const c = await login(ctx, u, 'candidate', 'Passw0rd!x');
      await call(ctx, 'POST', '/api/v1/me/registration/proof', {
        cookie: c,
        body: {
          payerCardLast4: '1111',
          bankReference: ref,
          paidAt: paidAt.toISOString(),
          amountPaidToman: 2_101_000,
        },
      });
    };
    const t = new Date(Date.now() - 5 * 60_000);
    await mk('dup.a', 'SAME-REF', t);
    await mk('dup.b', 'same-ref', new Date(t.getTime() - HOUR + 1000)); // same number, other time
    await mk('dup.c', 'OTHER', new Date(t.getTime() + 3 * 60_000)); // same amount within 10 min of dup.a
    const list = (
      await call(ctx, 'GET', '/api/v1/admin/payments?status=SUBMITTED', { cookie: admin })
    ).body.items as { id: string; user: { username: string } }[];
    const det = async (u: string) =>
      (
        await call(
          ctx,
          'GET',
          `/api/v1/admin/payments/${list.find((x) => x.user.username === u)!.id}`,
          { cookie: admin },
        )
      ).body;
    expect((await det('dup.b')).warnings.map((w: { type: string }) => w.type)).toContain(
      'SAME_REFERENCE',
    );
    expect((await det('dup.a')).warnings.map((w: { type: string }) => w.type)).toContain(
      'SAME_REFERENCE',
    );
    expect((await det('dup.c')).warnings.map((w: { type: string }) => w.type)).toContain(
      'SAME_AMOUNT_AND_TIME',
    );
  });

  it('two people uploading the same receipt image can each attach it (images are de-duplicated)', async () => {
    const png = makeSmallPng();
    const boundary = '----d';
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="r.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const ids: string[] = [];
    for (const u of ['same.img.a', 'same.img.b']) {
      await register({ username: u });
      const cookie = await login(ctx, u, 'candidate', 'Passw0rd!x');
      const up = await call(ctx, 'POST', '/api/v1/me/registration/receipt', {
        cookie,
        payload,
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      });
      expect(up.status).toBe(201);
      ids.push(up.body.id);
      const p = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
        cookie,
        body: {
          payerCardLast4: '1234',
          bankReference: 'IMG-' + u,
          paidAt: new Date(Date.now() - 1000).toISOString(),
          receiptMediaId: up.body.id,
        },
      });
      expect(p.status, u).toBe(200);
    }
    expect(ids[0]).toBe(ids[1]); // one stored image
    // ...but nobody can attach an image they never uploaded
    await register({ username: 'same.img.c' });
    const c = await login(ctx, 'same.img.c', 'candidate', 'Passw0rd!x');
    const bad = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
      cookie: c,
      body: {
        payerCardLast4: '1234',
        bankReference: 'IMG-c',
        paidAt: new Date(Date.now() - 1000).toISOString(),
        receiptMediaId: ids[0],
      },
    });
    expect(bad.status).toBe(400);
  });

  it('manual (foreign) payment shows EUR instructions and works without any exchange rate', async () => {
    await ctx.prisma.exchangeRate.deleteMany();
    expect((await call(ctx, 'GET', '/api/v1/public/registration')).body).toMatchObject({
      open: true,
      cardAvailable: false,
    });
    const card = await register({ username: 'abroad.0' });
    expect(card.status).toBe(409);
    expect(card.body.code).toBe('RATE_UNAVAILABLE');
    const r = await register({ username: 'abroad.1', paymentMethod: 'MANUAL_OTHER' });
    expect(r.status).toBe(201);
    expect(r.body.order).toMatchObject({
      paymentMethod: 'MANUAL_OTHER',
      amountIrr: null,
      priceEur: 30,
      instructions: null,
    });
    expect(r.body.order.manualInstructions).toContain('bank transfer');
    const c = await login(ctx, 'abroad.1', 'candidate', 'Passw0rd!x');
    const p = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
      cookie: c,
      body: { bankReference: 'EUR-77', paidAt: new Date(Date.now() - 1000).toISOString() },
    });
    expect(p.body.status).toBe('SUBMITTED');
  });
});

describe('price quote: expiry, rounding, rate rules', () => {
  it('an expired quote is replaced by a fresh one at the current rate', async () => {
    const r = await register({ username: 'exp.user' });
    const cookie = await login(ctx, 'exp.user', 'candidate', 'Passw0rd!x');
    expect((await call(ctx, 'POST', '/api/v1/me/registration/requote', { cookie })).status).toBe(
      409,
    ); // still valid
    await ctx.prisma.order.update({
      where: { id: r.body.order.id },
      data: { quoteExpiresAt: new Date(Date.now() - 1000) },
    });
    const view = (await call(ctx, 'GET', '/api/v1/me/registration', { cookie })).body;
    expect(view).toMatchObject({ status: 'EXPIRED', expired: true });
    // paying after the quote ran out is refused…
    const late = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
      cookie,
      body: { payerCardLast4: '1234', bankReference: 'LATE-1', paidAt: new Date().toISOString() },
    });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('QUOTE_EXPIRED');
    await setManualRate(800_000);
    const fresh = (await call(ctx, 'POST', '/api/v1/me/registration/requote', { cookie })).body;
    expect(fresh).toMatchObject({ status: 'QUOTED', amountIrr: 24_000_000, eurIrrRate: 800_000 });
    expect(fresh.id).not.toBe(r.body.order.id);
    expect(
      (await ctx.prisma.order.findUniqueOrThrow({ where: { id: r.body.order.id } })).status,
    ).toBe('EXPIRED');
  });

  it('…but a payment made before the quote ran out is still honoured', async () => {
    const r = await register({ username: 'early.pay' });
    const cookie = await login(ctx, 'early.pay', 'candidate', 'Passw0rd!x');
    await ctx.prisma.order.update({
      where: { id: r.body.order.id },
      data: { quoteExpiresAt: new Date(Date.now() - 60_000) },
    });
    const ok = await call(ctx, 'POST', '/api/v1/me/registration/proof', {
      cookie,
      body: {
        payerCardLast4: '1234',
        bankReference: 'EARLY-1',
        paidAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('SUBMITTED');
  });

  it('uses the live rate, keeps the last received one when the feed is down; a pinned manual rate beats both', async () => {
    const mkAuto = (hoursAgo: number, rate: number) =>
      ctx.prisma.exchangeRate.create({
        data: {
          pair: 'EUR_IRR',
          rate,
          kind: 'SELL',
          source: 'BONBAST',
          fetchedAt: new Date(Date.now() - hoursAgo * HOUR),
        },
      });
    await mkAuto(8, 900_000); // old, but the last one received: still used (the feed is "down")
    expect((await register({ username: 'stale.1' })).body.order).toMatchObject({
      eurIrrRate: 900_000,
    });
    await mkAuto(1, 650_000); // a newer automatic rate replaces it
    expect((await register({ username: 'stale.2' })).body.order).toMatchObject({
      eurIrrRate: 650_000,
      amountIrr: 19_500_000,
    });
    expect(
      (
        await call(ctx, 'POST', '/api/v1/admin/rates/pin', {
          cookie: admin,
          body: { pinned: true },
        })
      ).body.pinned,
    ).toBe(true);
    expect((await register({ username: 'stale.3' })).body.order).toMatchObject({
      eurIrrRate: 700_123,
    });
    const st = (await call(ctx, 'GET', '/api/v1/admin/rates', { cookie: admin })).body;
    expect(st.current).toMatchObject({ rateIrr: 700_123, source: 'MANUAL' });
    expect(st.history.length).toBeGreaterThanOrEqual(3);
  });

  it('never makes an outgoing HTTP request while serving users', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('network is blocked in this test');
    });
    const r = await register({ username: 'offline.user' });
    expect(r.status).toBe(201);
    const cookie = await login(ctx, 'offline.user', 'candidate', 'Passw0rd!x');
    await ctx.prisma.order.update({
      where: { id: r.body.order.id },
      data: { quoteExpiresAt: new Date(Date.now() - 1000) },
    });
    expect((await call(ctx, 'POST', '/api/v1/me/registration/requote', { cookie })).status).toBe(
      200,
    );
    expect((await call(ctx, 'GET', '/api/v1/public/registration')).status).toBe(200);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('validation, uniqueness, captcha', () => {
  it('checks the national code, passwords, terms and university; Persian digits are accepted', async () => {
    const bad = await register({
      nationalId: '1234567890',
      confirmPassword: 'different',
      acceptTerms: false,
    });
    expect(bad.status).toBe(400);
    const paths = bad.body.issues.map((i: { path: string }) => i.path);
    expect(paths).toEqual(expect.arrayContaining(['acceptTerms']));
    const cross = await register({ nationalId: '1234567890', confirmPassword: 'different' });
    expect(cross.body.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['nationalId', 'confirmPassword']),
    );
    const fa = await register({
      nationalId: nid(900).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!),
      phone: '۰۹۱۲۹۹۹۸۷۶۵',
    });
    expect(fa.status).toBe(201);
    expect(isValidIranianNationalId(nid(900))).toBe(true);
    const other = await register({ universityId: null, universityOther: 'A small school' });
    expect(other.status).toBe(201);
    expect(
      (await ctx.prisma.user.findFirstOrThrow({ where: { universityOther: 'A small school' } }))
        .universityId,
    ).toBeNull();
  });

  it('username, phone and national ID must be unique (live check and server check)', async () => {
    const first = await form({ username: 'taken.one' });
    expect((await call(ctx, 'POST', '/api/v1/public/register', { body: first })).status).toBe(201);
    const av = async (q: string) =>
      (await call(ctx, 'GET', `/api/v1/public/availability?${q}`)).body.available;
    expect(await av('field=username&value=Taken.One')).toBe(false);
    expect(await av('field=username&value=free.name')).toBe(true);
    expect(await av(`field=phone&value=${encodeURIComponent(first.phone)}`)).toBe(false);
    expect(await av(`field=nationalId&value=${first.nationalId}&nationalIdType=IR_NATIONAL`)).toBe(
      false,
    );
    for (const [over, path] of [
      [{ username: 'taken.one' }, 'username'],
      [{ phone: first.phone }, 'phone'],
      [{ nationalId: first.nationalId }, 'nationalId'],
    ] as const) {
      const r = await register(over as Record<string, unknown>);
      expect(r.status, path).toBe(409);
      expect(r.body.issues[0].path).toBe(path);
    }
  });

  it('rejects a missing, forged or reused captcha', async () => {
    expect((await register({ captcha: 'x'.repeat(30) })).body.code).toBe('CAPTCHA_FAILED');
    const f = await form();
    expect((await call(ctx, 'POST', '/api/v1/public/register', { body: f })).status).toBe(201);
    const replay = await call(ctx, 'POST', '/api/v1/public/register', {
      body: { ...f, username: 'replay.1', phone: '09129998877', nationalId: nid(777) },
    });
    expect(replay.status).toBe(400);
    expect(replay.body.code).toBe('CAPTCHA_FAILED');
    const ch = (await call(ctx, 'GET', '/api/v1/public/captcha')).body;
    const wrongNumber = Buffer.from(JSON.stringify({ ...ch, number: 0 })).toString('base64');
    expect((await register({ captcha: wrongNumber })).body.code).toBe('CAPTCHA_FAILED');
  });

  it('closed registration, inactive plans and unknown plans are refused', async () => {
    await call(ctx, 'PUT', '/api/v1/admin/settings/registration', {
      cookie: admin,
      body: settingsBody({ enabled: false }),
    });
    expect((await call(ctx, 'GET', '/api/v1/public/registration')).body).toMatchObject({
      open: false,
      reason: 'DISABLED',
      plans: [], // no price leaves the server while sign-up is closed
    });
    expect((await register()).status).toBe(409);
    await call(ctx, 'PUT', '/api/v1/admin/settings/registration', {
      cookie: admin,
      body: settingsBody(),
    });
    expect((await register({ planId: '0190a000-0000-7000-8000-0000000000ff' })).status).toBe(400);
    await call(ctx, 'PUT', `/api/v1/admin/plans/${planId}`, {
      cookie: admin,
      body: { title: 'x', priceEur: 30, active: false },
    });
    expect((await call(ctx, 'GET', '/api/v1/public/registration')).body).toMatchObject({
      open: false,
      reason: 'NO_PLANS',
    });
  });
});

describe('privacy of the national ID (CR1)', () => {
  it('is stored encrypted, shown masked, revealed only to a Super Admin with an audit entry', async () => {
    const f = await form({ username: 'priv.user' });
    await call(ctx, 'POST', '/api/v1/public/register', { body: f });
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { username: 'priv.user' } });
    expect(Buffer.from(row.nationalIdEnc!).includes(Buffer.from(f.nationalId))).toBe(false);
    expect(Buffer.from(row.nationalIdEnc!).length).toBeGreaterThan(29);
    expect(row.nationalIdHmac!.length).toBe(32);
    const raw = await ctx.prisma.$queryRawUnsafe<{ x: string }[]>(
      `SELECT encode(national_id_enc, 'escape') AS x FROM users WHERE username = 'priv.user'`,
    );
    expect(raw[0]!.x).not.toContain(f.nationalId);

    const list = await call(ctx, 'GET', '/api/v1/admin/users?q=priv.user', { cookie: admin });
    expect(list.body.items[0]).toMatchObject({
      nationalIdMasked: `******${f.nationalId.slice(-4)}`,
      university: 'University of Pavia',
      registrationSource: 'SELF',
      status: 'PENDING_PAYMENT',
    });
    expect(JSON.stringify(list.body)).not.toContain(f.nationalId);

    expect(
      (await call(ctx, 'POST', `/api/v1/admin/users/${row.id}/national-id`, { cookie: designer }))
        .status,
    ).toBe(403);
    const rev = await call(ctx, 'POST', `/api/v1/admin/users/${row.id}/national-id`, {
      cookie: admin,
    });
    expect(rev.body).toMatchObject({ nationalId: f.nationalId, type: 'IR_NATIONAL' });
    const logged = await ctx.prisma.auditLog.findMany({
      where: { action: 'user.national_id_reveal', entityId: row.id },
    });
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged[0]!.diff ?? {})).not.toContain(f.nationalId);
  });

  it('designers never receive a national ID or phone, in any response shape', () => {
    const payload = {
      a: { nationalId: '0013542419', nationalIdMasked: '******2419', phone: '+98912', ok: 1 },
      list: [{ national_id_enc: 'x', nationalIdHmac: 'y', fine: true }],
    };
    expect(stripPhones(payload)).toEqual({ a: { ok: 1 }, list: [{ fine: true }] });
  });
});

describe('plans and universities', () => {
  it('a plan that has orders is deactivated, not deleted; unknown tags are refused', async () => {
    await register({ username: 'plan.user' });
    const del = await call(ctx, 'DELETE', `/api/v1/admin/plans/${planId}`, { cookie: admin });
    expect(del.body).toEqual({ deleted: false, deactivated: true });
    const empty = (
      await call(ctx, 'POST', '/api/v1/admin/plans', {
        cookie: admin,
        body: { title: 'Spare', priceEur: 10 },
      })
    ).body.id;
    expect(
      (await call(ctx, 'DELETE', `/api/v1/admin/plans/${empty}`, { cookie: admin })).body,
    ).toEqual({ deleted: true, deactivated: false });
    expect(
      (
        await call(ctx, 'POST', '/api/v1/admin/plans', {
          cookie: admin,
          body: {
            title: 'Bad',
            priceEur: 10,
            grantsTagIds: ['0190a000-0000-7000-8000-0000000000ff'],
          },
        })
      ).status,
    ).toBe(400);
    // the university is used by plan.user, so it is hidden rather than deleted
    expect(
      (await call(ctx, 'DELETE', `/api/v1/admin/universities/${uniId}`, { cookie: admin })).body,
    ).toEqual({ deleted: false, deactivated: true });
  });

  it('plans outside their sales window are not offered', async () => {
    const soon = (
      await call(ctx, 'POST', '/api/v1/admin/plans', {
        cookie: admin,
        body: {
          title: 'Later',
          priceEur: 20,
          salesStart: new Date(Date.now() + HOUR).toISOString(),
        },
      })
    ).body.id;
    const titles = (await call(ctx, 'GET', '/api/v1/public/registration')).body.plans.map(
      (p: { title: string }) => p.title,
    );
    expect(titles).toContain('IMAT 2026 course');
    expect(titles).not.toContain('Later');
    expect((await register({ planId: soon })).status).toBe(400);
  });
});
