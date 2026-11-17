import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  effectiveExamStatus,
  ErrorCodes,
  evaluateAccess,
  type AccessUser,
  type CandidateExamDto,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { apiError } from '../common/http';

/** Closed exams stay in "My Exams" this long (results/archive arrive in Stage 5). */
const RECENTLY_CLOSED_MS = 7 * 24 * 3600_000;

const examSelect = {
  id: true,
  title: true,
  description: true,
  kind: true,
  status: true,
  windowStart: true,
  windowEnd: true,
  displayTz: true,
  durationMinutes: true,
  resultsReleaseAt: true,
  scoreCorrect: true,
  scoreWrong: true,
  scoreBlank: true,
  accessMode: true,
  parentExamId: true,
  accessRules: { select: { tagId: true, userId: true } },
  regionOverrides: { select: { region: true, windowEndOverride: true } },
  _count: { select: { questions: true } },
} satisfies Prisma.ExamSelect;

type Row = Prisma.ExamGetPayload<{ select: typeof examSelect }>;

/**
 * Candidate view of exams (C5: only exams enabled for them). The SQL pre-filter implements the
 * §3.6 access rule; every row is re-checked with the shared `evaluateAccess` (single source of truth).
 */
@Injectable()
export class CandidateExamsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  private async subject(userId: string): Promise<AccessUser> {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
        homeRegion: true,
        tags: { select: { tagId: true } },
      },
    });
    return {
      id: u.id,
      role: u.role,
      status: u.status,
      homeRegion: u.homeRegion,
      tagIds: u.tags.map((t) => t.tagId),
    };
  }

  /** Is this (published) exam enabled for the candidate? Used by the video module. */
  async canSee(userId: string, examId: string): Promise<boolean> {
    const user = await this.subject(userId);
    return (
      (await this.prisma.exam.count({ where: { id: examId, AND: [this.accessWhere(user)] } })) > 0
    );
  }

  /** WHERE clause: visible to `user` by rules + make-up exclusion. */
  accessWhere(user: AccessUser): Prisma.ExamWhereInput {
    const mine: Prisma.ExamAccessRuleWhereInput = {
      OR: [{ userId: user.id }, { tagId: { in: user.tagIds } }],
    };
    return {
      deletedAt: null,
      status: { in: ['SCHEDULED', 'OPEN', 'CLOSED', 'RESULTS_PUBLISHED'] },
      AND: [
        {
          OR: [
            { accessMode: 'OPT_IN', accessRules: { some: mine } },
            { accessMode: 'OPT_OUT', accessRules: { none: mine } },
          ],
        },
        {
          OR: [
            { kind: 'MAIN' },
            { kind: 'MAKEUP', parentExam: { attempts: { none: { userId: user.id } } } },
          ],
        },
      ],
    };
  }

  private toDto(row: Row, user: AccessUser, now: Date): CandidateExamDto | null {
    // CR6: after an outage one region may be given more time; everyone sees their own region's end.
    const ov = row.regionOverrides.find((o) => o.region === this.cfg.REGION)?.windowEndOverride;
    const e = { ...row, windowEnd: ov && ov > row.windowEnd ? ov : row.windowEnd };
    const status = effectiveExamStatus(e, now);
    const decision = evaluateAccess(
      { kind: e.kind, accessMode: e.accessMode, rules: e.accessRules, status },
      user,
      { region: this.cfg.REGION, tookParentExam: false }, // already excluded in SQL
    );
    if (!decision.visible) return null;
    return {
      id: e.id,
      title: e.title,
      description: e.description,
      kind: e.kind,
      status,
      windowStart: e.windowStart.toISOString(),
      windowEnd: e.windowEnd.toISOString(),
      displayTz: e.displayTz,
      durationMinutes: e.durationMinutes,
      questionCount: e._count.questions,
      resultsReleaseAt: e.resultsReleaseAt?.toISOString() ?? null,
      scoring: {
        correct: Number(e.scoreCorrect),
        wrong: Number(e.scoreWrong),
        blank: Number(e.scoreBlank),
      },
      canStart: decision.canStart,
      reason: decision.reason,
      homeSiteUrl: decision.reason === 'OTHER_REGION' ? this.cfg.PEER_PUBLIC_URL || null : null,
    };
  }

  async list(userId: string, now = new Date()): Promise<{ items: CandidateExamDto[] }> {
    const user = await this.subject(userId);
    if (user.role !== 'CANDIDATE' || user.status !== 'ACTIVE') return { items: [] };
    const rows = await this.prisma.exam.findMany({
      where: {
        ...this.accessWhere(user),
        windowEnd: { gt: new Date(now.getTime() - RECENTLY_CLOSED_MS) },
      },
      select: examSelect,
      orderBy: [{ windowStart: 'asc' }, { id: 'asc' }],
    });
    const items = rows
      .map((r) => this.toDto(r, user, now))
      .filter((x): x is CandidateExamDto => x !== null);
    // Open first, then upcoming, then recently closed.
    const rank = { OPEN: 0, SCHEDULED: 1 } as Record<string, number>;
    items.sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2));
    return { items };
  }

  async get(userId: string, examId: string, now = new Date()): Promise<CandidateExamDto> {
    const user = await this.subject(userId);
    const row = await this.prisma.exam.findFirst({
      where: { ...this.accessWhere(user), id: examId },
      select: examSelect,
    });
    const dto = row ? this.toDto(row, user, now) : null;
    // Same 404 for "does not exist" and "not for you": no information leak.
    if (!dto) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Exam not found.');
    return dto;
  }
}
