import { z } from 'zod';
import './zod-config';
import { imatScore } from './scoring';

/**
 * The report-card rules of CR-03 §5.3, in ONE place (report card, ranking, exports and recalculation all use them).
 */

/** Admin-editable: how much a wrong answer takes off the percentage, and where the status labels start. */
export const resultsRulesSchema = z
  .object({
    /** r in (correct − wrong × r) / n. IMAT weighting is 0.4 / 1.5; the previous platform used 0.25. */
    negativeRatio: z.number().min(0).max(1),
    /** Lower bounds (percent) of Fair, Good and Excellent. */
    fairFrom: z.number().min(-100).max(100),
    goodFrom: z.number().min(-100).max(100),
    excellentFrom: z.number().min(-100).max(100),
  })
  .refine((v) => v.fairFrom <= v.goodFrom && v.goodFrom <= v.excellentFrom, {
    message: 'The limits must go up: Fair ≤ Good ≤ Excellent',
    path: ['goodFrom'],
  });
export type ResultsRules = z.infer<typeof resultsRulesSchema>;

export const DEFAULT_RESULTS_RULES: ResultsRules = {
  negativeRatio: 0.4 / 1.5,
  fairFrom: 25,
  goodFrom: 50,
  excellentFrom: 75,
};

export const STATUS_LEVELS = ['WEAK', 'FAIR', 'GOOD', 'EXCELLENT'] as const;
export type StatusLevel = (typeof STATUS_LEVELS)[number];

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** (correct − wrong × r) / n × 100. Can be negative. */
export function negativePercent(correct: number, wrong: number, n: number, r: number): number {
  return n > 0 ? ((correct - wrong * r) / n) * 100 : 0;
}

/** percentage / 100 × 20, two decimals; can be negative. */
export const outOfTwenty = (percent: number): number => round2((percent / 100) * 20);

export function statusLevel(percent: number, rules: ResultsRules): StatusLevel {
  if (percent >= rules.excellentFrom) return 'EXCELLENT';
  if (percent >= rules.goodFrom) return 'GOOD';
  if (percent >= rules.fairFrom) return 'FAIR';
  return 'WEAK';
}

export interface Spread {
  n: number;
  mean: number;
  /** Population standard deviation over all attempts of the exam. */
  stdev: number;
  min: number;
  max: number;
}

export function spread(values: number[]): Spread {
  const n = values.length;
  if (!n) return { n: 0, mean: 0, stdev: 0, min: 0, max: 0 };
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const mean = sum / n;
  let sq = 0;
  for (const v of values) sq += (v - mean) ** 2;
  return { n, mean, stdev: Math.sqrt(sq / n), min, max };
}

/** Tarāz: 5000 + 1000 × z, rounded; 5000 when everybody has the same result. */
export function standing(percent: number, s: Spread): number {
  // a tiny spread that is only floating-point noise counts as "no spread"
  return s.stdev < 1e-9 ? 5000 : Math.round(5000 + (1000 * (percent - s.mean)) / s.stdev);
}

/**
 * Competition rank (1, 2, 2, 4) of `value` among `all`: one more than the number of strictly better values.
 * Compared in millionths so that equal fractions computed in different orders still tie.
 */
export function rankAmong(value: number, all: number[]): number {
  const key = (x: number) => Math.round(x * 1e6);
  const mine = key(value);
  let better = 0;
  for (const v of all) if (key(v) > mine) better += 1;
  return better + 1;
}

export interface SubjectCounts {
  sectionId: string;
  correct: number;
  wrong: number;
  blank: number;
}

export interface SubjectDef {
  id: string;
  title: string;
  weight: number;
  questions: number;
}

export interface CohortAttempt {
  attemptId: string;
  sections: SubjectCounts[];
}

export interface AttemptFigures {
  attemptId: string;
  /** In the order of the exam's subjects. */
  subjects: { correct: number; wrong: number; blank: number; percent: number }[];
  correct: number;
  wrong: number;
  blank: number;
  /** Subjects weighted by weight × number of questions (equal to the plain formula when every weight is 1). */
  percent: number;
  imat: number;
}

export function figuresOf(
  attempt: CohortAttempt,
  subjects: SubjectDef[],
  rules: ResultsRules,
): AttemptFigures {
  const by = new Map(attempt.sections.map((s) => [s.sectionId, s]));
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  let weighted = 0;
  let weights = 0;
  const rows = subjects.map((d) => {
    const c = by.get(d.id);
    const row = {
      correct: c?.correct ?? 0,
      wrong: c?.wrong ?? 0,
      blank: c ? c.blank : d.questions,
      percent: negativePercent(c?.correct ?? 0, c?.wrong ?? 0, d.questions, rules.negativeRatio),
    };
    correct += row.correct;
    wrong += row.wrong;
    blank += row.blank;
    weighted += row.percent * d.weight * d.questions;
    weights += d.weight * d.questions;
    return row;
  });
  return {
    attemptId: attempt.attemptId,
    subjects: rows,
    correct,
    wrong,
    blank,
    percent: weights > 0 ? weighted / weights : 0,
    imat: imatScore(correct, wrong),
  };
}

export interface ReportRow {
  /** null on the Total row. */
  sectionId: string | null;
  title: string;
  weight: number | null;
  questions: number;
  correct: number;
  wrong: number;
  blank: number;
  percent: number;
  outOf20: number;
  /** By percentage; on the Total row by IMAT score. */
  rank: number;
  standing: number;
  status: StatusLevel;
  imatPoints: number;
  /** Every participant of the exam, this one included. */
  others: { lowest: number; highest: number; average: number };
}

/** The figures of a whole cohort, prepared once; a report card for any member is then cheap. */
export function buildCohort(
  attempts: CohortAttempt[],
  subjects: SubjectDef[],
  rules: ResultsRules,
) {
  const figures = attempts.map((a) => figuresOf(a, subjects, rules));
  const columns = subjects.map((_, i) => figures.map((f) => f.subjects[i]!.percent));
  const totals = figures.map((f) => f.percent);
  const imats = figures.map((f) => f.imat);
  const columnSpread = columns.map(spread);
  const totalSpread = spread(totals);
  const byId = new Map(figures.map((f) => [f.attemptId, f]));

  const table = (attemptId: string): ReportRow[] | null => {
    const me = byId.get(attemptId);
    if (!me) return null;
    const row = (
      base: Pick<ReportRow, 'sectionId' | 'title' | 'weight' | 'questions'>,
      c: { correct: number; wrong: number; blank: number; percent: number },
      s: Spread,
      rank: number,
    ): ReportRow => ({
      ...base,
      correct: c.correct,
      wrong: c.wrong,
      blank: c.blank,
      percent: round2(c.percent),
      outOf20: outOfTwenty(c.percent),
      rank,
      standing: standing(c.percent, s),
      status: statusLevel(c.percent, rules),
      imatPoints: imatScore(c.correct, c.wrong),
      others: { lowest: round2(s.min), highest: round2(s.max), average: round2(s.mean) },
    });
    const rows = subjects.map((d, i) =>
      row(
        { sectionId: d.id, title: d.title, weight: d.weight, questions: d.questions },
        me.subjects[i]!,
        columnSpread[i]!,
        rankAmong(me.subjects[i]!.percent, columns[i]!),
      ),
    );
    rows.push(
      row(
        {
          sectionId: null,
          title: 'Total',
          weight: null,
          questions: subjects.reduce((a, d) => a + d.questions, 0),
        },
        me,
        totalSpread,
        rankAmong(me.imat, imats),
      ),
    );
    return rows;
  };
  return { figures, byId, table, participants: figures.length };
}
export type Cohort = ReturnType<typeof buildCohort>;
