import { z } from 'zod';
import './zod-config';

/** Exam-taking engine (Stage 4). The server is the only time authority (§3.4). */

export const ATTEMPT_ERROR_CODES = {
  NOT_OPEN: 'EXAM_NOT_OPEN',
  CLOSED: 'ATTEMPT_CLOSED',
  NOT_ALLOWED: 'EXAM_NOT_ALLOWED',
} as const;

/** PUT /attempts/:id/answers/:examQuestionId — idempotent; the highest `clientSeq` wins. */
export const answerInputSchema = z.object({
  optionId: z.string().uuid().nullable(),
  flagged: z.boolean(),
  clientSeq: z.number().int().min(1).max(2_000_000_000),
});
export type AnswerInput = z.infer<typeof answerInputSchema>;

export interface AttemptAnswerDto {
  examQuestionId: string;
  optionId: string | null;
  flagged: boolean;
  clientSeq: number;
}

/** What the exam room needs to know about the attempt on every response (timer sync, A6). */
export interface AttemptStateDto {
  attemptId: string;
  examId: string;
  /** Server clock at response time (ISO). The client keeps `offset = serverNow - Date.now()`. */
  serverNow: string;
  startedAt: string;
  /** Personal deadline incl. any extra time granted by an admin (ISO). */
  deadlineAt: string;
  graceSeconds: number;
  submittedAt: string | null;
  submitReason: 'MANUAL' | 'TIMEOUT' | 'WINDOW_CLOSED' | 'ADMIN' | null;
  /** Changes when a question of this exam was corrected: the room then reloads the exam content. */
  contentRev: number;
  answers: AttemptAnswerDto[];
}

export interface ExamRoomOptionDto {
  id: string;
  body: unknown;
}

export interface ExamRoomQuestionDto {
  /** exam_questions.id — what answers are keyed by. */
  id: string;
  /** 1-based number across the whole exam. */
  number: number;
  stem: unknown;
  /** Display order; labels A–G derive from the position. Never includes the correct option. */
  options: ExamRoomOptionDto[];
}

export interface ExamRoomSectionDto {
  id: string;
  title: string;
  questions: ExamRoomQuestionDto[];
}

export interface ExamRoomContentDto {
  title: string;
  durationMinutes: number;
  navigation: 'FREE' | 'FORWARD_ONLY';
  /** Per-attempt display order (seeded by the attempt id on the client). */
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  sections: ExamRoomSectionDto[];
  questionCount: number;
}

/** POST /me/exams/:examId/attempt (start or resume): everything in one response (CR5). */
export interface AttemptStartDto extends AttemptStateDto {
  /** null once the attempt is submitted (nothing left to answer). */
  exam: ExamRoomContentDto | null;
  /** Image access for this attempt: `/api/v1/media/:id?a=…&e=…&s=…` (signed, session-bound). */
  media: { attempt: string; expires: number; signature: string } | null;
}

export interface SaveAnswerResultDto {
  /** false when an older/equal `clientSeq` was ignored (idempotent retry). */
  applied: boolean;
  answer: AttemptAnswerDto | null;
  serverNow: string;
}

/** Effective personal deadline: stored deadline plus admin-granted extra minutes (CR6). */
export function effectiveDeadline(deadlineAt: Date, extraMinutes: number): Date {
  return new Date(deadlineAt.getTime() + extraMinutes * 60_000);
}

/** Median of the last samples: robust clock-offset estimate for the timer (§3.4). */
export function medianOffset(samples: number[]): number {
  if (samples.length === 0) return 0;
  const s = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

/** Question-navigator status for one question. */
export type NavStatus = 'answered' | 'flagged' | 'blank' | 'flagged-answered';
export function navStatus(a: { optionId: string | null; flagged: boolean } | undefined): NavStatus {
  if (!a) return 'blank';
  if (a.flagged) return a.optionId ? 'flagged-answered' : 'flagged';
  return a.optionId ? 'answered' : 'blank';
}
