import { z } from 'zod';
import './zod-config';
import type { Region, Role, UserStatus } from './enums';
import { isValidTimeZone } from './tz';
import type { TopicRefDto } from './topics';
import {
  ANSWER_KEY_RELEASE_MODES,
  NAVIGATION_MODES,
  PRESET_CODES,
  RESULTS_RELEASE_MODES,
  type AnswerKeyReleaseSetting,
  type NavigationSetting,
  type PresetCode,
  type ResultsReleaseSetting,
} from './exam-modes';

/** Exams (A2, A4, A6, A7). */

export const EXAM_KINDS = ['MAIN', 'MAKEUP'] as const;
export type ExamKind = (typeof EXAM_KINDS)[number];
export const ACCESS_MODES = ['OPT_IN', 'OPT_OUT'] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];
export const EXAM_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'OPEN',
  'CLOSED',
  'RESULTS_PUBLISHED',
  'ARCHIVED',
] as const;
export type ExamStatus = (typeof EXAM_STATUSES)[number];
export const RANKING_POLICIES = ['PUBLISH_ON_TIME_MERGE_LATER', 'WAIT_FOR_ALL_REGIONS'] as const;
export type RankingPolicy = (typeof RANKING_POLICIES)[number];

// ───────────── lifecycle ─────────────

/**
 * Stored status + clock → status shown everywhere. SCHEDULED/OPEN/CLOSED are time-derived, so the
 * UI and access checks never depend on the lifecycle job having run (§3.4: server is the clock).
 */
export function effectiveExamStatus(
  exam: { status: ExamStatus; windowStart: Date | string; windowEnd: Date | string },
  now: Date = new Date(),
): ExamStatus {
  if (exam.status === 'DRAFT' || exam.status === 'ARCHIVED' || exam.status === 'RESULTS_PUBLISHED')
    return exam.status;
  const t = now.getTime();
  if (t < new Date(exam.windowStart).getTime()) return 'SCHEDULED';
  if (t < new Date(exam.windowEnd).getTime()) return 'OPEN';
  return 'CLOSED';
}

/** Personal deadline (A6): min(start + duration, window end). */
export function attemptDeadline(startedAt: Date, durationMinutes: number, windowEnd: Date): Date {
  return new Date(Math.min(startedAt.getTime() + durationMinutes * 60_000, windowEnd.getTime()));
}

// ───────────── access rules (A2) ─────────────

export interface AccessUser {
  id: string;
  role: Role;
  status: UserStatus;
  homeRegion: Region;
  tagIds: string[];
}

export interface AccessExam {
  kind: ExamKind;
  accessMode: AccessMode;
  /** Each rule names exactly one tag or one user. */
  rules: { tagId: string | null; userId: string | null }[];
  status: ExamStatus; // effective status
}

export type AccessReason =
  | 'OK'
  | 'NOT_CANDIDATE'
  | 'DISABLED'
  | 'NOT_PUBLISHED'
  | 'NOT_LISTED'
  | 'EXCLUDED'
  | 'TOOK_MAIN_EXAM'
  | 'OTHER_REGION'
  | 'NOT_OPEN_YET'
  | 'CLOSED';

export interface AccessDecision {
  /** Shown in the candidate's "My Exams". */
  visible: boolean;
  /** May start an attempt right now. */
  canStart: boolean;
  reason: AccessReason;
}

/** Does the rule list match this user (by id or by any of their tags)? */
export function matchesRules(
  rules: AccessExam['rules'],
  user: Pick<AccessUser, 'id' | 'tagIds'>,
): boolean {
  const tags = new Set(user.tagIds);
  return rules.some(
    (r) => (r.userId !== null && r.userId === user.id) || (r.tagId !== null && tags.has(r.tagId)),
  );
}

/** Who may take the exam on its own terms (rules + make-up exclusion), ignoring region and clock. */
export function isEligible(
  exam: Pick<AccessExam, 'kind' | 'accessMode' | 'rules'>,
  user: AccessUser,
  tookParentExam: boolean,
): AccessReason {
  if (user.role !== 'CANDIDATE') return 'NOT_CANDIDATE';
  if (user.status !== 'ACTIVE') return 'DISABLED';
  const listed = matchesRules(exam.rules, user);
  if (exam.accessMode === 'OPT_IN' && !listed) return 'NOT_LISTED';
  if (exam.accessMode === 'OPT_OUT' && listed) return 'EXCLUDED';
  if (exam.kind === 'MAKEUP' && tookParentExam) return 'TOOK_MAIN_EXAM';
  return 'OK';
}

/**
 * The access rule of §3.6: active candidate AND (OPT_IN: user or a tag listed | OPT_OUT: neither)
 * AND for make-ups: no attempt on the main exam. Starting additionally needs home_region == region
 * and an open window.
 */
export function evaluateAccess(
  exam: AccessExam,
  user: AccessUser,
  ctx: { region: Region; tookParentExam: boolean },
): AccessDecision {
  const published =
    exam.status === 'SCHEDULED' ||
    exam.status === 'OPEN' ||
    exam.status === 'CLOSED' ||
    exam.status === 'RESULTS_PUBLISHED';
  const base = isEligible(exam, user, ctx.tookParentExam);
  if (base !== 'OK') return { visible: false, canStart: false, reason: base };
  if (!published) return { visible: false, canStart: false, reason: 'NOT_PUBLISHED' };
  if (exam.status === 'SCHEDULED')
    return { visible: true, canStart: false, reason: 'NOT_OPEN_YET' };
  if (exam.status !== 'OPEN') return { visible: true, canStart: false, reason: 'CLOSED' };
  if (user.homeRegion !== ctx.region)
    return { visible: true, canStart: false, reason: 'OTHER_REGION' };
  return { visible: true, canStart: true, reason: 'OK' };
}

// ───────────── input schemas ─────────────

const title = z.string().trim().min(1, 'Title is required').max(200);
const iso = z.coerce.date();
const coefficient = z.number().min(-10).max(10).multipleOf(0.01);

const preset = z.enum(PRESET_CODES).optional();
export const examCreateSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('blank'), title, preset }),
  z.object({ mode: z.literal('template'), title, templateId: z.string().uuid(), preset }),
  z.object({ mode: z.literal('copy'), title: title.optional(), sourceExamId: z.string().uuid() }),
  z.object({
    mode: z.literal('compose'),
    title,
    /** Sections picked from other exams, in the order they should appear. */
    sectionIds: z.array(z.string().uuid()).min(1).max(30),
    preset,
  }),
]);
export type ExamCreateInput = z.infer<typeof examCreateSchema>;

export const examSettingsSchema = z
  .object({
    title,
    description: z.string().max(5000).nullable(),
    windowStart: iso,
    windowEnd: iso,
    durationMinutes: z.number().int().min(1).max(600),
    displayTz: z.string().refine(isValidTimeZone, 'Unknown time zone'),
    resultsReleaseAt: iso.nullable(),
    scoreCorrect: coefficient,
    scoreWrong: coefficient,
    scoreBlank: coefficient,
    graceSeconds: z.number().int().min(0).max(300),
    autoMakeup: z.boolean(),
    makeupUntil: iso.nullable(),
    rankingPolicy: z.enum(RANKING_POLICIES),
    // Exam modes as settings (CR4)
    presetCode: z.enum(PRESET_CODES).nullable(),
    resultsRelease: z.enum(RESULTS_RELEASE_MODES),
    answerKeyRelease: z.enum(ANSWER_KEY_RELEASE_MODES),
    rankingEnabled: z.boolean(),
    navigation: z.enum(NAVIGATION_MODES),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
  })
  .partial();
export type ExamSettingsInput = z.infer<typeof examSettingsSchema>;

export const examStructureSchema = z.object({
  sections: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        topicId: z.string().uuid().nullable().default(null),
        title: z.string().trim().min(1).max(120),
        /** Section weight (CR4); counts towards the total score. Default 1. */
        weight: z.number().min(0).max(100).multipleOf(0.01).default(1),
        questionVersionIds: z.array(z.string().uuid()).max(200),
      }),
    )
    .max(30),
});
export type ExamStructureInput = z.infer<typeof examStructureSchema>;

export const examAccessSchema = z.object({
  mode: z.enum(ACCESS_MODES),
  tagIds: z.array(z.string().uuid()).max(200).default([]),
  userIds: z.array(z.string().uuid()).max(5000).default([]),
});
export type ExamAccessInput = z.infer<typeof examAccessSchema>;

export const regionOverrideSchema = z.object({
  region: z.enum(['IR', 'INTL']),
  windowEnd: iso,
  reason: z.string().trim().min(3, 'A reason is required').max(300),
});
export type RegionOverrideInput = z.infer<typeof regionOverrideSchema>;

export const extraTimeSchema = z.object({
  minutes: z.number().int().min(1).max(240),
  reason: z.string().trim().min(3, 'A reason is required').max(300),
});

export const makeupCreateSchema = z.object({
  title: title.optional(),
  windowStart: iso,
  windowEnd: iso,
});

export const listExamsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  kind: z.enum(EXAM_KINDS).optional(),
  status: z.enum(EXAM_STATUSES).optional(),
});
export type ListExamsQuery = z.infer<typeof listExamsQuerySchema>;

// ───────────── DTOs ─────────────

export interface ExamTemplateDto {
  id: string;
  name: string;
  durationMinutes: number;
  scoring: { correct: number; wrong: number; blank: number };
  sections: { subjectCode: string | null; title: string; questionCount: number }[];
}

export interface ExamListItemDto {
  id: string;
  title: string;
  kind: ExamKind;
  parentExamId: string | null;
  status: ExamStatus; // effective
  windowStart: string;
  windowEnd: string;
  displayTz: string;
  durationMinutes: number;
  resultsReleaseAt: string | null;
  accessMode: AccessMode;
  questionCount: number;
  sectionCount: number;
  updatedAt: string;
}

export interface ExamQuestionDto {
  examQuestionId: string;
  questionVersionId: string;
  questionId: string;
  version: number;
  latestVersion: number;
  latestVersionId: string;
  questionStatus: string;
  stem: unknown;
}

export interface ExamSectionDto {
  id: string;
  topic: TopicRefDto | null;
  title: string;
  weight: number;
  questions: ExamQuestionDto[];
}

export interface ExamAccessRuleDto {
  tag: { id: string; name: string; color: string | null } | null;
  user: { id: string; username: string; firstName: string; lastName: string } | null;
}

export interface ExamDetailDto extends ExamListItemDto {
  description: string | null;
  scoreCorrect: number;
  scoreWrong: number;
  scoreBlank: number;
  graceSeconds: number;
  autoMakeup: boolean;
  makeupUntil: string | null;
  rankingPolicy: RankingPolicy;
  presetCode: PresetCode | null;
  resultsRelease: ResultsReleaseSetting;
  answerKeyRelease: AnswerKeyReleaseSetting;
  rankingEnabled: boolean;
  navigation: NavigationSetting;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  excludeParentParticipants: boolean;
  /** Extra time for one region after an outage (CR6). The latest end over all regions decides the results release. */
  regionOverrides: { region: Region; windowEnd: string; reason: string }[];
  /** null = single region; otherwise is the exam fully copied to INTL? */
  syncedToIntl: boolean | null;
  sections: ExamSectionDto[];
  rules: ExamAccessRuleDto[];
  parent: { id: string; title: string } | null;
  makeups: ExamListItemDto[];
  /** Fields that may still change in the current state. */
  editable: { structure: boolean; access: boolean; schedule: boolean };
  /** Problems that block publishing. */
  publishIssues: string[];
}

export interface AccessPreviewDto {
  eligible: number;
  byRegion: { IR: number; INTL: number };
  sample: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    homeRegion: Region;
  }[];
}

export interface CandidateExamDto {
  id: string;
  title: string;
  description: string | null;
  kind: ExamKind;
  status: ExamStatus;
  windowStart: string;
  windowEnd: string;
  displayTz: string;
  durationMinutes: number;
  questionCount: number;
  resultsReleaseAt: string | null;
  scoring: { correct: number; wrong: number; blank: number };
  canStart: boolean;
  reason: AccessReason;
  /** Set when the candidate must use the other region's site. */
  homeSiteUrl: string | null;
}
