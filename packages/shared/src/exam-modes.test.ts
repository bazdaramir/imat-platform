import { describe, expect, it } from 'vitest';
import {
  EXAM_PRESETS,
  PRESET_CODES,
  getPreset,
  seededShuffle,
  validateModeSettings,
} from './exam-modes';

describe('presets (CR4 §5.2)', () => {
  it('every code has a preset, and no preset breaks the cross-field rule', () => {
    expect(EXAM_PRESETS.map((p) => p.code)).toEqual([...PRESET_CODES]);
    for (const p of EXAM_PRESETS) expect(validateModeSettings(p.settings), p.code).toBeNull();
  });

  it('main = no negative marking; IMAT presets = +1.5/−0.4; instant presets are unranked', () => {
    expect(getPreset('MAIN')!.settings).toMatchObject({
      scoreCorrect: 1,
      scoreWrong: 0,
      resultsRelease: 'AT_SCHEDULED_TIME',
      rankingEnabled: true,
    });
    expect(getPreset('MCQ_NEGATIVE')!.settings).toMatchObject({
      scoreCorrect: 1.5,
      scoreWrong: -0.4,
    });
    expect(getPreset('MCQ_WEIGHTED')!.weights).toBe(true);
    for (const c of ['INSTANT_REPORT', 'MAKEUP'] as const)
      expect(getPreset(c)!.settings).toMatchObject({
        resultsRelease: 'INSTANT_AFTER_SUBMIT',
        rankingEnabled: false,
      });
    expect(getPreset('MAKEUP')!.makeupOnly).toBe(true);
    expect(getPreset('nope')).toBeUndefined();
  });

  it('a rank with instant release is refused', () => {
    expect(
      validateModeSettings({ resultsRelease: 'INSTANT_AFTER_SUBMIT', rankingEnabled: true }),
    ).toMatch(/rank/i);
    expect(
      validateModeSettings({ resultsRelease: 'MANUAL_BY_ADMIN', rankingEnabled: true }),
    ).toBeNull();
  });
});

describe('seededShuffle', () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  it('is stable for the same seed, different for another, and a true permutation', () => {
    const a = seededShuffle(items, 'attempt-1');
    expect(seededShuffle(items, 'attempt-1')).toEqual(a);
    expect(seededShuffle(items, 'attempt-2')).not.toEqual(a);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
    expect(a).not.toEqual(items);
  });
  it('does not mutate the input and copes with tiny lists', () => {
    const copy = [...items];
    seededShuffle(items, 'x');
    expect(items).toEqual(copy);
    expect(seededShuffle([], 'x')).toEqual([]);
    expect(seededShuffle([7], 'x')).toEqual([7]);
  });
});
