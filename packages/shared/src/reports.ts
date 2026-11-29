import { z } from 'zod';
import './zod-config';

export const REPORT_STATUSES = ['OPEN', 'ANSWERED', 'CLOSED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const createProblemReportSchema = z.object({
  questionNumber: z.number().int().min(1).max(500),
  message: z.string().trim().min(3, 'Please describe the problem').max(2000),
});
export type CreateProblemReport = z.infer<typeof createProblemReportSchema>;

export const answerProblemReportSchema = z.object({
  reply: z.string().trim().max(2000).optional(),
  status: z.enum(REPORT_STATUSES),
});
export type AnswerProblemReport = z.infer<typeof answerProblemReportSchema>;

export const problemReportQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES).optional(),
});

export interface ProblemReportDto {
  id: string;
  examId: string;
  examTitle: string;
  questionNumber: number;
  message: string;
  status: ReportStatus;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
}
export interface AdminProblemReportDto extends ProblemReportDto {
  userId: string;
  username: string;
  name: string;
}
