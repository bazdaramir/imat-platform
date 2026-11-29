import { z } from 'zod';
import './zod-config';
import type { TopicRefDto } from './topics';

/** Question bank (A3/A5). Content docs are validated structurally by @imat/content on the server. */

export const QUESTION_STATUSES = ['DRAFT', 'READY', 'ARCHIVED'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/** 3–7 options per question (CR-02); labels A–G are derived from position. */
export const MIN_OPTIONS = 3;
export const MAX_OPTIONS = 7;
export const DEFAULT_OPTIONS = 5;
const OPTION_LETTERS = 'ABCDEFG';
export const optionLabelAt = (index: number): string => OPTION_LETTERS[index] ?? String(index + 1);

const contentDoc = z.unknown();
const tagName = z.string().trim().min(1).max(40);

export const questionInputSchema = z.object({
  topicId: z.string().uuid(),
  sourceExamId: z.string().uuid().nullable().optional(),
  status: z.enum(QUESTION_STATUSES).default('DRAFT'),
  difficulty: z.number().int().min(1).max(5).nullable().optional(),
  tags: z.array(tagName).max(20).default([]),
  stem: contentDoc,
  options: z
    .array(z.object({ id: z.string().uuid().optional(), body: contentDoc }))
    .min(MIN_OPTIONS, `At least ${MIN_OPTIONS} options are required`)
    .max(MAX_OPTIONS, `At most ${MAX_OPTIONS} options are allowed`),
  /** Id of the correct option; omit ids for new options and give `correctIndex` instead. */
  correctOptionId: z.string().uuid().optional(),
  correctIndex: z
    .number()
    .int()
    .min(0)
    .max(MAX_OPTIONS - 1)
    .optional(),
  explanation: contentDoc.nullable().optional(),
  /** Optimistic locking for updates: the version the editor started from. */
  baseVersion: z.number().int().min(1).optional(),
  /**
   * Also put the new version into every exam that uses this question (not archived ones), including exams that are
   * running: candidates in the exam room get the correction within about 30 seconds. After changing the correct
   * answer, press "Recalculate" on the exam to update scores and ranks.
   */
  applyToExams: z.boolean().optional(),
});
export type QuestionInput = z.infer<typeof questionInputSchema>;

export const QUESTION_SORT_FIELDS = ['updatedAt', 'createdAt'] as const;

const boolParam = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === 'true'));

export const listQuestionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
  topicId: z.string().uuid().optional(),
  sourceExamId: z.string().uuid().optional(),
  tag: z.string().trim().max(40).optional(),
  /** Omitted = the working set (drafts and ready questions); ARCHIVED = the archive; ALL = everything. */
  status: z.enum([...QUESTION_STATUSES, 'ALL']).optional(),
  hasImage: boolParam,
  hasExplanation: boolParam,
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(QUESTION_SORT_FIELDS).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ListQuestionsQuery = z.infer<typeof listQuestionsQuerySchema>;

/** Quick status change without opening the editor (archive, restore, draft ↔ ready). */
export const questionStatusSchema = z.object({ status: z.enum(QUESTION_STATUSES) });
export type QuestionStatusInput = z.infer<typeof questionStatusSchema>;

export const BULK_QUESTION_ACTIONS = ['archive', 'restore', 'ready', 'draft', 'delete'] as const;
export type BulkQuestionAction = (typeof BULK_QUESTION_ACTIONS)[number];
export const bulkQuestionsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
  action: z.enum(BULK_QUESTION_ACTIONS),
});
export type BulkQuestionsInput = z.infer<typeof bulkQuestionsSchema>;

export interface QuestionCountsDto {
  draft: number;
  ready: number;
  archived: number;
}

export const subjectInputSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]{1,31}$/, 'Code: 2–32 chars, A–Z, 0–9, underscore'),
  name: z.string().trim().min(1).max(100),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
});

export const sourceExamInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  year: z.number().int().min(1990).max(2100).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

// ───────────── DTOs ─────────────

export interface SubjectDto {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  color: string | null;
  questionCount?: number;
}

export interface SourceExamDto {
  id: string;
  name: string;
  year: number | null;
  notes: string | null;
  questionCount?: number;
}

export interface StaffRefDto {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
}

export interface MediaDto {
  id: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  url: string;
}

export interface QuestionListItemDto {
  id: string;
  topic: TopicRefDto;
  sourceExam: Pick<SourceExamDto, 'id' | 'name' | 'year'> | null;
  status: QuestionStatus;
  difficulty: number | null;
  tags: string[];
  version: number;
  currentVersionId: string;
  stem: unknown;
  hasImage: boolean;
  hasExplanation: boolean;
  createdBy: StaffRefDto;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionVersionSummaryDto {
  id: string;
  version: number;
  createdAt: string;
  createdBy: StaffRefDto;
}

export interface QuestionVersionDto extends QuestionVersionSummaryDto {
  stem: unknown;
  options: { id: string; body: unknown }[];
  correctOptionId: string;
  explanation: unknown | null;
}

export interface QuestionDetailDto extends QuestionListItemDto {
  currentVersion: QuestionVersionDto;
  versions: QuestionVersionSummaryDto[];
}
