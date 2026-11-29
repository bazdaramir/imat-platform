import { describe, expect, it } from 'vitest';
import {
  buildCohort,
  DEFAULT_RESULTS_RULES,
  negativePercent,
  outOfTwenty,
  rankAmong,
  spread,
  standing,
  statusLevel,
} from './report';
import { imatScore } from './scoring';

describe('report-card rules (CR-03 §5.3)', () => {
  it('IMAT score is +1.5 / −0.4 / 0', () => {
    expect(imatScore(60, 0)).toBe(90);
    expect(imatScore(40, 10)).toBe(56);
    expect(imatScore(0, 3)).toBe(-1.2);
  });

  it("matches the client's reference: physics, 7 questions, 0 right, 3 wrong, r = 0.25", () => {
    const p = negativePercent(0, 3, 7, 0.25);
    expect(Math.round(p * 100) / 100).toBe(-10.71);
    expect(outOfTwenty(p)).toBe(-2.14);
  });

  it('uses the IMAT ratio by default', () => {
    expect(DEFAULT_RESULTS_RULES.negativeRatio).toBeCloseTo(0.2667, 4);
    expect(negativePercent(0, 3, 7, DEFAULT_RESULTS_RULES.negativeRatio)).toBeCloseTo(-11.43, 2);
  });

  it('tarāz is 5000 + 1000z, and 5000 when everybody is equal', () => {
    const s = spread([20, 40, 60]); // mean 40, population sd 16.33
    expect(standing(40, s)).toBe(5000);
    expect(standing(60, s)).toBe(6225);
    expect(standing(20, s)).toBe(3775);
    expect(standing(33.333, spread([33.333, 33.333, 33.333]))).toBe(5000);
  });

  it('ties share a rank and the next one is skipped (1, 2, 2, 4)', () => {
    const all = [90, 70, 70, 10];
    expect(all.map((v) => rankAmong(v, all))).toEqual([1, 2, 2, 4]);
  });

  it('labels follow the limits', () => {
    expect(
      [-5, 24.99, 25, 49.99, 50, 74.99, 75, 100].map((p) => statusLevel(p, DEFAULT_RESULTS_RULES)),
    ).toEqual(['WEAK', 'WEAK', 'FAIR', 'FAIR', 'GOOD', 'GOOD', 'EXCELLENT', 'EXCELLENT']);
  });

  it('builds a hand-checked table for three attempts', () => {
    const subjects = [
      { id: 'phy', title: 'Physics', weight: 1, questions: 4 },
      { id: 'bio', title: 'Biology', weight: 1, questions: 2 },
    ];
    const at = (attemptId: string, p: [number, number], b: [number, number]) => ({
      attemptId,
      sections: [
        { sectionId: 'phy', correct: p[0], wrong: p[1], blank: 4 - p[0] - p[1] },
        { sectionId: 'bio', correct: b[0], wrong: b[1], blank: 2 - b[0] - b[1] },
      ],
    });
    const rules = { ...DEFAULT_RESULTS_RULES, negativeRatio: 0.25 };
    const cohort = buildCohort(
      [at('a', [4, 0], [2, 0]), at('b', [2, 2], [1, 0]), at('c', [0, 4], [1, 0])],
      subjects,
      rules,
    );
    const b = cohort.table('b')!;
    // physics: (2 − 2·0.25)/4 = 37.5 %; the column is 100, 37.5, −25 → mean 37.5
    expect(b[0]).toMatchObject({
      percent: 37.5,
      outOf20: 7.5,
      rank: 2,
      standing: 5000,
      status: 'FAIR',
    });
    expect(b[0]!.others).toEqual({ lowest: -25, highest: 100, average: 37.5 });
    // total: (3 right − 2·0.25) / 6 = 41.67 %; IMAT 3·1.5 − 2·0.4 = 3.7, second of three
    expect(b[2]).toMatchObject({
      sectionId: null,
      questions: 6,
      percent: 41.67,
      rank: 2,
      imatPoints: 3.7,
    });
    expect(cohort.table('a')![2]).toMatchObject({ percent: 100, rank: 1, imatPoints: 9 });
    expect(cohort.table('nobody')).toBeNull();
  });

  it('weights the total by weight × questions', () => {
    const cohort = buildCohort(
      [
        {
          attemptId: 'a',
          sections: [
            { sectionId: 'x', correct: 2, wrong: 0, blank: 0 },
            { sectionId: 'y', correct: 0, wrong: 0, blank: 2 },
          ],
        },
      ],
      [
        { id: 'x', title: 'X', weight: 3, questions: 2 },
        { id: 'y', title: 'Y', weight: 1, questions: 2 },
      ],
      DEFAULT_RESULTS_RULES,
    );
    expect(cohort.table('a')![2]!.percent).toBe(75);
  });
});
