import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { Prisma } from '@prisma/client';
import {
  ErrorCodes,
  maskNationalId,
  normalizeNationalId,
  normalizePhone,
  normalizeUsername,
  quoteAmountIrr,
  registerSchema,
  type AdminPaymentDetailDto,
  type AdminPaymentRowDto,
  type OrderDto,
  type Paginated,
  type ProofInput,
  type PublicRegistrationDto,
  type RegisterResultDto,
  type RegistrationSettings,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import { RateLimitService } from '../common/rate-limit.service';
import { CryptoService } from '../common/crypto.service';
import { CaptchaService } from '../captcha/captcha.service';
import { RatesService } from '../rates/rates.service';
import { SecurityAlertService } from '../security/security-alert.service';
import { MediaService } from '../media/media.service';
import { apiError, AuthContext } from '../common/http';
import { RegistrationSettingsService } from './settings.service';

const orderInclude = { plan: { select: { id: true, title: true } } } as const;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const BIG = (n: bigint | null | undefined) => (n === null || n === undefined ? null : Number(n));
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const invalid = (path: string, message: string) =>
  apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, message, { issues: [{ path, message }] });
const taken = (path: string, message: string) =>
  apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, message, { issues: [{ path, message }] });

@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly limiter: RateLimitService,
    private readonly crypto: CryptoService,
    private readonly captcha: CaptchaService,
    private readonly rates: RatesService,
    private readonly settings: RegistrationSettingsService,
    private readonly media: MediaService,
    private readonly alerts: SecurityAlertService,
    @Inject(ENV) private readonly cfg: Env,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ───────────── public ─────────────

  private async salesPlans(now: Date) {
    return this.prisma.registrationPlan.findMany({
      where: {
        active: true,
        AND: [
          { OR: [{ salesStart: null }, { salesStart: { lte: now } }] },
          { OR: [{ salesEnd: null }, { salesEnd: { gt: now } }] },
        ],
      },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
  }

  async publicInfo(now = new Date()): Promise<PublicRegistrationDto> {
    const s = await this.settings.get();
    const [plans, universities, rate] = await Promise.all([
      this.salesPlans(now),
      this.prisma.university.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.rates.current(now, s),
    ]);
    const reason =
      this.cfg.REGION !== 'IR'
        ? 'OTHER_REGION'
        : !s.enabled
          ? 'DISABLED'
          : plans.length === 0
            ? 'NO_PLANS'
            : null;
    // While sign-up is closed the plans (and their prices) stay private, unless the team chose to show prices.
    const site = await this.prisma.setting.findUnique({ where: { key: 'site.settings' } });
    const showPrices =
      (site?.value as { flags?: { showPrices?: boolean } } | null)?.flags?.showPrices === true;
    return {
      open: reason === null,
      reason,
      cardAvailable: rate !== null,
      peerUrl: this.cfg.REGION !== 'IR' ? this.cfg.PEER_PUBLIC_URL || null : null,
      plans: (reason === null || showPrices ? plans : []).map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        priceEur: Number(p.priceEur),
        priceIrr: rate ? quoteAmountIrr(Number(p.priceEur), rate.rate, s.roundingIrr) : null,
      })),
      universities: universities.map((u) => ({
        id: u.id,
        name: u.name,
        country: u.country,
        city: u.city,
      })),
      terms: s.terms,
      privacy: s.privacy,
    };
  }

  async availability(
    field: 'username' | 'phone' | 'nationalId',
    value: string,
    idType?: 'IR_NATIONAL' | 'FOREIGN',
  ) {
    if (field === 'username') {
      const u = normalizeUsername(value);
      return {
        available: !(await this.prisma.user.findFirst({
          where: { username: u },
          select: { id: true },
        })),
      };
    }
    if (field === 'phone') {
      const p = normalizePhone(value);
      if (!p) return { available: true };
      return {
        available: !(await this.prisma.user.findFirst({
          where: { phoneE164: p, deletedAt: null },
          select: { id: true },
        })),
      };
    }
    const n = normalizeNationalId(idType ?? 'IR_NATIONAL', value);
    return {
      available: !(await this.prisma.user.findFirst({
        where: { nationalIdHmac: this.crypto.hmac(n) },
        select: { id: true },
      })),
    };
  }

  // ───────────── order dto ─────────────

  private async dto(o: OrderRow, now = new Date(), s?: RegistrationSettings): Promise<OrderDto> {
    const cfg = s ?? (await this.settings.get());
    const expired = o.status === 'QUOTED' && o.quoteExpiresAt <= now;
    const card = o.paymentMethod === 'CARD_TO_CARD' && cfg.cardNumber;
    return {
      id: o.id,
      status: expired ? 'EXPIRED' : o.status,
      paymentMethod: o.paymentMethod,
      plan: o.plan,
      priceEur: Number(o.priceEur),
      amountIrr: BIG(o.amountIrr),
      eurIrrRate: o.eurIrrRate === null ? null : Number(o.eurIrrRate),
      quoteExpiresAt: o.quoteExpiresAt.toISOString(),
      expired,
      bankReference: o.bankReference,
      payerCardLast4: o.payerCardLast4,
      paidAt: iso(o.paidAt),
      amountPaidIrr: BIG(o.amountPaidIrr),
      hasReceipt: o.receiptMediaId !== null,
      rejectReason: o.rejectReason,
      serverNow: now.toISOString(),
      instructions: card
        ? { cardNumber: cfg.cardNumber, holderName: cfg.holderName, iban: cfg.iban }
        : null,
      manualInstructions: o.paymentMethod === 'MANUAL_OTHER' ? cfg.manualInstructions : null,
    };
  }

  private async newQuote(
    tx: Prisma.TransactionClient,
    userId: string,
    plan: { id: string; priceEur: Prisma.Decimal },
    method: 'CARD_TO_CARD' | 'MANUAL_OTHER',
    s: RegistrationSettings,
    now: Date,
  ): Promise<OrderRow> {
    let rate: Awaited<ReturnType<RatesService['current']>> = null;
    if (method === 'CARD_TO_CARD') {
      rate = await this.rates.current(now, s);
      if (!rate)
        throw apiError(
          HttpStatus.CONFLICT,
          'RATE_UNAVAILABLE',
          'Registration is temporarily unavailable. Please try again later.',
        );
    }
    return tx.order.create({
      include: orderInclude,
      data: {
        userId,
        planId: plan.id,
        paymentMethod: method,
        priceEur: plan.priceEur,
        eurIrrRate: rate?.rate ?? null,
        rateSource: rate?.source ?? null,
        rateFetchedAt: rate?.fetchedAt ?? null,
        amountIrr: rate
          ? BigInt(quoteAmountIrr(Number(plan.priceEur), rate.rate, s.roundingIrr))
          : null,
        quoteExpiresAt: new Date(now.getTime() + s.quoteMinutes * 60_000),
        status: 'QUOTED',
      },
    });
  }

  // ───────────── register ─────────────

  async register(raw: unknown, ip: string, now = new Date()): Promise<RegisterResultDto> {
    const ipHit = await this.limiter.hit(`reg:ip:${ip}`, this.cfg.REGISTER_PER_IP_PER_HOUR, 3600);
    if (!ipHit.allowed)
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many sign-ups from your network. Try again later.',
        {
          retryAfterSec: ipHit.retryAfterSec,
        },
      );
    const parsed = registerSchema.safeParse(raw ?? {});
    if (!parsed.success)
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Please check the form.', {
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    const v = parsed.data;
    const phoneHit = await this.limiter.hit(
      `reg:phone:${v.phone}`,
      this.cfg.REGISTER_PER_PHONE_PER_HOUR,
      3600,
    );
    if (!phoneHit.allowed)
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many attempts with this phone number. Try again later.',
      );
    if (!(await this.captcha.verify(v.captcha)))
      throw apiError(
        HttpStatus.BAD_REQUEST,
        'CAPTCHA_FAILED',
        'The anti-bot check failed. Please try again.',
        {
          issues: [{ path: 'captcha', message: 'The anti-bot check failed. Please try again.' }],
        },
      );

    const s = await this.settings.get();
    if (this.cfg.REGION !== 'IR')
      throw apiError(HttpStatus.CONFLICT, 'OTHER_REGION', 'Registration happens on the main site.');
    if (!s.enabled)
      throw apiError(HttpStatus.CONFLICT, 'REGISTRATION_CLOSED', 'Registration is closed.');
    const plan = (await this.salesPlans(now)).find((p) => p.id === v.planId);
    if (!plan) throw invalid('planId', 'This plan is not available.');
    if (
      v.universityId &&
      !(await this.prisma.university.findFirst({
        where: { id: v.universityId, active: true },
        select: { id: true },
      }))
    )
      throw invalid('universityId', 'Unknown university.');

    const nid = normalizeNationalId(v.nationalIdType, v.nationalId);
    const hmac = this.crypto.hmac(nid);
    const [byName, byPhone, byNid] = await Promise.all([
      this.prisma.user.findFirst({ where: { username: v.username }, select: { id: true } }),
      this.prisma.user.findFirst({
        where: { phoneE164: v.phone, deletedAt: null },
        select: { id: true },
      }),
      this.prisma.user.findFirst({ where: { nationalIdHmac: hmac }, select: { id: true } }),
    ]);
    if (byName) throw taken('username', 'This username is taken.');
    if (byPhone) throw taken('phone', 'This phone number is already registered.');
    if (byNid) throw taken('nationalId', 'This ID is already registered.');

    const passwordHash = await this.passwords.hash(v.password);
    const order = await this.prisma
      .$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            firstName: v.firstName,
            lastName: v.lastName,
            phoneE164: v.phone,
            username: v.username,
            passwordHash,
            role: 'CANDIDATE',
            status: 'PENDING_PAYMENT',
            homeRegion: 'IR',
            registrationSource: 'SELF',
            nationalIdEnc: this.crypto.encrypt(nid),
            nationalIdHmac: hmac,
            nationalIdType: v.nationalIdType,
            email: v.email ?? null,
            universityId: v.universityId ?? null,
            universityOther: v.universityId ? null : (v.universityOther ?? null),
          },
        });
        const o = await this.newQuote(tx, user.id, plan, v.paymentMethod, s, now);
        await this.audit.log(
          {
            actorId: user.id,
            action: 'registration.created',
            entity: 'user',
            entityId: user.id,
            diff: { plan: plan.id, method: v.paymentMethod },
            ip,
          },
          tx,
        );
        return o;
      })
      .catch((e: unknown) => {
        // Two sign-ups racing for the same username / ID: the database unique indexes decide.
        if ((e as { code?: string }).code === 'P2002')
          throw taken('username', 'This username, phone or ID is already registered.');
        throw e;
      });
    return { username: v.username, order: await this.dto(order, now, s) };
  }

  // ───────────── the payer's own order ─────────────

  private async latest(userId: string): Promise<OrderRow> {
    const o = await this.prisma.order.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: orderInclude,
    });
    if (!o) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'No registration found.');
    return o;
  }

  async myOrder(userId: string, now = new Date()): Promise<OrderDto> {
    // An expired quote is reported as such (`expired`) and replaced on request; nothing is written on read.
    return this.dto(await this.latest(userId), now);
  }

  async requote(userId: string, now = new Date()): Promise<OrderDto> {
    const s = await this.settings.get();
    const old = await this.latest(userId);
    const expired =
      (old.status === 'QUOTED' && old.quoteExpiresAt <= now) || old.status === 'EXPIRED';
    if (!expired)
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'Your current price is still valid.',
      );
    const plan = await this.prisma.registrationPlan.findUniqueOrThrow({
      where: { id: old.planId },
    });
    const fresh = await this.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id: old.id }, data: { status: 'EXPIRED' } });
      return this.newQuote(tx, userId, plan, old.paymentMethod, s, now);
    });
    return this.dto(fresh, now, s);
  }

  async uploadReceipt(auth: AuthContext, buf: Buffer, ip: string) {
    const m = await this.media.uploadImage(buf, { auth, ip });
    // Images are de-duplicated by content, so ownership is tracked per user instead of on the media row.
    await this.redis.sadd(`receipts:${auth.userId}`, m.id);
    await this.redis.expire(`receipts:${auth.userId}`, 14 * 24 * 3600);
    return { id: m.id };
  }

  async submitProof(userId: string, input: ProofInput, now = new Date()): Promise<OrderDto> {
    const o = await this.latest(userId);
    if (o.status !== 'QUOTED' && o.status !== 'REJECTED' && o.status !== 'EXPIRED')
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'This payment has already been submitted.',
      );
    // A quote that ran out can still be honoured if the payment was made before it did.
    if (
      (o.status === 'QUOTED' || o.status === 'EXPIRED') &&
      o.quoteExpiresAt <= now &&
      input.paidAt > o.quoteExpiresAt
    )
      throw apiError(
        HttpStatus.CONFLICT,
        'QUOTE_EXPIRED',
        'This price has expired. Please request a new price.',
      );
    if (input.paidAt.getTime() > now.getTime() + 5 * 60_000)
      throw invalid('paidAt', 'The payment time is in the future.');
    if (input.paidAt.getTime() < now.getTime() - 30 * 24 * 3600_000)
      throw invalid('paidAt', 'The payment time is too old.');
    if (o.paymentMethod === 'CARD_TO_CARD' && !input.payerCardLast4)
      throw invalid('payerCardLast4', 'Enter the last 4 digits of your card');
    if (input.receiptMediaId) {
      const mine = await this.redis.sismember(`receipts:${userId}`, input.receiptMediaId);
      if (!mine) throw invalid('receiptMediaId', 'Unknown receipt image.');
    }
    const updated = await this.prisma.order.update({
      where: { id: o.id },
      include: orderInclude,
      data: {
        status: 'SUBMITTED',
        payerCardLast4: input.payerCardLast4 ?? null,
        bankReference: input.bankReference,
        paidAt: input.paidAt,
        amountPaidIrr: input.amountPaidToman ? BigInt(input.amountPaidToman) * 10n : null,
        receiptMediaId: input.receiptMediaId ?? o.receiptMediaId,
        rejectReason: null,
      },
    });
    await this.audit.log({
      actorId: userId,
      action: 'payment.submitted',
      entity: 'order',
      entityId: o.id,
    });
    return this.dto(updated, now);
  }

  // ───────────── admin: payments queue ─────────────

  private row(
    o: OrderRow & { user: { id: string; username: string; firstName: string; lastName: string } },
  ): AdminPaymentRowDto {
    return {
      id: o.id,
      status: o.status,
      paymentMethod: o.paymentMethod,
      createdAt: o.createdAt.toISOString(),
      user: o.user,
      plan: o.plan,
      priceEur: Number(o.priceEur),
      amountIrr: BIG(o.amountIrr),
      amountPaidIrr: BIG(o.amountPaidIrr),
      bankReference: o.bankReference,
      paidAt: iso(o.paidAt),
      hasReceipt: o.receiptMediaId !== null,
    };
  }

  async listPayments(q: {
    status?: string;
    q?: string;
    page: number;
    pageSize: number;
  }): Promise<Paginated<AdminPaymentRowDto>> {
    const where: Prisma.OrderWhereInput = {
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.q
        ? {
            OR: [
              { bankReference: { contains: q.q, mode: 'insensitive' } },
              { user: { username: { contains: q.q, mode: 'insensitive' } } },
              { user: { lastName: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: [{ updatedAt: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          ...orderInclude,
          user: { select: { id: true, username: true, firstName: true, lastName: true } },
        },
      }),
    ]);
    return { items: rows.map((r) => this.row(r)), total, page: q.page, pageSize: q.pageSize };
  }

  async paymentDetail(id: string): Promise<AdminPaymentDetailDto> {
    const o = await this.prisma.order.findUnique({
      where: { id },
      include: {
        ...orderInclude,
        reviewer: { select: { username: true } },
        user: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            email: true,
            nationalIdEnc: true,
            universityOther: true,
            university: { select: { name: true } },
          },
        },
      },
    });
    if (!o) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Payment not found.');
    const warnings: AdminPaymentDetailDto['warnings'] = [];
    if (o.bankReference) {
      const same = await this.prisma.order.findMany({
        where: {
          id: { not: id },
          bankReference: { equals: o.bankReference, mode: 'insensitive' },
          status: { not: 'EXPIRED' },
        },
        include: { user: { select: { username: true } } },
        take: 5,
      });
      for (const x of same)
        warnings.push({
          type: 'SAME_REFERENCE',
          message: `The same tracking number was used by ${x.user.username}.`,
          orderId: x.id,
          username: x.user.username,
        });
    }
    if (o.amountPaidIrr !== null && o.paidAt) {
      const near = await this.prisma.order.findMany({
        where: {
          id: { not: id },
          amountPaidIrr: o.amountPaidIrr,
          paidAt: {
            gte: new Date(o.paidAt.getTime() - 600_000),
            lte: new Date(o.paidAt.getTime() + 600_000),
          },
          status: { not: 'EXPIRED' },
        },
        include: { user: { select: { username: true } } },
        take: 5,
      });
      for (const x of near)
        warnings.push({
          type: 'SAME_AMOUNT_AND_TIME',
          message: `${x.user.username} paid the same amount within 10 minutes.`,
          orderId: x.id,
          username: x.user.username,
        });
    }
    if (o.amountIrr !== null && o.amountPaidIrr !== null && o.amountIrr !== o.amountPaidIrr)
      warnings.push({
        type: 'AMOUNT_DIFFERS',
        message: 'The amount paid is different from the quoted amount.',
        orderId: null,
        username: null,
      });
    return {
      ...this.row(o),
      payerCardLast4: o.payerCardLast4,
      eurIrrRate: o.eurIrrRate === null ? null : Number(o.eurIrrRate),
      rateSource: o.rateSource,
      rateFetchedAt: iso(o.rateFetchedAt),
      quoteExpiresAt: o.quoteExpiresAt.toISOString(),
      receiptMediaId: o.receiptMediaId,
      rejectReason: o.rejectReason,
      reviewedAt: iso(o.reviewedAt),
      reviewedBy: o.reviewer?.username ?? null,
      university: o.user.university?.name ?? o.user.universityOther ?? null,
      nationalIdMasked: o.user.nationalIdEnc
        ? maskNationalId(this.crypto.decrypt(o.user.nationalIdEnc))
        : null,
      email: o.user.email,
      warnings,
    };
  }

  async approve(id: string, actor: { userId: string; ip: string }): Promise<AdminPaymentDetailDto> {
    const o = await this.prisma.order.findUnique({ where: { id }, include: { plan: true } });
    if (!o) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Payment not found.');
    if (o.status !== 'SUBMITTED')
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'Only a submitted payment can be approved.',
      );
    await this.prisma.$transaction(async (tx) => {
      // Guard against two admins approving at once.
      const done = await tx.order.updateMany({
        where: { id, status: 'SUBMITTED' },
        data: {
          status: 'APPROVED',
          reviewedById: actor.userId,
          reviewedAt: new Date(),
          rejectReason: null,
        },
      });
      if (done.count !== 1)
        throw apiError(
          HttpStatus.CONFLICT,
          ErrorCodes.CONFLICT,
          'This payment was already reviewed.',
        );
      // Only a person still waiting for payment is activated; an account that staff disabled stays disabled.
      await tx.user.updateMany({
        where: { id: o.userId, status: 'PENDING_PAYMENT' },
        data: { status: 'ACTIVE' },
      });
      const tags = await tx.tag.findMany({
        where: { id: { in: o.plan.grantsTagIds } },
        select: { id: true },
      });
      if (tags.length)
        await tx.userTag.createMany({
          data: tags.map((t) => ({ userId: o.userId, tagId: t.id })),
          skipDuplicates: true,
        });
      await this.audit.log(
        {
          actorId: actor.userId,
          action: 'payment.approved',
          entity: 'order',
          entityId: id,
          diff: { user: o.userId, tags: tags.length },
          ip: actor.ip,
        },
        tx,
      );
    });
    await this.sessions.invalidateUserCache(o.userId);
    await this.watchDecisionRate(actor);
    return this.paymentDetail(id);
  }

  /** More than 20 approvals by one person within 10 minutes is unusual (a stolen account, or a mistake): tell someone. */
  private async watchDecisionRate(actor: { userId: string; ip: string }): Promise<void> {
    const key = `pay:decisions:${actor.userId}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 600);
    if (n > 20) {
      await this.alerts.raise(
        'payment_burst',
        { approvals: n, windowMinutes: 10 },
        { actorId: actor.userId, ip: actor.ip },
      );
    }
  }

  async reject(
    id: string,
    reason: string,
    actor: { userId: string; ip: string },
  ): Promise<AdminPaymentDetailDto> {
    const o = await this.prisma.order.findUnique({
      where: { id },
      select: { id: true, status: true, userId: true },
    });
    if (!o) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Payment not found.');
    if (o.status !== 'SUBMITTED')
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'Only a submitted payment can be rejected.',
      );
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.order.updateMany({
        where: { id, status: 'SUBMITTED' },
        data: {
          status: 'REJECTED',
          rejectReason: reason,
          reviewedById: actor.userId,
          reviewedAt: new Date(),
        },
      });
      if (done.count !== 1)
        throw apiError(
          HttpStatus.CONFLICT,
          ErrorCodes.CONFLICT,
          'This payment was already reviewed.',
        );
      await this.audit.log(
        {
          actorId: actor.userId,
          action: 'payment.rejected',
          entity: 'order',
          entityId: id,
          diff: { reason },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.paymentDetail(id);
  }

  // ───────────── national ID reveal (Super Admin, audited) ─────────────

  async revealNationalId(
    userId: string,
    actor: { userId: string; ip: string },
  ): Promise<{ nationalId: string | null; type: string | null }> {
    const u = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true, nationalIdEnc: true, nationalIdType: true },
    });
    if (!u) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'User not found.');
    await this.audit.log({
      actorId: actor.userId,
      action: 'user.national_id_reveal',
      entity: 'user',
      entityId: userId,
      ip: actor.ip,
    });
    return {
      nationalId: u.nationalIdEnc ? this.crypto.decrypt(u.nationalIdEnc) : null,
      type: u.nationalIdType,
    };
  }
}
