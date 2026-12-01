import { describe, expect, it } from 'vitest';
import {
  chooseRate,
  isValidIranianNationalId,
  isValidNationalId,
  maskNationalId,
  quoteAmountIrr,
  registerSchema,
  type RateSnapshot,
} from './registration';
import { formatToman } from './format';

describe('national ID', () => {
  it('accepts real check digits and rejects wrong ones, repeats and bad lengths', () => {
    expect(isValidIranianNationalId('0013542419')).toBe(true);
    expect(isValidIranianNationalId('0499370899')).toBe(true);
    expect(isValidIranianNationalId('0013542418')).toBe(false);
    expect(isValidIranianNationalId('1111111111')).toBe(false);
    expect(isValidIranianNationalId('123')).toBe(false);
    expect(isValidIranianNationalId('abcdefghij')).toBe(false);
  });
  it('normalizes Persian digits; foreign IDs are 5–20 letters/digits', () => {
    expect(isValidIranianNationalId('۰۰۱۳۵۴۲۴۱۹')).toBe(true);
    expect(isValidNationalId('FOREIGN', 'ab12345')).toBe(true);
    expect(isValidNationalId('FOREIGN', 'ab 1')).toBe(false);
  });
  it('masks all but the last four', () => {
    expect(maskNationalId('0013542419')).toBe('******2419');
    expect(maskNationalId('AB12')).toBe('AB12');
  });
});

describe('quote (EUR → IRR, rounded up to 1,000 Toman)', () => {
  it('rounds up, never down', () => {
    expect(quoteAmountIrr(30, 700_000)).toBe(21_000_000); // exact
    expect(quoteAmountIrr(30, 700_001)).toBe(21_010_000);
    expect(quoteAmountIrr(29.99, 681_234)).toBe(20_440_000); // 20,430,207.66 → next 10,000
    expect(quoteAmountIrr(30, 700_000, 100_000)).toBe(21_000_000);
    expect(quoteAmountIrr(0.01, 1_000_000)).toBe(10_000);
  });
  it('shows Toman with Latin digits and thousands separators', () => {
    expect(formatToman(24_500_000)).toBe('2,450,000 Toman');
    expect(formatToman(21_010_000)).toBe('2,101,000 Toman');
  });
});

describe('rate selection (live first, last known rate as the fallback)', () => {
  const now = new Date('2026-11-16T12:00:00Z');
  const snap = (source: 'BONBAST' | 'MANUAL', hoursAgo: number, rate = 1): RateSnapshot => ({
    rate,
    source,
    kind: 'SELL',
    fetchedAt: new Date(now.getTime() - hoursAgo * 3600_000),
  });
  const opts = { pinManual: false, maxAgeMs: 6 * 3600_000, now };
  it('uses the latest automatic rate however old it is; manual only when nothing automatic exists', () => {
    expect(chooseRate(snap('BONBAST', 1, 5), snap('MANUAL', 30, 9), opts)?.rate).toBe(5);
    expect(chooseRate(snap('BONBAST', 7, 5), snap('MANUAL', 30, 9), opts)?.rate).toBe(5); // feed down: last known
    expect(chooseRate(snap('BONBAST', 700, 5), null, opts)?.rate).toBe(5);
    expect(chooseRate(null, snap('MANUAL', 30, 9), opts)?.rate).toBe(9);
    expect(chooseRate(null, null, opts)).toBeNull();
  });
  it('a pinned manual rate wins over a fresh automatic one', () => {
    expect(
      chooseRate(snap('BONBAST', 1, 5), snap('MANUAL', 30, 9), { ...opts, pinManual: true })?.rate,
    ).toBe(9);
    expect(chooseRate(snap('BONBAST', 1, 5), null, { ...opts, pinManual: true })?.rate).toBe(5);
  });
});

describe('register schema', () => {
  const ok = {
    firstName: 'Sara',
    lastName: 'Test',
    phone: '09121234567',
    nationalIdType: 'IR_NATIONAL',
    nationalId: '0013542419',
    universityId: '0190a000-0000-7000-8000-00000000000a',
    username: 'Sara.Test',
    password: 'Passw0rd!x',
    confirmPassword: 'Passw0rd!x',
    planId: '0190a000-0000-7000-8000-00000000000b',
    acceptTerms: true,
    captcha: 'x'.repeat(20),
  };
  it('normalizes phone and username and accepts a complete form', () => {
    const r = registerSchema.safeParse(ok);
    expect(r.success).toBe(true);
    if (r.success)
      expect(r.data).toMatchObject({
        phone: '+989121234567',
        username: 'sara.test',
        paymentMethod: 'CARD_TO_CARD',
      });
  });
  it('reports each field', () => {
    const bad = registerSchema.safeParse({ ...ok, phone: '12', acceptTerms: false });
    expect(bad.success).toBe(false);
    if (!bad.success)
      expect(bad.error.issues.map((i) => i.path.join('.'))).toEqual(
        expect.arrayContaining(['phone', 'acceptTerms']),
      );
    const cross = registerSchema.safeParse({
      ...ok,
      nationalId: '1234567890',
      confirmPassword: 'nope',
      universityId: null,
    });
    expect(cross.success).toBe(false);
    if (!cross.success)
      expect(cross.error.issues.map((i) => i.path.join('.'))).toEqual(
        expect.arrayContaining(['nationalId', 'confirmPassword', 'universityId']),
      );
  });
  it('"Other university" text is enough', () => {
    expect(
      registerSchema.safeParse({ ...ok, universityId: null, universityOther: 'Somewhere' }).success,
    ).toBe(true);
  });
});
