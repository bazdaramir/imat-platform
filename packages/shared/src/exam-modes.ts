/**
 * Exam modes as settings (CR4): independent switches plus one-click presets that only fill them in.
 * "Coefficient" is supported both ways: negative marking (scoring) and per-section weights.
 */
export const RESULTS_RELEASE_MODES = [
  'INSTANT_AFTER_SUBMIT',
  'AT_SCHEDULED_TIME',
  'MANUAL_BY_ADMIN',
] as const;
export const ANSWER_KEY_RELEASE_MODES = ['WITH_RESULTS', 'AFTER_WINDOW_END', 'NEVER'] as const;
export const NAVIGATION_MODES = ['FREE', 'FORWARD_ONLY'] as const;

export type ResultsReleaseSetting = (typeof RESULTS_RELEASE_MODES)[number];
export type AnswerKeyReleaseSetting = (typeof ANSWER_KEY_RELEASE_MODES)[number];
export type NavigationSetting = (typeof NAVIGATION_MODES)[number];

export const PRESET_CODES = [
  'MAIN',
  'MCQ_NEGATIVE',
  'MCQ_WEIGHTED',
  'INSTANT_REPORT',
  'MAKEUP',
] as const;
export type PresetCode = (typeof PRESET_CODES)[number];

export interface PresetSettings {
  resultsRelease: ResultsReleaseSetting;
  answerKeyRelease: AnswerKeyReleaseSetting;
  rankingEnabled: boolean;
  navigation: NavigationSetting;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  scoreCorrect: number;
  scoreWrong: number;
  scoreBlank: number;
}

export interface ExamPreset {
  code: PresetCode;
  title: string;
  description: string;
  /** Only meaningful for a make-up exam (linked to a main exam). */
  makeupOnly?: boolean;
  /** The preset invites the admin to set section weights. */
  weights?: boolean;
  settings: PresetSettings;
}

const base: PresetSettings = {
  resultsRelease: 'AT_SCHEDULED_TIME',
  answerKeyRelease: 'WITH_RESULTS',
  rankingEnabled: true,
  navigation: 'FREE',
  shuffleQuestions: false,
  shuffleOptions: false,
  scoreCorrect: 1.5,
  scoreWrong: -0.4,
  scoreBlank: 0,
};

/** The six modes of the reference platform that are confirmed so far; see docs/REFERENCE-EAZM-MODES.md. */
export const EXAM_PRESETS: ExamPreset[] = [
  {
    code: 'MAIN',
    title: 'Main exam',
    description:
      'No negative marking. Results, answer key and ranks are released together at a set time.',
    settings: { ...base, scoreCorrect: 1, scoreWrong: 0, scoreBlank: 0 },
  },
  {
    code: 'MCQ_NEGATIVE',
    title: 'Multiple choice with negative marking (IMAT)',
    description: '+1.5 correct, −0.4 wrong, 0 blank. Released at a set time, ranked.',
    settings: { ...base },
  },
  {
    code: 'MCQ_WEIGHTED',
    title: 'Multiple choice with weighted sections',
    description:
      'IMAT scoring, and each section counts with its own weight (set them in Questions).',
    weights: true,
    settings: { ...base },
  },
  {
    code: 'INSTANT_REPORT',
    title: 'Instant report card',
    description: 'Results and answer key right after submitting. No rank.',
    settings: { ...base, resultsRelease: 'INSTANT_AFTER_SUBMIT', rankingEnabled: false },
  },
  {
    code: 'MAKEUP',
    title: 'Make-up (absentees)',
    description: 'Instant results, no rank. People who took the main exam cannot enter.',
    makeupOnly: true,
    settings: { ...base, resultsRelease: 'INSTANT_AFTER_SUBMIT', rankingEnabled: false },
  },
];

export const getPreset = (code: string | null | undefined) =>
  EXAM_PRESETS.find((p) => p.code === code);

/** Cross-field rule for the release settings; returns an error message or null. */
export function validateModeSettings(m: {
  resultsRelease: ResultsReleaseSetting;
  rankingEnabled: boolean;
}): string | null {
  if (m.rankingEnabled && m.resultsRelease === 'INSTANT_AFTER_SUBMIT')
    return 'A rank needs results released for everyone at the same time: use a scheduled or manual release, or switch the ranking off.';
  return null;
}

// ───────────── deterministic shuffle (per attempt) ─────────────

function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher–Yates shuffle that depends only on `seed`: the same attempt always sees the same order
 * (after a reload, on another device), different attempts see different orders. No server state.
 */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const rnd = mulberry32(hash32(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
