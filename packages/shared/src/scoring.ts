/**
 * Scoring placeholder (full implementation in Stage 5). Deterministic and decimal-safe:
 * all arithmetic is done in integer hundredths so both regions compute identical scores.
 */
export interface ScoringCoefficients {
  correct: number;
  wrong: number;
  blank: number;
}

export const IMAT_COEFFICIENTS: ScoringCoefficients = { correct: 1.5, wrong: -0.4, blank: 0 };

const toCents = (n: number) => Math.round(n * 100);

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
