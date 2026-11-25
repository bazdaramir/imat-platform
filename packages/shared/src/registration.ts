import { z } from 'zod';
import { normalizeDigits } from './digits';
import { normalizePhone } from './phone';
import { passwordSchema } from './schemas';
import { isValidUsername, normalizeUsername } from './username';

/** Self-registration and card-to-card payment (CR1). Money is stored as integer IRR + the EUR price. */

// ───────────── national ID ─────────────

/** Iranian national code: 10 digits, not all equal, and the standard check digit. */
export function isValidIranianNationalId(input: string): boolean {
  const s = normalizeDigits(String(input ?? '')).trim();
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false;
  const digits = [...s].map(Number);
  const sum = digits.slice(0, 9).reduce((acc, d, i) => acc + d * (10 - i), 0);
  const r = sum % 11;
  return digits[9] === (r < 2 ? r : 11 - r);
}

/** Passport / foreign ID: 5–20 letters or digits. */
export const FOREIGN_ID_RE = /^[A-Za-z0-9]{5,20}$/;

export const NATIONAL_ID_TYPES = ['IR_NATIONAL', 'FOREIGN'] as const;
export type NationalIdTypeValue = (typeof NATIONAL_ID_TYPES)[number];

export function normalizeNationalId(type: NationalIdTypeValue, input: string): string {
  const s = normalizeDigits(String(input ?? '')).trim();
  return type === 'IR_NATIONAL' ? s : s.toUpperCase();
}

export function isValidNationalId(type: NationalIdTypeValue, input: string): boolean {
  const s = normalizeNationalId(type, input);
  return type === 'IR_NATIONAL' ? isValidIranianNationalId(s) : FOREIGN_ID_RE.test(s);
}

/** "******1234": only the last four characters are shown in lists. */
export function maskNationalId(id: string): string {
  return `${'*'.repeat(Math.max(0, id.length - 4))}${id.slice(-4)}`;
}

// ───────────── price quote ─────────────

export const DEFAULT_ROUNDING_IRR = 10_000; // = 1,000 Toman

/**
 * EUR price × rate (IRR per EUR), rounded UP to the nearest `roundingIrr`. Integer arithmetic on
 * euro cents and rate hundredths so every server computes the same number.
 */
export function quoteAmountIrr(
  priceEur: number,
  eurIrrRate: number,
  roundingIrr: number = DEFAULT_ROUNDING_IRR,
): number {
  const cents = Math.round(priceEur * 100);
  const rateHundredths = Math.round(eurIrrRate * 100);
  const exact = (cents * rateHundredths) / 10_000; // IRR
  return Math.ceil(exact / roundingIrr - 1e-9) * roundingIrr;
}

export const irrToToman = (irr: number): number => Math.round(irr / 10);

/** "2,450,000 Toman" — Latin digits, thousands separators. */
export function formatToman(irr: number): string {
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(irrToToman(irr))} Toman`;
}

export const formatEur = (eur: number): string =>
  `€${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(eur)}`;

/** Where a quote's rate came from (§2.2): stale automatic rates fall back to the admin's manual one. */
export interface RateSnapshot {
  rate: number;
  source: 'BONBAST' | 'NAVASAN' | 'MANUAL';
  kind: 'SELL' | 'BUY' | 'AVG';
  fetchedAt: Date;
}
export function chooseRate(
  latestAuto: RateSnapshot | null,
  latestManual: RateSnapshot | null,
  opts: { pinManual: boolean; maxAgeMs: number; now: Date },
): RateSnapshot | null {
  // Policy: the LIVE rate always. If the feed is down, the last rate it gave us is kept (however old; the admin
  // panel shows a warning when it is). A manual rate is used only when an admin forces it, or when no automatic
  // rate has ever been received. `maxAgeMs` / `now` are kept for callers; they no longer discard a rate.
  if (opts.pinManual && latestManual) return latestManual;
  return latestAuto ?? latestManual;
}

// ───────────── input schemas ─────────────

export const PAYMENT_METHODS = ['CARD_TO_CARD', 'MANUAL_OTHER'] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

const nameField = z.string().trim().min(1, 'Required').max(60);

export const registerSchema = z
  .object({
    firstName: nameField,
    lastName: nameField,
    phone: z
      .string()
      .trim()
      .transform((v, ctx) => {
        const p = normalizePhone(v);
        if (!p) ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number' });
        return p ?? '';
      }),
    nationalIdType: z.enum(NATIONAL_ID_TYPES),
    nationalId: z.string().trim().min(5).max(30),
    email: z
      .string()
      .trim()
      .max(120)
      .email('Enter a valid email address')
      .or(z.literal(''))
      .optional()
      .transform((v) => (v ? v.toLowerCase() : null)),
    universityId: z.string().uuid().nullable().optional(),
    universityOther: z.string().trim().max(120).nullable().optional(),
    username: z
      .string()
      .transform(normalizeUsername)
      .refine(isValidUsername, 'Use 3–32 letters, digits, dots, dashes or underscores'),
    password: passwordSchema,
    confirmPassword: z.string(),
    planId: z.string().uuid(),
    paymentMethod: z.enum(PAYMENT_METHODS).default('CARD_TO_CARD'),
    acceptTerms: z.literal(true, { errorMap: () => ({ message: 'You must accept the terms' }) }),
    /** Solved proof-of-work (base64 JSON), see /public/captcha. */
    captcha: z.string().min(10).max(2000),
  })
  .superRefine((v, ctx) => {
    if (v.password !== v.confirmPassword)
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    if (!isValidNationalId(v.nationalIdType, v.nationalId))
      ctx.addIssue({
        code: 'custom',
        path: ['nationalId'],
        message:
          v.nationalIdType === 'IR_NATIONAL'
            ? 'This is not a valid Iranian national code'
            : 'Enter 5–20 letters or digits',
      });
    if (!v.universityId && !v.universityOther)
      ctx.addIssue({
        code: 'custom',
        path: ['universityId'],
        message: 'Choose a university or "Other / not decided"',
      });
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const availabilityQuerySchema = z.object({
  field: z.enum(['username', 'phone', 'nationalId']),
  value: z.string().min(1).max(60),
  nationalIdType: z.enum(NATIONAL_ID_TYPES).optional(),
});

export const proofSchema = z.object({
  /** Last four digits of the paying card (CARD_TO_CARD only). */
  payerCardLast4: z
    .string()
    .transform((v) => normalizeDigits(v).trim())
    .pipe(z.string().regex(/^\d{4}$/, 'Enter the last 4 digits of your card'))
    .optional(),
  bankReference: z.string().trim().min(3, 'Enter the tracking number').max(60),
  paidAt: z.coerce.date(),
  /** What was actually paid, in Toman (Latin digits). */
  amountPaidToman: z.number().int().min(1).max(100_000_000_000).optional(),
  receiptMediaId: z.string().uuid().optional(),
});
export type ProofInput = z.infer<typeof proofSchema>;

export const planSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  priceEur: z.number().min(0.01).max(100_000).multipleOf(0.01),
  active: z.boolean().default(true),
  salesStart: z.coerce.date().nullable().optional(),
  salesEnd: z.coerce.date().nullable().optional(),
  grantsTagIds: z.array(z.string().uuid()).max(50).default([]),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type PlanInput = z.infer<typeof planSchema>;

export const universitySchema = z.object({
  name: z.string().trim().min(1).max(160),
  country: z.string().trim().max(80).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type UniversityInput = z.infer<typeof universitySchema>;

export const rejectSchema = z.object({
  reason: z.string().trim().min(3, 'A reason is required').max(500),
});

export const registrationSettingsSchema = z.object({
  enabled: z.boolean(),
  cardNumber: z
    .string()
    .transform((v) => normalizeDigits(v).replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^\d{16}$/, 'A card number has 16 digits'))
    .or(z.literal('')),
  holderName: z.string().trim().max(120),
  iban: z
    .string()
    .transform((v) => normalizeDigits(v).replace(/\s/g, '').toUpperCase())
    .pipe(z.string().regex(/^IR\d{24}$/, 'A Sheba number looks like IR + 24 digits'))
    .or(z.literal('')),
  manualInstructions: z.string().max(4000),
  terms: z.string().max(20_000),
  privacy: z.string().max(20_000),
  quoteMinutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60),
  roundingIrr: z.number().int().min(1).max(1_000_000),
  rateKind: z.enum(['SELL', 'BUY', 'AVG']),
  pinManualRate: z.boolean(),
});
export type RegistrationSettings = z.infer<typeof registrationSettingsSchema>;

export const manualRateSchema = z.object({
  /** IRR per 1 EUR */
  rateIrr: z.number().int().min(1_000).max(100_000_000_000),
});

// ───────────── DTOs ─────────────

export interface PublicPlanDto {
  id: string;
  title: string;
  description: string | null;
  priceEur: number;
  /** The price in Rial at the current rate, rounded like a real quote; null when no rate is available. */
  priceIrr: number | null;
}
export interface PublicUniversityDto {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
}
export interface PublicRegistrationDto {
  open: boolean;
  reason: 'OTHER_REGION' | 'DISABLED' | 'NO_PLANS' | null;
  /** Card-to-card needs a usable exchange rate; the other method does not. */
  cardAvailable: boolean;
  peerUrl: string | null;
  plans: PublicPlanDto[];
  universities: PublicUniversityDto[];
  terms: string;
  privacy: string;
}

export interface PaymentInstructionsDto {
  cardNumber: string;
  holderName: string;
  iban: string;
}

export type OrderStatusValue = 'QUOTED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface OrderDto {
  id: string;
  status: OrderStatusValue;
  paymentMethod: PaymentMethodValue;
  plan: { id: string; title: string };
  priceEur: number;
  /** IRR to pay (CARD_TO_CARD) — show with `formatToman`. */
  amountIrr: number | null;
  eurIrrRate: number | null;
  quoteExpiresAt: string;
  /** The quote can no longer be paid at this price: ask for a new one. */
  expired: boolean;
  bankReference: string | null;
  payerCardLast4: string | null;
  paidAt: string | null;
  amountPaidIrr: number | null;
  hasReceipt: boolean;
  rejectReason: string | null;
  serverNow: string;
  /** Card details or manual instructions, only for the signed-in payer. */
  instructions: PaymentInstructionsDto | null;
  manualInstructions: string | null;
}

export interface RegisterResultDto {
  username: string;
  order: OrderDto;
}

export interface AdminPaymentRowDto {
  id: string;
  status: OrderStatusValue;
  paymentMethod: PaymentMethodValue;
  createdAt: string;
  user: { id: string; username: string; firstName: string; lastName: string };
  plan: { id: string; title: string };
  priceEur: number;
  amountIrr: number | null;
  amountPaidIrr: number | null;
  bankReference: string | null;
  paidAt: string | null;
  hasReceipt: boolean;
}

export interface AdminPaymentDetailDto extends AdminPaymentRowDto {
  payerCardLast4: string | null;
  eurIrrRate: number | null;
  rateSource: string | null;
  rateFetchedAt: string | null;
  quoteExpiresAt: string;
  receiptMediaId: string | null;
  rejectReason: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  university: string | null;
  nationalIdMasked: string | null;
  email: string | null;
  warnings: {
    type: 'SAME_REFERENCE' | 'SAME_AMOUNT_AND_TIME' | 'AMOUNT_DIFFERS';
    message: string;
    orderId: string | null;
    username: string | null;
  }[];
}

export interface RateStatusDto {
  current: {
    rateIrr: number;
    source: 'BONBAST' | 'NAVASAN' | 'MANUAL';
    kind: string;
    fetchedAt: string;
  } | null;
  automaticConfigured: boolean;
  stale: boolean;
  pinned: boolean;
  history: {
    id: string;
    rateIrr: number;
    source: 'BONBAST' | 'NAVASAN' | 'MANUAL';
    kind: string;
    fetchedAt: string;
  }[];
}
