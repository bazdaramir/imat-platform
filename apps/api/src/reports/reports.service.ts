import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ErrorCodes,
  type AdminProblemReportDto,
  type AnswerProblemReport,
  type CreateProblemReport,
  type ProblemReportDto,
  type ReportStatus,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RateLimitService } from '../common/rate-limit.service';
import { apiError, AuthContext } from '../common/http';

const include = {
  exam: { select: { title: true } },
  user: { select: { username: true, firstName: true, lastName: true } },
} satisfies Prisma.ProblemReportInclude;
type Row = Prisma.ProblemReportGetPayload<{ include: typeof include }>;

const dto = (r: Row): ProblemReportDto => ({
  id: r.id,
  examId: r.examId,
  examTitle: r.exam.title,
  questionNumber: r.questionNumber,
  message: r.message,
  status: r.status,
  reply: r.reply,
  repliedAt: r.repliedAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

/** "Report a problem" (CR-03 §6.5): candidates ask about a question of an exam they took; the team answers. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly limiter: RateLimitService,
  ) {}

  async create(
    userId: string,
    examId: string,
    input: CreateProblemReport,
  ): Promise<ProblemReportDto> {
    const attempt = await this.prisma.attempt.findUnique({
      where: { examId_userId: { examId, userId } },
      select: { submittedAt: true },
    });
    // only someone who finished the exam: otherwise this would be a message channel during the exam
    if (!attempt?.submittedAt)
      throw apiError(
        HttpStatus.NOT_FOUND,
        ErrorCodes.NOT_FOUND,
        'You have not finished this exam.',
      );
    const count = await this.prisma.examQuestion.count({ where: { examId } });
    if (input.questionNumber > count)
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'That question does not exist.',
        {
          issues: [{ path: 'questionNumber', message: `This exam has ${count} questions` }],
        },
      );
    const limit = await this.limiter.hit(`report:${userId}`, 20, 3600);
    if (!limit.allowed)
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'You have sent many reports. Please try again later.',
        { retryAfterSec: limit.retryAfterSec },
      );
    const row = await this.prisma.problemReport.create({
      data: { userId, examId, questionNumber: input.questionNumber, message: input.message },
      include,
    });
    return dto(row);
  }

  async mine(userId: string): Promise<{ items: ProblemReportDto[] }> {
    const rows = await this.prisma.problemReport.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include,
    });
    return { items: rows.map(dto) };
  }

  async list(status?: ReportStatus): Promise<{ items: AdminProblemReportDto[]; open: number }> {
    const [rows, open] = await Promise.all([
      this.prisma.problemReport.findMany({
        where: status ? { status } : {},
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 300,
        include,
      }),
      this.prisma.problemReport.count({ where: { status: 'OPEN' } }),
    ]);
    return {
      open,
      items: rows.map((r) => ({
        ...dto(r),
        userId: r.userId,
        username: r.user.username,
        name: `${r.user.firstName} ${r.user.lastName}`,
      })),
    };
  }

  async answer(id: string, input: AnswerProblemReport, actor: AuthContext, ip: string) {
    const before = await this.prisma.problemReport.findUnique({ where: { id } });
    if (!before) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Report not found.');
    const reply = input.reply === undefined ? before.reply : input.reply || null;
    const row = await this.prisma.problemReport.update({
      where: { id },
      data: {
        status: input.status,
        reply,
        ...(reply !== before.reply ? { repliedById: actor.userId, repliedAt: new Date() } : {}),
      },
      include,
    });
    await this.audit.log({
      actorId: actor.userId,
      action: 'report.answer',
      entity: 'problem_report',
      entityId: id,
      diff: { status: { from: before.status, to: input.status }, replied: reply !== before.reply },
      ip,
    });
    return dto(row);
  }
}
