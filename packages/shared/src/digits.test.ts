import { describe, expect, it } from 'vitest';
import { containsNonLatinDigits, normalizeDigits } from './digits';
import { normalizeUsername } from './username';
import { normalizePhone } from './phone';

describe('normalizeDigits', () => {
  it('converts Persian digits', () => {
    expect(normalizeDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
  });
  it('converts Arabic-Indic digits', () => {
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
  });
  it('keeps everything else untouched', () => {
    expect(normalizeDigits('Mani-۱۴۰۵ ok')).toBe('Mani-1405 ok');
    expect(normalizeDigits('مانی')).toBe('مانی');
  });
  it('detects non-latin digits', () => {
    expect(containsNonLatinDigits('abc ۱')).toBe(true);
    expect(containsNonLatinDigits('abc 1')).toBe(false);
  });
});

describe('normalizeUsername', () => {
  it('trims, lowercases and normalizes digits', () => {
    expect(normalizeUsername('  Mani۱۲  ')).toBe('mani12');
  });
});

describe('normalizePhone', () => {
  it('parses Iranian mobile with Persian digits', () => {
    expect(normalizePhone('۰۹۱۲ ۳۴۵ ۶۷۸۹')).toBe('+989123456789');
  });
  it('parses international numbers', () => {
    expect(normalizePhone('+39 312 345 6789')).toBe('+393123456789');
    expect(normalizePhone('0039 312 345 6789')).toBe('+393123456789');
  });
  it('rejects invalid numbers', () => {
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });
});
