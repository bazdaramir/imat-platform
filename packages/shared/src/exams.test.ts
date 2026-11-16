import { describe, expect, it } from 'vitest';
import {
  attemptDeadline,
  effectiveExamStatus,
  evaluateAccess,
  type AccessExam,
  type AccessUser,
} from './exams';
import { formatWindow, tzOffsetMinutes, utcToZonedWallTime, zonedWallTimeToUtc } from './tz';

const TAG_DEBT = 'tag-debtor';
const TAG_1405 = 'tag-1405';
const user = (o: Partial<AccessUser> = {}): AccessUser => ({
  id: 'u1',
  role: 'CANDIDATE',
  status: 'ACTIVE',
  homeRegion: 'IR',
  tagIds: [TAG_1405],
  ...o,
});
const exam = (o: Partial<AccessExam> = {}): AccessExam => ({
  kind: 'MAIN',
  accessMode: 'OPT_OUT',
  rules: [],
  status: 'OPEN',
  ...o,
});
const ctx = { region: 'IR' as const, tookParentExam: false };

describe('access matrix (A2, §3.6)', () => {
  it.each([
    // [description, exam, user, ctx, visible, canStart, reason]
    ['opt-out, nobody excluded', exam(), user(), ctx, true, true, 'OK'],
    [
      'opt-out, my tag excluded',
      exam({ rules: [{ tagId: TAG_DEBT, userId: null }] }),
      user({ tagIds: [TAG_1405, TAG_DEBT] }),
      ctx,
      false,
      false,
      'EXCLUDED',
    ],
    [
      'opt-out, other tag excluded',
      exam({ rules: [{ tagId: TAG_DEBT, userId: null }] }),
      user(),
      ctx,
      true,
      true,
      'OK',
    ],
    [
      'opt-out, me excluded by user',
      exam({ rules: [{ tagId: null, userId: 'u1' }] }),
      user(),
      ctx,
      false,
      false,
      'EXCLUDED',
    ],
    [
      'opt-in, nobody listed',
      exam({ accessMode: 'OPT_IN' }),
      user(),
      ctx,
      false,
      false,
      'NOT_LISTED',
    ],
    [
      'opt-in, my tag listed',
      exam({ accessMode: 'OPT_IN', rules: [{ tagId: TAG_1405, userId: null }] }),
      user(),
      ctx,
      true,
      true,
      'OK',
    ],
    [
      'opt-in, me listed by user',
      exam({ accessMode: 'OPT_IN', rules: [{ tagId: null, userId: 'u1' }] }),
      user({ tagIds: [] }),
      ctx,
      true,
      true,
      'OK',
    ],
    [
      'opt-in, someone else listed',
      exam({ accessMode: 'OPT_IN', rules: [{ tagId: null, userId: 'u2' }] }),
      user(),
      ctx,
      false,
      false,
      'NOT_LISTED',
    ],
    ['make-up, did not take main', exam({ kind: 'MAKEUP' }), user(), ctx, true, true, 'OK'],
    [
      'make-up, took main exam',
      exam({ kind: 'MAKEUP' }),
      user(),
      { ...ctx, tookParentExam: true },
      false,
      false,
      'TOOK_MAIN_EXAM',
    ],
    [
      'other home region: visible, cannot start',
      exam(),
      user({ homeRegion: 'INTL' }),
      ctx,
      true,
      false,
      'OTHER_REGION',
    ],
    ['not open yet', exam({ status: 'SCHEDULED' }), user(), ctx, true, false, 'NOT_OPEN_YET'],
    ['closed', exam({ status: 'CLOSED' }), user(), ctx, true, false, 'CLOSED'],
    ['draft is invisible', exam({ status: 'DRAFT' }), user(), ctx, false, false, 'NOT_PUBLISHED'],
    [
      'archived is invisible',
      exam({ status: 'ARCHIVED' }),
      user(),
      ctx,
      false,
      false,
      'NOT_PUBLISHED',
    ],
    ['disabled user', exam(), user({ status: 'DISABLED' }), ctx, false, false, 'DISABLED'],
    [
      'staff never take exams',
      exam(),
      user({ role: 'QUESTION_DESIGNER' }),
      ctx,
      false,
      false,
      'NOT_CANDIDATE',
    ],
  ] as const)('%s', (_d, e, u, c, visible, canStart, reason) => {
    expect(evaluateAccess(e, u, c)).toEqual({ visible, canStart, reason });
  });
});

describe('lifecycle', () => {
  const w = { windowStart: '2026-11-20T04:30:00Z', windowEnd: '2026-11-20T18:30:00Z' };
  it('derives SCHEDULED / OPEN / CLOSED from the clock', () => {
    expect(
      effectiveExamStatus({ status: 'SCHEDULED', ...w }, new Date('2026-11-20T04:00:00Z')),
    ).toBe('SCHEDULED');
    expect(
      effectiveExamStatus({ status: 'SCHEDULED', ...w }, new Date('2026-11-20T04:30:00Z')),
    ).toBe('OPEN');
    expect(effectiveExamStatus({ status: 'OPEN', ...w }, new Date('2026-11-20T18:30:00Z'))).toBe(
      'CLOSED',
    );
    expect(effectiveExamStatus({ status: 'DRAFT', ...w }, new Date('2026-11-20T10:00:00Z'))).toBe(
      'DRAFT',
    );
  });
  it('deadline = min(start + duration, window end) (A6)', () => {
    const end = new Date('2026-11-20T18:30:00Z');
    expect(attemptDeadline(new Date('2026-11-20T10:00:00Z'), 100, end).toISOString()).toBe(
      '2026-11-20T11:40:00.000Z',
    );
    expect(attemptDeadline(new Date('2026-11-20T18:00:00Z'), 100, end).toISOString()).toBe(
      '2026-11-20T18:30:00.000Z',
    );
  });
});

describe('time zones', () => {
  it('Tehran wall time ↔ UTC', () => {
    expect(tzOffsetMinutes(new Date('2026-11-20T00:00:00Z'), 'Asia/Tehran')).toBe(210);
    expect(zonedWallTimeToUtc('2026-11-20T08:00', 'Asia/Tehran').toISOString()).toBe(
      '2026-11-20T04:30:00.000Z',
    );
    expect(utcToZonedWallTime('2026-11-20T04:30:00Z', 'Asia/Tehran')).toBe('2026-11-20T08:00');
  });
  it('handles DST (Europe/Rome summer vs winter)', () => {
    expect(zonedWallTimeToUtc('2026-07-01T08:00', 'Europe/Rome').toISOString()).toBe(
      '2026-07-01T06:00:00.000Z',
    );
    expect(zonedWallTimeToUtc('2026-12-01T08:00', 'Europe/Rome').toISOString()).toBe(
      '2026-12-01T07:00:00.000Z',
    );
  });
  it('formats exam windows with Latin digits and an explicit time zone', () => {
    expect(formatWindow('2026-11-20T04:30:00Z', '2026-11-20T18:30:00Z', 'Asia/Tehran')).toBe(
      '20 Nov 2026, 08:00 – 22:00 GMT+3:30',
    );
    expect(formatWindow('2026-11-20T04:30:00Z', '2026-11-21T18:30:00Z', 'Asia/Tehran')).toBe(
      '20 Nov 2026, 08:00 – 21 Nov 2026, 22:00 GMT+3:30',
    );
  });
});
