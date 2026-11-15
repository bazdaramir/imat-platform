import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatDurationHuman,
  formatNumber,
  formatPercent,
  formatScore,
  formatTime,
} from './format';
import { computeRawScore } from './scoring';
import { containsNonLatinDigits } from './digits';

const d = new Date('2026-11-14T04:30:00Z'); // 08:00 in Tehran (UTC+3:30)

describe('format', () => {
  it('formats numbers with Latin digits', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89');
    expect(containsNonLatinDigits(formatNumber(1405))).toBe(false);
  });
  it('formats scores with 2 decimals', () => {
    expect(formatScore(42.7)).toBe('42.70');
    expect(formatScore(-0.4)).toBe('-0.40');
  });
  it('formats percent', () => {
    expect(formatPercent(0.455)).toBe('45.5%');
    expect(formatPercent(1)).toBe('100%');
  });
  it('formats dates in international format with TZ', () => {
    expect(formatDate(d, 'Asia/Tehran')).toBe('14 Nov 2026');
    expect(formatTime(d, 'Asia/Tehran')).toBe('08:00');
    expect(formatDateTime(d, 'Asia/Tehran')).toBe('14 Nov 2026, 08:00 GMT+3:30');
    expect(formatDateTime(d, 'UTC')).toBe('14 Nov 2026, 04:30 UTC');
    expect(formatDateTime(d, 'Asia/Tehran', { showTimeZone: false })).toBe('14 Nov 2026, 08:00');
  });
  it('accepts ISO strings', () => {
    expect(formatDate('2026-11-14T04:30:00Z', 'Asia/Tehran')).toBe('14 Nov 2026');
  });
  it('formats durations', () => {
    expect(formatDuration(100 * 60 * 1000)).toBe('1:40:00');
    expect(formatDuration(59 * 1000)).toBe('00:59');
    expect(formatDuration(-5)).toBe('00:00');
    expect(formatDurationHuman(100 * 60 * 1000)).toBe('1 h 40 min');
    expect(formatDurationHuman(45 * 60 * 1000)).toBe('45 min');
  });
});

describe('scoring placeholder', () => {
  it('is decimal safe', () => {
    expect(computeRawScore({ correct: 60, wrong: 0, blank: 0 })).toBe(90);
    expect(computeRawScore({ correct: 10, wrong: 3, blank: 47 })).toBe(13.8);
    expect(computeRawScore({ correct: 0, wrong: 1, blank: 0 })).toBe(-0.4);
  });
});
