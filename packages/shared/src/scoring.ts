/**
 * Scoring and ranking (Stage 5). Pure functions: the same inputs give the same result on both
 * regions. All arithmetic is done in integer hundredths, so 1.5 − 0.4 never drifts.
 */
export interface ScoringCoefficients {
  correct: number;
  wrong: number;
  blank: number;
}

export const IMAT_COEFFICIENTS: ScoringCoefficients = { correct: 1.5, wrong: -0.4, blank: 0 };

const toCents = (n: number) => Math.round(n * 100);
/** Round half away from zero (symmetric for negative scores). */
const roundDiv = (num: number, den: number) => Math.sign(num) * Math.round(Math.abs(num) / den);

export function computeRawScore(
  counts: { correct: number; wrong: number; blank: number },
  coeffs: ScoringCoefficients = IMAT_COEFFICIENTS,
): number {
  const cents =
    counts.correct * toCents(coeffs.correct) +
    counts.wrong * toCents(coeffs.wrong) +
    counts.blank * toCents(coeffs.blank);
  return cents / 100;
}

export interface ScorableQuestion {
  /** exam_questions.id */
  id: string;
  sectionId: string;
  correctOptionId: string;
}

export interface ScorableSection {
  id: string;
  /** Section weight (CR4); default 1. Applied to the section score before summing. */
  weight?: number;
}

export interface SectionScore {
  sectionId: string;
  correct: number;
  wrong: number;
  blank: number;
  total: number;
  /** correct × coefficient … before weighting */
  rawScore: number;
  /** rawScore × weight, what counts towards the total */
  score: number;
  /** correct / total × 100 (two decimals) */
  percent: number;
}

export interface AttemptScore {
  correct: number;
  wrong: number;
  blank: number;
  total: number;
  /** Weighted total. */
  score: number;
  /** Best possible weighted total (all correct). */
  maxScore: number;
  /** correct / total × 100 (two decimals) */
  percent: number;
  sections: SectionScore[];
}

const pct = (correct: number, total: number) =>
  total === 0 ? 0 : Math.round((correct / total) * 10_000) / 100;

/**
 * Scores one attempt. `answers` maps exam-question id → chosen option id (null / missing = blank).
 * An option id that is not the correct one counts as wrong.
 */
export function scoreAttempt(
  questions: ScorableQuestion[],
  sections: ScorableSection[],
  answers: ReadonlyMap<string, string | null>,
  coeffs: ScoringCoefficients = IMAT_COEFFICIENTS,
): AttemptScore {
  const result: SectionScore[] = [];
  let totalCents = 0;
  let maxCents = 0;
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  for (const s of sections) {
    const qs = questions.filter((q) => q.sectionId === s.id);
    let c = 0;
    let w = 0;
    let b = 0;
    for (const q of qs) {
      const given = answers.get(q.id) ?? null;
      if (given === null) b += 1;
      else if (given === q.correctOptionId) c += 1;
      else w += 1;
    }
    const rawCents =
      c * toCents(coeffs.correct) + w * toCents(coeffs.wrong) + b * toCents(coeffs.blank);
    const weight = toCents(s.weight ?? 1); // hundredths
    const weighted = roundDiv(rawCents * weight, 100);
    totalCents += weighted;
    maxCents += roundDiv(qs.length * toCents(coeffs.correct) * weight, 100);
    correct += c;
    wrong += w;
    blank += b;
    result.push({
      sectionId: s.id,
      correct: c,
      wrong: w,
      blank: b,
      total: qs.length,
      rawScore: rawCents / 100,
      score: weighted / 100,
      percent: pct(c, qs.length),
    });
  }
  const total = correct + wrong + blank;
  return {
    correct,
    wrong,
    blank,
    total,
    score: totalCents / 100,
    maxScore: maxCents / 100,
    percent: pct(correct, total),
    sections: result,
  };
}

export interface RankEntry {
  id: string;
  score: number;
}
export interface RankResult {
  id: string;
  rank: number;
  /** Share of participants with a strictly lower score, 0–100 (three decimals). */
  percentile: number;
}

/**
 * Standard competition ranking ("1-2-2-4"): equal scores share a rank and the next rank skips.
 * (Dense ranking "1-2-2-3" is deliberately not used; see docs/STAGE-5.md.) Scores are compared
 * in hundredths so 71.1 and 71.10 tie.
 */
export function rankScores(entries: RankEntry[]): RankResult[] {
  const n = entries.length;
  const sorted = [...entries]
    .map((e) => ({ id: e.id, c: toCents(e.score) }))
    .sort((a, b) => b.c - a.c || (a.id < b.id ? -1 : 1));
  const out: RankResult[] = [];
  let rank = 0;
  let prev: number | null = null;
  sorted.forEach((e, i) => {
    if (prev === null || e.c !== prev) rank = i + 1;
    prev = e.c;
    const lower = n - sorted.filter((x) => x.c >= e.c).length;
    out.push({
      id: e.id,
      rank,
      percentile: n === 0 ? 0 : Math.round((lower / n) * 100_000) / 1000,
    });
  });
  return out;
}

// ───────────── release gating (A7, CR4) ─────────────

export type ResultsReleaseMode = 'INSTANT_AFTER_SUBMIT' | 'AT_SCHEDULED_TIME' | 'MANUAL_BY_ADMIN';
export type AnswerKeyReleaseMode = 'WITH_RESULTS' | 'AFTER_WINDOW_END' | 'NEVER';

export interface ReleaseExam {
  resultsRelease: ResultsReleaseMode;
  answerKeyRelease: AnswerKeyReleaseMode;
  rankingEnabled: boolean;
  resultsReleaseAt: Date | null;
  resultsPublishedAt: Date | null;
  windowEnd: Date;
}

export interface ReleaseState {
  /** Score, counts and per-section results may be shown. */
  results: boolean;
  /** Correct answers and explanations may be shown (review). */
  answerKey: boolean;
  /** A rank may be shown (needs `results` and ranking on). */
  rank: boolean;
}

/**
 * The single rule for what a candidate may see. Nothing is visible before the attempt is
 * submitted. `now` is injected so the rule is testable and identical on both regions.
 */
export function releaseState(
  exam: ReleaseExam,
  attempt: { submittedAt: Date | null },
  now: Date,
): ReleaseState {
  const none: ReleaseState = { results: false, answerKey: false, rank: false };
  if (!attempt.submittedAt) return none;
  let results = false;
  switch (exam.resultsRelease) {
    case 'INSTANT_AFTER_SUBMIT':
      results = true;
      break;
    case 'AT_SCHEDULED_TIME':
      results = exam.resultsReleaseAt !== null && now >= exam.resultsReleaseAt;
      break;
    case 'MANUAL_BY_ADMIN':
      results = exam.resultsPublishedAt !== null && now >= exam.resultsPublishedAt;
      break;
  }
  if (!results) return none;
  const answerKey =
    exam.answerKeyRelease === 'WITH_RESULTS'
      ? true
      : exam.answerKeyRelease === 'AFTER_WINDOW_END'
        ? now >= exam.windowEnd
        : false;
  // An instant exam has no common finish line, so a rank would keep changing: never ranked.
  const rank = exam.rankingEnabled && exam.resultsRelease !== 'INSTANT_AFTER_SUBMIT';
  return { results, answerKey, rank };
}

/**
 * The official IMAT score from the counts: +1.5 per correct, −0.4 per wrong, 0 for a blank. Shown next to the exam's
 * own score (which may use weights or another mode) on report cards, rankings and exports.
 */
export function imatScore(correct: number, wrong: number): number {
  return Math.round((correct * 1.5 - wrong * 0.4) * 100) / 100;
}
