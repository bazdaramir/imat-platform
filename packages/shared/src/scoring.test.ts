import { describe, expect, it } from 'vitest';
import {
  computeRawScore,
  rankScores,
  releaseState,
  scoreAttempt,
  type ReleaseExam,
  type ScorableQuestion,
} from './scoring';

const Q = (id: string, sectionId: string, correct: string): ScorableQuestion => ({
  id,
  sectionId,
  correctOptionId: correct,
});
const questions = [Q('q1', 's1', 'a'), Q('q2', 's1', 'a'), Q('q3', 's2', 'b'), Q('q4', 's2', 'b')];
const sections = [{ id: 's1' }, { id: 's2' }];

describe('scoring', () => {
  it('IMAT: +1.5 / −0.4 / 0 without floating-point drift', () => {
    expect(computeRawScore({ correct: 7, wrong: 3, blank: 0 })).toBe(9.3);
    expect(computeRawScore({ correct: 0, wrong: 3, blank: 5 })).toBe(-1.2);
    const a = new Map<string, string | null>([
      ['q1', 'a'],
      ['q2', 'x'],
      ['q3', null],
    ]);
    const r = scoreAttempt(questions, sections, a);
    expect(r).toMatchObject({ correct: 1, wrong: 1, blank: 2, total: 4, score: 1.1, maxScore: 6 });
    expect(r.sections[0]).toMatchObject({
      correct: 1,
      wrong: 1,
      blank: 0,
      score: 1.1,
      percent: 50,
    });
    expect(r.sections[1]).toMatchObject({ correct: 0, wrong: 0, blank: 2, score: 0, percent: 0 });
  });

  it('missing answers are blank; negative totals are allowed', () => {
    const r = scoreAttempt(
      questions,
      sections,
      new Map([
        ['q1', 'z'],
        ['q2', 'z'],
        ['q3', 'z'],
        ['q4', 'z'],
      ]),
    );
    expect(r.score).toBe(-1.6);
    expect(scoreAttempt(questions, sections, new Map())).toMatchObject({ blank: 4, score: 0 });
  });

  it('custom coefficients: no negative marking, or heavier penalty', () => {
    const a = new Map<string, string | null>([
      ['q1', 'a'],
      ['q2', 'x'],
      ['q3', 'b'],
      ['q4', 'y'],
    ]);
    expect(scoreAttempt(questions, sections, a, { correct: 1, wrong: 0, blank: 0 }).score).toBe(2);
    expect(scoreAttempt(questions, sections, a, { correct: 4, wrong: -1, blank: 0 }).score).toBe(6);
    expect(scoreAttempt(questions, sections, a, { correct: 1, wrong: 0, blank: 0.25 }).score).toBe(
      2,
    );
  });

  it('section weights and negative marking together (CR4)', () => {
    const a = new Map<string, string | null>([
      ['q1', 'a'],
      ['q2', 'x'],
      ['q3', 'b'],
      ['q4', 'b'],
    ]);
    // s1: 1.5 − 0.4 = 1.1 (×1) ; s2: 3.0 (×2) = 6.0
    const r = scoreAttempt(
      questions,
      [
        { id: 's1', weight: 1 },
        { id: 's2', weight: 2 },
      ],
      a,
    );
    expect(r.sections.map((s) => s.score)).toEqual([1.1, 6]);
    expect(r.sections.map((s) => s.rawScore)).toEqual([1.1, 3]);
    expect(r.score).toBe(7.1);
    expect(r.maxScore).toBe(9); // 3×1 + 3×2
    expect(scoreAttempt(questions, [{ id: 's1', weight: 0.5 }, { id: 's2' }], a).score).toBe(3.55);
  });

  it('empty section does not divide by zero', () => {
    const r = scoreAttempt(questions, [...sections, { id: 'empty' }], new Map());
    expect(r.sections[2]).toMatchObject({ total: 0, percent: 0, score: 0 });
  });
});

describe('ranking: standard competition ranking (1-2-2-4)', () => {
  it('ties share a rank and the next rank skips', () => {
    const r = rankScores([
      { id: 'a', score: 10 },
      { id: 'b', score: 8.5 },
      { id: 'c', score: 8.5 },
      { id: 'd', score: 3 },
    ]);
    expect(Object.fromEntries(r.map((x) => [x.id, x.rank]))).toEqual({ a: 1, b: 2, c: 2, d: 4 });
    expect(r.find((x) => x.id === 'a')!.percentile).toBe(75);
    expect(r.find((x) => x.id === 'd')!.percentile).toBe(0);
    expect(r.find((x) => x.id === 'b')!.percentile).toBe(25);
  });

  it('is independent of input order, treats 71.1 and 71.10 as equal, and handles 0/1 participants', () => {
    const r = rankScores([
      { id: 'x', score: 71.1 },
      { id: 'y', score: 71.1 },
      { id: 'z', score: 100 },
    ]);
    expect(r.map((x) => [x.id, x.rank])).toEqual([
      ['z', 1],
      ['x', 2],
      ['y', 2],
    ]);
    expect(rankScores([])).toEqual([]);
    expect(rankScores([{ id: 'solo', score: -2 }])).toEqual([
      { id: 'solo', rank: 1, percentile: 0 },
    ]);
    expect(
      rankScores([
        { id: 'a', score: 5 },
        { id: 'b', score: 5 },
      ]).map((x) => x.rank),
    ).toEqual([1, 1]);
  });
});

describe('release gating (A7, CR4)', () => {
  const base: ReleaseExam = {
    resultsRelease: 'AT_SCHEDULED_TIME',
    answerKeyRelease: 'WITH_RESULTS',
    rankingEnabled: true,
    resultsReleaseAt: new Date('2026-06-01T20:00:00Z'),
    resultsPublishedAt: null,
    windowEnd: new Date('2026-06-01T18:30:00Z'),
  };
  const done = { submittedAt: new Date('2026-06-01T10:00:00Z') };
  const at = (iso: string) => new Date(iso);

  it('nothing is visible before submission, whatever the mode', () => {
    for (const m of ['INSTANT_AFTER_SUBMIT', 'AT_SCHEDULED_TIME', 'MANUAL_BY_ADMIN'] as const)
      expect(
        releaseState(
          { ...base, resultsRelease: m, resultsPublishedAt: new Date(0) },
          { submittedAt: null },
          at('2030-01-01T00:00:00Z'),
        ),
      ).toEqual({ results: false, answerKey: false, rank: false });
  });

  it('scheduled: hidden until the release time, then results, key and rank', () => {
    expect(releaseState(base, done, at('2026-06-01T19:59:59Z'))).toEqual({
      results: false,
      answerKey: false,
      rank: false,
    });
    expect(releaseState(base, done, at('2026-06-01T20:00:00Z'))).toEqual({
      results: true,
      answerKey: true,
      rank: true,
    });
  });

  it('instant: results right after submit, never a rank', () => {
    const e = { ...base, resultsRelease: 'INSTANT_AFTER_SUBMIT' as const, rankingEnabled: true };
    expect(releaseState(e, done, at('2026-06-01T10:00:01Z'))).toEqual({
      results: true,
      answerKey: true,
      rank: false,
    });
  });

  it('manual: only after an admin publishes', () => {
    const e = { ...base, resultsRelease: 'MANUAL_BY_ADMIN' as const };
    expect(releaseState(e, done, at('2030-01-01T00:00:00Z')).results).toBe(false);
    expect(
      releaseState(
        { ...e, resultsPublishedAt: at('2026-06-02T00:00:00Z') },
        done,
        at('2026-06-02T00:00:01Z'),
      ).results,
    ).toBe(true);
  });

  it('answer key rules: after the window, or never', () => {
    const e = {
      ...base,
      resultsRelease: 'INSTANT_AFTER_SUBMIT' as const,
      answerKeyRelease: 'AFTER_WINDOW_END' as const,
    };
    expect(releaseState(e, done, at('2026-06-01T12:00:00Z'))).toMatchObject({
      results: true,
      answerKey: false,
    });
    expect(releaseState(e, done, at('2026-06-01T18:30:00Z'))).toMatchObject({
      results: true,
      answerKey: true,
    });
    expect(
      releaseState({ ...e, answerKeyRelease: 'NEVER' }, done, at('2030-01-01T00:00:00Z')),
    ).toMatchObject({ results: true, answerKey: false });
  });

  it('ranking switched off means no rank even for a scheduled exam', () => {
    expect(
      releaseState({ ...base, rankingEnabled: false }, done, at('2026-06-02T00:00:00Z')),
    ).toMatchObject({ results: true, rank: false });
  });
});
