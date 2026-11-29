import { z } from 'zod';
import './zod-config';

/** Results, report cards, archive, review and exports (Stage 5). */

export const RESULTS_ERROR_CODES = {
  NOT_RELEASED: 'RESULTS_NOT_RELEASED',
  KEY_NOT_RELEASED: 'ANSWER_KEY_NOT_RELEASED',
} as const;

export interface SectionResultDto {
  sectionId: string;
  title: string;
  correct: number;
  wrong: number;
  blank: number;
  total: number;
  score: number;
  percent: number;
  /** Average % correct of all participants in this section (null when unknown). */
  averagePercent: number | null;
  /** The best % correct anyone reached in this section. */
  highestPercent: number | null;
}

/** Results grouped by top-level topic (CR-01 §4); sections without a topic are not included. */
export interface TopicGroupResultDto {
  topicId: string;
  name: string;
  color: string | null;
  correct: number;
  wrong: number;
  blank: number;
  total: number;
  score: number;
  percent: number;
}

export interface RankDto {
  rank: number;
  participants: number;
  percentile: number;
  status: 'PROVISIONAL' | 'FINAL';
}

export interface ReportCardDto {
  examId: string;
  title: string;
  submittedAt: string;
  totalScore: number;
  /** +1.5 / −0.4 / 0 from the counts, whatever the exam mode is. */
  imatScore: number;
  maxScore: number;
  /** score ÷ max score, 0–100 (never below 0): what the trend chart shows. */
  scorePercent: number;
  correct: number;
  wrong: number;
  blank: number;
  total: number;
  /** correct ÷ total, 0–100. */
  percent: number;
  scoring: { correct: number; wrong: number; blank: number };
  sections: SectionResultDto[];
  /** Same results grouped by top-level topic. */
  topics: TopicGroupResultDto[];
  /** Only for ranked exams, once released. */
  rank: RankDto | null;
  /** The exam is ranked and released, but this candidate's rank has not been merged in yet. */
  rankPending: boolean;
  /** Average / best score of all participants who finished. */
  average: number | null;
  highest: number | null;
  participants: number;
  /** Best and worst of all participants (like the report card of the previous platform). */
  extremes: {
    highestScore: number | null;
    lowestScore: number | null;
    highestPercent: number | null;
    lowestPercent: number | null;
  };
  answerKeyAvailable: boolean;
}

/** One row of "all results of this candidate" in the admin panel (released or not). */
export interface AdminUserResultDto {
  examId: string;
  title: string;
  submittedAt: string | null;
  totalScore: number | null;
  maxScore: number | null;
  scorePercent: number | null;
  correct: number | null;
  wrong: number | null;
  blank: number | null;
  /** Whether the candidate can already see this result. */
  releasedToCandidate: boolean;
}

export interface ResultListItemDto {
  examId: string;
  title: string;
  submittedAt: string;
  windowEnd: string;
  totalScore: number;
  maxScore: number;
  scorePercent: number;
  percent: number;
  rank: number | null;
  participants: number | null;
  answerKeyAvailable: boolean;
}

export interface ArchiveItemDto {
  examId: string;
  title: string;
  windowStart: string;
  windowEnd: string;
  submittedAt: string | null;
  /** Results are visible to the candidate now. */
  released: boolean;
  /** When they will be (null when not scheduled, e.g. manual release). */
  resultsAt: string | null;
}

export interface ReviewQuestionDto {
  number: number;
  section: string;
  stem: unknown;
  options: { id: string; body: unknown }[];
  chosenOptionId: string | null;
  correctOptionId: string;
  explanation: unknown | null;
  status: 'correct' | 'wrong' | 'blank';
}

export interface ReviewDto {
  examId: string;
  title: string;
  questions: ReviewQuestionDto[];
  /** Signed image access, same shape as in the exam room. */
  media: { attempt: string; expires: number; signature: string };
}

// ───────────── admin ─────────────

/** A candidate's full answer sheet as the Super Admin sees it. */
export type AdminAnswerSheetDto = Pick<ReviewDto, 'examId' | 'title' | 'questions'>;

export interface AdminResultRowDto {
  attemptId: string;
  rank: number | null;
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  homeRegion: string;
  universityId: string | null;
  university: string | null;
  /** Position among the filtered group (university filter on). */
  groupRank: number | null;
  submittedAt: string | null;
  submitReason: string | null;
  score: number | null;
  imatScore: number | null;
  correct: number | null;
  wrong: number | null;
  blank: number | null;
  sections: { sectionId: string; score: number; correct: number; wrong: number; blank: number }[];
}

export interface AdminResultsDto {
  exam: {
    id: string;
    title: string;
    resultsRelease: string;
    answerKeyRelease: string;
    rankingEnabled: boolean;
    resultsReleaseAt: string | null;
    resultsPublishedAt: string | null;
    sections: { id: string; title: string }[];
  };
  stats: {
    started: number;
    submitted: number;
    scored: number;
    average: number | null;
    highest: number | null;
    lowest: number | null;
  };
  items: AdminResultRowDto[];
  /** Universities that have participants in this exam (for the filter). */
  universities: { id: string; name: string; participants: number }[];
  total: number;
  page: number;
  pageSize: number;
}

export const adminResultsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().max(100).optional(),
  universityId: z.string().uuid().optional(),
});
export type AdminResultsQuery = z.infer<typeof adminResultsQuerySchema>;

export const EXPORT_KINDS = [
  'RESULTS_XLSX',
  'QUESTIONS_PDF',
  'REPORTCARD_PDF',
  'EXAM_JSON',
  'RANKING_PDF',
] as const;
export const exportCreateSchema = z.object({
  kind: z.enum(EXPORT_KINDS),
  /** QUESTIONS_PDF: print the correct answers and explanations too. */
  withAnswers: z.boolean().default(false),
  /** REPORTCARD_PDF: one candidate; omitted = every candidate in one file. */
  attemptId: z.string().uuid().optional(),
  /** RESULTS_XLSX and RANKING_PDF: only the candidates of this university. */
  universityId: z.string().uuid().optional(),
});
export type ExportCreateInput = z.infer<typeof exportCreateSchema>;

export interface ExportJobDto {
  id: string;
  kind: (typeof EXPORT_KINDS)[number];
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  fileName: string | null;
  bytes: number | null;
  error: string | null;
  createdAt: string;
}
