import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  effectiveExamStatus,
  ErrorCodes,
  getPreset,
  IMAT_COEFFICIENTS,
  validateModeSettings,
  utcToZonedWallTime,
  zonedWallTimeToUtc,
  type AccessPreviewDto,
  type ExamAccessInput,
  type ExamCreateInput,
  type ExamDetailDto,
  type ExamListItemDto,
  type ExamSettingsInput,
  type RegionOverrideInput,
  type ExamStatus,
  type ExamStructureInput,
  type ExamTemplateDto,
  type ListExamsQuery,
  type Paginated,
  type TopicRefDto,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SyncService } from '../sync/sync.service';
import { SyncStateService } from '../sync/sync-state.service';
import { TopicsService } from '../questions/topics.service';
import { apiError, AuthContext } from '../common/http';

interface Actor {
  auth: AuthContext;
  ip: string;
}

const notFound = () => apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Exam not found.');
const invalid = (message: string, path?: string) =>
  apiError(
    HttpStatus.BAD_REQUEST,
    ErrorCodes.VALIDATION,
    message,
    path ? { issues: [{ path, message }] } : {},
  );
const conflict = (message: string) => apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, message);

const detailInclude = {
  regionOverrides: true,
  sections: {
    orderBy: { sortOrder: 'asc' },
    include: {
      questions: {
        orderBy: { sortOrder: 'asc' },
        include: {
          questionVersion: {
            select: {
              id: true,
              version: true,
              stem: true,
              question: {
                select: {
                  id: true,
                  status: true,
                  currentVersion: { select: { id: true, version: true } },
                },
              },
            },
          },
        },
      },
    },
  },
  accessRules: {
    include: {
      tag: { select: { id: true, name: true, color: true } },
      user: { select: { id: true, username: true, firstName: true, lastName: true } },
    },
  },
  parentExam: { select: { id: true, title: true } },
  makeups: {
    where: { deletedAt: null },
    include: { _count: { select: { questions: true, sections: true } } },
  },
  _count: { select: { questions: true, sections: true, attempts: true } },
} satisfies Prisma.ExamInclude;

type ExamDetailRow = Prisma.ExamGetPayload<{ include: typeof detailInclude }>;
type ExamListRow = Prisma.ExamGetPayload<{
  include: { _count: { select: { questions: true; sections: true } } };
}>;

/** Fields that may still change for an exam in a given (effective) state. */
export function editability(status: ExamStatus, attempts: number) {
  const before = status === 'DRAFT' || status === 'SCHEDULED';
  return { structure: before && attempts === 0, access: before, schedule: before };
}

/** Settings that stay editable after the window has opened. */
const LATE_EDITABLE = new Set([
  'title',
  'description',
  'resultsReleaseAt',
  'autoMakeup',
  'makeupUntil',
  'rankingPolicy',
  'windowEnd',
  'answerKeyRelease',
  'rankingEnabled',
]);

@Injectable()
export class ExamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly syncState: SyncStateService,
    private readonly sync: SyncService,
    private readonly topics: TopicsService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  // ───────────── helpers ─────────────

  /** Default window: tomorrow 08:00–22:00 in the default time zone, results at window end. */
  private defaultSchedule(now = new Date()) {
    const tz = this.cfg.TZ_DEFAULT;
    const tomorrow = utcToZonedWallTime(new Date(now.getTime() + 24 * 3600_000), tz).slice(0, 10);
    const windowStart = zonedWallTimeToUtc(`${tomorrow}T08:00`, tz);
    const windowEnd = zonedWallTimeToUtc(`${tomorrow}T22:00`, tz);
    return { windowStart, windowEnd, resultsReleaseAt: windowEnd, displayTz: tz };
  }

  private async load(id: string): Promise<ExamDetailRow> {
    const e = await this.prisma.exam.findFirst({
      where: { id, deletedAt: null },
      include: detailInclude,
    });
    if (!e) throw notFound();
    return e;
  }

  private status(
    e: { status: ExamStatus; windowStart: Date; windowEnd: Date },
    now = new Date(),
  ): ExamStatus {
    return effectiveExamStatus(e, now);
  }

  private toListItem(e: ExamListRow): ExamListItemDto {
    return {
      id: e.id,
      title: e.title,
      kind: e.kind,
      parentExamId: e.parentExamId,
      status: this.status(e),
      windowStart: e.windowStart.toISOString(),
      windowEnd: e.windowEnd.toISOString(),
      displayTz: e.displayTz,
      durationMinutes: e.durationMinutes,
      resultsReleaseAt: e.resultsReleaseAt?.toISOString() ?? null,
      accessMode: e.accessMode,
      questionCount: e._count.questions,
      sectionCount: e._count.sections,
      updatedAt: e.updatedAt.toISOString(),
    };
  }

  publishIssues(e: ExamDetailRow, now = new Date()): string[] {
    const issues: string[] = [];
    if (e.sections.length === 0) issues.push('Add at least one section.');
    for (const s of e.sections)
      if (s.questions.length === 0) issues.push(`Section "${s.title}" has no questions.`);
    if (e.windowEnd <= e.windowStart) issues.push('The window must end after it starts.');
    if (e.windowEnd <= now) issues.push('The window has already ended.');
    const modeIssue = validateModeSettings(e);
    if (modeIssue) issues.push(modeIssue);
    if (e.resultsRelease === 'AT_SCHEDULED_TIME') {
      if (!e.resultsReleaseAt) issues.push('Set the results release time.');
      else if (e.resultsReleaseAt < e.windowEnd)
        issues.push('Results cannot be released before the window ends.');
    }
    if (e.kind === 'MAIN') {
      if (e.autoMakeup && (!e.makeupUntil || e.makeupUntil <= e.windowEnd)) {
        issues.push('The automatic make-up needs an end date after the main window.');
      }
    }
    if (e.accessMode === 'OPT_IN' && e.accessRules.length === 0) {
      issues.push(
        'Nobody can take this exam: add tags or candidates to the allow-list, or switch to opt-out.',
      );
    }
    return issues;
  }

  toDetail(e: ExamDetailRow, refs: Map<string, TopicRefDto>): ExamDetailDto {
    const status = this.status(e);
    return {
      ...this.toListItem(e),
      description: e.description,
      scoreCorrect: Number(e.scoreCorrect),
      scoreWrong: Number(e.scoreWrong),
      scoreBlank: Number(e.scoreBlank),
      graceSeconds: e.graceSeconds,
      autoMakeup: e.autoMakeup,
      makeupUntil: e.makeupUntil?.toISOString() ?? null,
      rankingPolicy: e.rankingPolicy,
      presetCode: (getPreset(e.presetCode)?.code ?? null) as ExamDetailDto['presetCode'],
      resultsRelease: e.resultsRelease,
      answerKeyRelease: e.answerKeyRelease,
      rankingEnabled: e.rankingEnabled,
      navigation: e.navigation,
      shuffleQuestions: e.shuffleQuestions,
      shuffleOptions: e.shuffleOptions,
      excludeParentParticipants: e.excludeParentParticipants,
      sections: e.sections.map((s) => ({
        id: s.id,
        topic: s.topicId ? (refs.get(s.topicId) ?? null) : null,
        title: s.title,
        weight: Number(s.weight),
        questions: s.questions.map((q) => ({
          examQuestionId: q.id,
          questionVersionId: q.questionVersionId,
          questionId: q.questionVersion.question.id,
          version: q.questionVersion.version,
          latestVersion:
            q.questionVersion.question.currentVersion?.version ?? q.questionVersion.version,
          latestVersionId: q.questionVersion.question.currentVersion?.id ?? q.questionVersionId,
          questionStatus: q.questionVersion.question.status,
          stem: q.questionVersion.stem,
        })),
      })),
      rules: e.accessRules.map((r) => ({ tag: r.tag, user: r.user })),
      regionOverrides: e.regionOverrides.map((o) => ({
        region: o.region,
        windowEnd: o.windowEndOverride.toISOString(),
        reason: o.reason,
      })),
      syncedToIntl: null,
      parent: e.parentExam,
      makeups: e.makeups.map((m) => this.toListItem(m)),
      editable: editability(status, e._count.attempts),
      publishIssues: status === 'DRAFT' ? this.publishIssues(e) : [],
    };
  }

  /** Copies sections + questions (same immutable question versions) into another exam. */
  private async copySections(
    tx: Tx,
    targetExamId: string,
    sections: {
      topicId: string | null;
      title: string;
      weight?: Prisma.Decimal | number;
      questions: { questionVersionId: string }[];
    }[],
  ): Promise<{ skippedDuplicates: number }> {
    const seen = new Set<string>();
    let skipped = 0;
    for (const [i, s] of sections.entries()) {
      const sec = await tx.examSection.create({
        data: {
          examId: targetExamId,
          topicId: s.topicId,
          title: s.title,
          weight: s.weight ?? 1,
          sortOrder: i,
        },
      });
      let order = 0;
      for (const q of s.questions) {
        if (seen.has(q.questionVersionId)) {
          skipped++;
          continue;
        }
        seen.add(q.questionVersionId);
        await tx.examQuestion.create({
          data: {
            examId: targetExamId,
            sectionId: sec.id,
            questionVersionId: q.questionVersionId,
            sortOrder: order++,
          },
        });
      }
    }
    return { skippedDuplicates: skipped };
  }

  // ───────────── queries ─────────────

  async templates(): Promise<ExamTemplateDto[]> {
    const rows = await this.prisma.examTemplate.findMany({ orderBy: { name: 'asc' } });
    return rows.map((t) => {
      const cfg = t.sections as unknown as Omit<ExamTemplateDto, 'id' | 'name'>;
      return {
        id: t.id,
        name: t.name,
        durationMinutes: cfg.durationMinutes,
        scoring: cfg.scoring,
        sections: cfg.sections,
      };
    });
  }

  async list(q: ListExamsQuery): Promise<Paginated<ExamListItemDto>> {
    const now = new Date();
    const where: Prisma.ExamWhereInput = { deletedAt: null };
    if (q.q) where.title = { contains: q.q, mode: 'insensitive' };
    if (q.kind) where.kind = q.kind;
    // Effective status filter (time-derived states are computed, not stored).
    if (q.status === 'DRAFT' || q.status === 'ARCHIVED' || q.status === 'RESULTS_PUBLISHED')
      where.status = q.status;
    else if (q.status === 'SCHEDULED')
      Object.assign(where, {
        status: { in: ['SCHEDULED', 'OPEN', 'CLOSED'] },
        windowStart: { gt: now },
      });
    else if (q.status === 'OPEN')
      Object.assign(where, {
        status: { in: ['SCHEDULED', 'OPEN', 'CLOSED'] },
        windowStart: { lte: now },
        windowEnd: { gt: now },
      });
    else if (q.status === 'CLOSED')
      Object.assign(where, {
        status: { in: ['SCHEDULED', 'OPEN', 'CLOSED'] },
        windowEnd: { lte: now },
      });
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.exam.findMany({
        where,
        orderBy: [{ windowStart: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { _count: { select: { questions: true, sections: true } } },
      }),
      this.prisma.exam.count({ where }),
    ]);
    return {
      items: rows.map((r) => this.toListItem(r)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async get(id: string): Promise<ExamDetailDto> {
    const e = await this.load(id);
    const d = this.toDetail(e, await this.topics.refs(e.sections.map((s) => s.topicId)));
    d.syncedToIntl = await this.sync.examSynced(id);
    return d;
  }

  /** Exams INTL already knows about may not change while the link is down (both sides must stay identical, CR6 §2). */
  private async assertLinkForEdit(e: { status: ExamStatus }): Promise<void> {
    if (e.status === 'DRAFT') return;
    if (!(await this.syncState.linkHealthy()))
      throw apiError(
        HttpStatus.CONFLICT,
        'LINK_DOWN',
        'The link to the international server is down. This exam is already shared with it, so it cannot be changed until the link is back (changes would make the two sides differ).',
      );
  }

  // ───────────── regional extensions (CR6 §4) ─────────────

  /**
   * Gives one region more time after an outage. The results release of every region moves to at least
   * the new latest end, so nobody can see scores while anyone is still taking the exam.
   */
  async setRegionOverride(
    id: string,
    input: RegionOverrideInput,
    actor: Actor,
  ): Promise<ExamDetailDto> {
    if (this.cfg.REGION !== 'IR')
      throw conflict(
        'Extensions are set on the main server (or with the signed ops command on INTL).',
      );
    const e = await this.load(id);
    if (e.status === 'DRAFT' || e.status === 'ARCHIVED')
      throw conflict('Only a published exam can be extended.');
    const current =
      e.regionOverrides.find((o) => o.region === input.region)?.windowEndOverride ?? e.windowEnd;
    if (input.windowEnd <= current)
      throw invalid('The new end must be later than the current one.', 'windowEnd');
    await this.prisma.$transaction(async (tx) => {
      await tx.examRegionOverride.upsert({
        where: { examId_region: { examId: id, region: input.region } },
        create: {
          examId: id,
          region: input.region,
          windowEndOverride: input.windowEnd,
          reason: input.reason,
          createdById: actor.auth.userId,
        },
        update: {
          windowEndOverride: input.windowEnd,
          reason: input.reason,
          createdById: actor.auth.userId,
        },
      });
      const latest = [
        e.windowEnd,
        ...e.regionOverrides
          .filter((o) => o.region !== input.region)
          .map((o) => o.windowEndOverride),
        input.windowEnd,
      ].reduce((a, b) => (a > b ? a : b));
      let moved: string | null = null;
      if (
        e.resultsRelease === 'AT_SCHEDULED_TIME' &&
        (!e.resultsReleaseAt || e.resultsReleaseAt < latest)
      ) {
        await tx.exam.update({ where: { id }, data: { resultsReleaseAt: latest } });
        moved = latest.toISOString();
      }
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.region_override',
          entity: 'exam',
          entityId: id,
          diff: {
            region: input.region,
            windowEnd: input.windowEnd,
            reason: input.reason,
            resultsReleaseMovedTo: moved,
          },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async clearRegionOverride(
    id: string,
    region: 'IR' | 'INTL',
    actor: Actor,
  ): Promise<ExamDetailDto> {
    const e = await this.load(id);
    if (e.status === 'OPEN' || this.status(e) === 'OPEN')
      throw conflict('An extension cannot be removed while the exam is open.');
    await this.prisma.examRegionOverride.deleteMany({ where: { examId: id, region } });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'exam.region_override_clear',
      entity: 'exam',
      entityId: id,
      diff: { region },
      ip: actor.ip,
    });
    return this.get(id);
  }

  /** Extra minutes for one candidate whose attempt lives on this server (audited). */
  async grantExtraTime(
    attemptId: string,
    minutes: number,
    reason: string,
    actor: Actor,
  ): Promise<{ attemptId: string; extraMinutes: number }> {
    const a = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { id: true, region: true, submittedAt: true, extraMinutes: true },
    });
    if (!a) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Attempt not found.');
    if (a.region !== this.cfg.REGION)
      throw conflict('This attempt lives on the other server. Use the signed ops command there.');
    const extra = a.extraMinutes + minutes;
    // A finished attempt can be reopened only if the new deadline is still in the future.
    const updated = await this.prisma.attempt.update({
      where: { id: attemptId },
      data: {
        extraMinutes: extra,
        ...(a.submittedAt ? { submittedAt: null, submitReason: null } : {}),
      },
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'attempt.extra_time',
      entity: 'attempt',
      entityId: attemptId,
      diff: { minutes, total: extra, reason, reopened: a.submittedAt !== null },
      ip: actor.ip,
    });
    return { attemptId, extraMinutes: updated.extraMinutes };
  }

  // ───────────── create (A4: blank / template / copy / compose) ─────────────

  async create(input: ExamCreateInput, actor: Actor): Promise<ExamDetailDto> {
    const sched = this.defaultSchedule();
    const base = {
      kind: 'MAIN' as const,
      status: 'DRAFT' as const,
      durationMinutes: 100,
      scoreCorrect: IMAT_COEFFICIENTS.correct,
      scoreWrong: IMAT_COEFFICIENTS.wrong,
      scoreBlank: IMAT_COEFFICIENTS.blank,
      accessMode: 'OPT_OUT' as const,
      createdById: actor.auth.userId,
      ...sched,
    };

    const chosen = 'preset' in input ? getPreset(input.preset) : undefined;
    if (chosen?.makeupOnly) throw invalid('This preset is for make-up exams only.', 'preset');
    const presetData = chosen
      ? { presetCode: chosen.code, ...chosen.settings }
      : { presetCode: 'MCQ_NEGATIVE' as const };

    const id = await this.prisma.$transaction(async (tx) => {
      let detail: Record<string, unknown> = { mode: input.mode, preset: chosen?.code ?? null };
      let examId: string;
      if (input.mode === 'blank') {
        examId = (await tx.exam.create({ data: { ...base, ...presetData, title: input.title } }))
          .id;
      } else if (input.mode === 'template') {
        const t = await tx.examTemplate.findUnique({ where: { id: input.templateId } });
        if (!t) throw invalid('Unknown template.', 'templateId');
        const cfg = t.sections as unknown as Omit<ExamTemplateDto, 'id' | 'name'>;
        const subjects = await tx.subject.findMany({
          where: {
            code: { in: cfg.sections.flatMap((s) => (s.subjectCode ? [s.subjectCode] : [])) },
          },
        });
        const byCode = new Map(subjects.map((s) => [s.code, s.id]));
        examId = (
          await tx.exam.create({
            data: {
              ...base,
              ...presetData,
              title: input.title,
              durationMinutes: cfg.durationMinutes,
              // The template's scoring wins over the preset's (an IMAT template stays IMAT).
              scoreCorrect: cfg.scoring.correct,
              scoreWrong: cfg.scoring.wrong,
              scoreBlank: cfg.scoring.blank,
            },
          })
        ).id;
        await this.copySections(
          tx,
          examId,
          cfg.sections.map((s) => ({
            // A template section may name no topic (free-titled) or a code that no longer exists.
            topicId: (s.subjectCode && byCode.get(s.subjectCode)) || null,
            title: s.title,
            questions: [],
          })),
        );
        detail = { ...detail, templateId: t.id };
      } else if (input.mode === 'copy') {
        const src = await tx.exam.findFirst({
          where: { id: input.sourceExamId, deletedAt: null },
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: { questions: { orderBy: { sortOrder: 'asc' } } },
            },
            accessRules: true,
          },
        });
        if (!src) throw invalid('Unknown source exam.', 'sourceExamId');
        examId = (
          await tx.exam.create({
            data: {
              ...base,
              title: input.title ?? `Copy of ${src.title}`,
              description: src.description,
              durationMinutes: src.durationMinutes,
              displayTz: src.displayTz,
              scoreCorrect: src.scoreCorrect,
              scoreWrong: src.scoreWrong,
              scoreBlank: src.scoreBlank,
              graceSeconds: src.graceSeconds,
              accessMode: src.accessMode,
              rankingPolicy: src.rankingPolicy,
              autoMakeup: src.kind === 'MAIN' ? src.autoMakeup : false,
              // Release rules travel with a copied main exam (a copied make-up becomes a normal main exam).
              ...(src.kind === 'MAIN'
                ? {
                    presetCode: src.presetCode,
                    resultsRelease: src.resultsRelease,
                    answerKeyRelease: src.answerKeyRelease,
                    rankingEnabled: src.rankingEnabled,
                    navigation: src.navigation,
                    shuffleQuestions: src.shuffleQuestions,
                    shuffleOptions: src.shuffleOptions,
                  }
                : {}),
            },
          })
        ).id;
        await this.copySections(tx, examId, src.sections);
        if (src.accessRules.length) {
          await tx.examAccessRule.createMany({
            data: src.accessRules.map((r) => ({ examId, tagId: r.tagId, userId: r.userId })),
          });
        }
        detail = { ...detail, sourceExamId: src.id };
      } else {
        const sections = await tx.examSection.findMany({
          where: { id: { in: input.sectionIds }, exam: { deletedAt: null } },
          include: { questions: { orderBy: { sortOrder: 'asc' } } },
        });
        if (sections.length !== new Set(input.sectionIds).size)
          throw invalid('Unknown section.', 'sectionIds');
        const byId = new Map(sections.map((s) => [s.id, s]));
        examId = (await tx.exam.create({ data: { ...base, ...presetData, title: input.title } }))
          .id;
        const r = await this.copySections(
          tx,
          examId,
          input.sectionIds.map((sid) => byId.get(sid)!),
        );
        detail = {
          ...detail,
          sectionIds: input.sectionIds,
          skippedDuplicates: r.skippedDuplicates,
        };
      }
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.create',
          entity: 'exam',
          entityId: examId,
          diff: detail,
          ip: actor.ip,
        },
        tx,
      );
      return examId;
    });
    return this.get(id);
  }

  // ───────────── settings (A6, A7, C3) ─────────────

  async updateSettings(id: string, input: ExamSettingsInput, actor: Actor): Promise<ExamDetailDto> {
    const e = await this.load(id);
    await this.assertLinkForEdit(e);
    const status = this.status(e);
    if (status === 'ARCHIVED') throw conflict('Archived exams cannot be changed.');
    const ed = editability(status, e._count.attempts);
    const keys = Object.keys(input).filter(
      (k) => (input as Record<string, unknown>)[k] !== undefined,
    );
    if (!ed.schedule) {
      const locked = keys.filter((k) => !LATE_EDITABLE.has(k));
      if (locked.length)
        throw conflict(
          `The exam window has opened; these settings are locked: ${locked.join(', ')}.`,
        );
      if (input.windowEnd && input.windowEnd < e.windowEnd)
        throw conflict('Once open, the window can only be extended.');
      if (input.windowEnd && status !== 'OPEN')
        throw conflict('The window has ended and cannot be changed.');
    }
    const next = {
      windowStart: input.windowStart ?? e.windowStart,
      windowEnd: input.windowEnd ?? e.windowEnd,
      resultsReleaseAt:
        input.resultsReleaseAt === undefined ? e.resultsReleaseAt : input.resultsReleaseAt,
    };
    if (next.windowEnd <= next.windowStart)
      throw invalid('The window must end after it starts.', 'windowEnd');
    const mode = {
      resultsRelease: input.resultsRelease ?? e.resultsRelease,
      rankingEnabled: input.rankingEnabled ?? e.rankingEnabled,
    };
    const modeIssue = validateModeSettings(mode);
    if (modeIssue) throw invalid(modeIssue, 'rankingEnabled');
    if (
      mode.resultsRelease === 'AT_SCHEDULED_TIME' &&
      next.resultsReleaseAt &&
      next.resultsReleaseAt < next.windowEnd
    ) {
      throw invalid('Results cannot be released before the window ends.', 'resultsReleaseAt');
    }
    if (mode.resultsRelease === 'INSTANT_AFTER_SUBMIT' && input.resultsReleaseAt) {
      throw invalid('With instant results there is no release time.', 'resultsReleaseAt');
    }
    if (input.presetCode && getPreset(input.presetCode)?.makeupOnly && e.kind !== 'MAKEUP') {
      throw invalid('This preset is for make-up exams only.', 'presetCode');
    }
    if (e.kind === 'MAKEUP' && (input.autoMakeup || input.makeupUntil))
      throw invalid('A make-up exam cannot have its own make-up.');

    const data: Prisma.ExamUpdateInput = {};
    for (const k of keys)
      (data as Record<string, unknown>)[k] = (input as Record<string, unknown>)[k];
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id }, data });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.settings',
          entity: 'exam',
          entityId: id,
          diff: input,
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  // ───────────── structure (sections & order) ─────────────

  async updateStructure(
    id: string,
    input: ExamStructureInput,
    actor: Actor,
  ): Promise<ExamDetailDto> {
    const e = await this.load(id);
    await this.assertLinkForEdit(e);
    if (!editability(this.status(e), e._count.attempts).structure) {
      throw conflict('Questions can only be changed before the exam window opens.');
    }
    const all = input.sections.flatMap((s) => s.questionVersionIds);
    if (new Set(all).size !== all.length)
      throw invalid('The same question appears twice in this exam.', 'sections');
    const versions = await this.prisma.questionVersion.count({ where: { id: { in: all } } });
    if (versions !== all.length) throw invalid('One or more questions do not exist.', 'sections');
    // Archived questions stay in exams that already use them, but cannot be added to an exam.
    const already = new Set(
      e.sections.flatMap((s) => s.questions.map((q) => q.questionVersion.id)),
    );
    const archived = await this.prisma.questionVersion.count({
      where: {
        id: { in: all.filter((v) => !already.has(v)) },
        question: { status: 'ARCHIVED' },
      },
    });
    if (archived > 0)
      throw invalid(
        'An archived question cannot be added to an exam. Restore it first.',
        'sections',
      );
    const topicIds = [...new Set(input.sections.flatMap((s) => (s.topicId ? [s.topicId] : [])))];
    const known = await this.prisma.topic.findMany({
      where: { id: { in: topicIds } },
      select: { id: true, archivedAt: true },
    });
    if (known.length !== topicIds.length) throw invalid('Unknown topic.', 'sections');
    // Archived topics stay on sections that already use them, but cannot be picked for new ones.
    const usedBefore = new Set(e.sections.map((s) => s.topicId));
    if (known.some((t) => t.archivedAt && !usedBefore.has(t.id)))
      throw invalid('An archived topic cannot be used for a section.', 'sections');
    const own = new Set(e.sections.map((s) => s.id));
    for (const s of input.sections)
      if (s.id && !own.has(s.id)) throw invalid('Unknown section.', 'sections');

    await this.prisma.$transaction(async (tx) => {
      const keep = input.sections.filter((s) => s.id).map((s) => s.id!);
      await tx.examQuestion.deleteMany({ where: { examId: id } });
      await tx.examSection.deleteMany({ where: { examId: id, id: { notIn: keep } } });
      for (const [i, s] of input.sections.entries()) {
        const sec = s.id
          ? await tx.examSection.update({
              where: { id: s.id },
              data: { topicId: s.topicId, title: s.title, weight: s.weight, sortOrder: i },
            })
          : await tx.examSection.create({
              data: {
                examId: id,
                topicId: s.topicId,
                title: s.title,
                weight: s.weight,
                sortOrder: i,
              },
            });
        if (s.questionVersionIds.length) {
          await tx.examQuestion.createMany({
            data: s.questionVersionIds.map((qv, j) => ({
              examId: id,
              sectionId: sec.id,
              questionVersionId: qv,
              sortOrder: j,
            })),
          });
        }
      }
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.structure',
          entity: 'exam',
          entityId: id,
          diff: {
            sections: input.sections.map((s) => ({
              title: s.title,
              questions: s.questionVersionIds.length,
            })),
          },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  // ───────────── access (A2) ─────────────

  private listedWhere(tagIds: string[], userIds: string[]): Prisma.UserWhereInput {
    return { OR: [{ id: { in: userIds } }, { tags: { some: { tagId: { in: tagIds } } } }] };
  }

  /** Live "who can access" count for the given (possibly unsaved) rules. */
  async preview(id: string, input: ExamAccessInput): Promise<AccessPreviewDto> {
    const e = await this.prisma.exam.findFirst({
      where: { id, deletedAt: null },
      select: { kind: true, parentExamId: true },
    });
    if (!e) throw notFound();
    const listed = this.listedWhere(input.tagIds, input.userIds);
    const where: Prisma.UserWhereInput = {
      role: 'CANDIDATE',
      status: 'ACTIVE',
      deletedAt: null,
      ...(input.mode === 'OPT_IN' ? listed : { NOT: listed }),
      ...(e.kind === 'MAKEUP' && e.parentExamId
        ? { attempts: { none: { examId: e.parentExamId } } }
        : {}),
    };
    const [groups, sample] = await this.prisma.$transaction([
      this.prisma.user.groupBy({
        by: ['homeRegion'],
        where,
        _count: { _all: true },
        orderBy: { homeRegion: 'asc' },
      }),
      this.prisma.user.findMany({
        where,
        take: 12,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        select: { id: true, username: true, firstName: true, lastName: true, homeRegion: true },
      }),
    ]);
    const byRegion = { IR: 0, INTL: 0 };
    for (const g of groups) byRegion[g.homeRegion] = (g._count as { _all: number })._all;
    return { eligible: byRegion.IR + byRegion.INTL, byRegion, sample };
  }

  async updateAccess(id: string, input: ExamAccessInput, actor: Actor): Promise<ExamDetailDto> {
    const e = await this.load(id);
    if (!editability(this.status(e), e._count.attempts).access)
      throw conflict('Access rules are locked once the window opens.');
    const tagIds = [...new Set(input.tagIds)];
    const userIds = [...new Set(input.userIds)];
    if ((await this.prisma.tag.count({ where: { id: { in: tagIds } } })) !== tagIds.length)
      throw invalid('Unknown tag.', 'tagIds');
    const users = await this.prisma.user.count({
      where: { id: { in: userIds }, role: 'CANDIDATE', deletedAt: null },
    });
    if (users !== userIds.length)
      throw invalid('Access rules can only list candidates.', 'userIds');

    const apply = async (tx: Tx, examId: string) => {
      await tx.exam.update({ where: { id: examId }, data: { accessMode: input.mode } });
      await tx.examAccessRule.deleteMany({ where: { examId } });
      await tx.examAccessRule.createMany({
        data: [
          ...tagIds.map((tagId) => ({ examId, tagId })),
          ...userIds.map((userId) => ({ examId, userId })),
        ],
      });
    };
    await this.prisma.$transaction(async (tx) => {
      await apply(tx, id);
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.access',
          entity: 'exam',
          entityId: id,
          diff: { mode: input.mode, tagIds, userIds },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  // ───────────── lifecycle ─────────────

  async publish(id: string, actor: Actor): Promise<ExamDetailDto> {
    const e = await this.load(id);
    if (e.status !== 'DRAFT') throw conflict('Only draft exams can be published.');
    const issues = this.publishIssues(e);
    // Imported questions that never got a real answer key hold a placeholder: such an exam must not go live.
    const noKey = await this.prisma.questionTag.count({
      where: {
        tag: 'no-answer-key',
        question: { versions: { some: { examQuestions: { some: { examId: id } } } } },
      },
    });
    if (noKey > 0)
      issues.push(
        `${noKey} question(s) still have no answer key (tag "no-answer-key"). Add the answer key before publishing.`,
      );
    if (issues.length)
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, issues[0]!, {
        issues: issues.map((message) => ({ path: 'publish', message })),
      });

    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id }, data: { status: 'SCHEDULED' } });
      let makeupId: string | null = null;
      // A7: automatic make-up — same questions & rules, window from main end until `makeup_until`.
      if (e.kind === 'MAIN' && e.autoMakeup && e.makeups.length === 0) {
        makeupId = await this.createMakeup(tx, e, {
          title: `${e.title} — Make-up`,
          windowStart: e.windowEnd,
          windowEnd: e.makeupUntil!,
          status: 'SCHEDULED',
          userId: actor.auth.userId,
        });
      }
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.publish',
          entity: 'exam',
          entityId: id,
          diff: { makeupId },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async unpublish(id: string, actor: Actor): Promise<ExamDetailDto> {
    const e = await this.load(id);
    if (this.status(e) !== 'SCHEDULED')
      throw conflict('Only exams whose window has not opened can be moved back to draft.');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id }, data: { status: 'DRAFT' } });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.unpublish',
          entity: 'exam',
          entityId: id,
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async archive(id: string, actor: Actor): Promise<ExamDetailDto> {
    const e = await this.load(id);
    const s = this.status(e);
    if (s === 'DRAFT' || s === 'SCHEDULED' || s === 'OPEN')
      throw conflict('Only finished exams can be archived.');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id }, data: { status: 'ARCHIVED' } });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.archive',
          entity: 'exam',
          entityId: id,
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async remove(id: string, actor: Actor): Promise<{ ok: true }> {
    const e = await this.load(id);
    if (e.status !== 'DRAFT')
      throw conflict('Only draft exams can be deleted. Archive finished exams instead.');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.delete',
          entity: 'exam',
          entityId: id,
          ip: actor.ip,
        },
        tx,
      );
    });
    return { ok: true };
  }

  private async createMakeup(
    tx: Tx,
    main: ExamDetailRow,
    o: {
      title: string;
      windowStart: Date;
      windowEnd: Date;
      status: 'DRAFT' | 'SCHEDULED';
      userId: string;
    },
  ): Promise<string> {
    const m = await tx.exam.create({
      data: {
        title: o.title,
        description: main.description,
        kind: 'MAKEUP',
        parentExamId: main.id,
        status: o.status,
        windowStart: o.windowStart,
        windowEnd: o.windowEnd,
        durationMinutes: main.durationMinutes,
        displayTz: main.displayTz,
        resultsReleaseAt: null, // make-up: report card right after each attempt
        presetCode: 'MAKEUP',
        resultsRelease: 'INSTANT_AFTER_SUBMIT',
        answerKeyRelease: main.answerKeyRelease,
        rankingEnabled: false,
        excludeParentParticipants: true,
        navigation: main.navigation,
        scoreCorrect: main.scoreCorrect,
        scoreWrong: main.scoreWrong,
        scoreBlank: main.scoreBlank,
        graceSeconds: main.graceSeconds,
        accessMode: main.accessMode,
        rankingPolicy: main.rankingPolicy,
        createdById: o.userId,
      },
    });
    await this.copySections(
      tx,
      m.id,
      main.sections.map((s) => ({
        topicId: s.topicId,
        title: s.title,
        questions: s.questions,
      })),
    );
    if (main.accessRules.length) {
      await tx.examAccessRule.createMany({
        data: main.accessRules.map((r) => ({ examId: m.id, tagId: r.tagId, userId: r.userId })),
      });
    }
    return m.id;
  }

  /** Manual make-up (A7): a draft copy of the main exam the admin reviews and publishes. */
  async createManualMakeup(
    id: string,
    input: { title?: string; windowStart: Date; windowEnd: Date },
    actor: Actor,
  ): Promise<ExamDetailDto> {
    const main = await this.load(id);
    if (main.kind !== 'MAIN') throw invalid('Make-ups can only be created for a main exam.');
    if (input.windowEnd <= input.windowStart)
      throw invalid('The window must end after it starts.', 'windowEnd');
    const makeupId = await this.prisma.$transaction(async (tx) => {
      const mid = await this.createMakeup(tx, main, {
        title: input.title ?? `${main.title} — Make-up`,
        windowStart: input.windowStart,
        windowEnd: input.windowEnd,
        status: 'DRAFT',
        userId: actor.auth.userId,
      });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'exam.makeup_create',
          entity: 'exam',
          entityId: mid,
          diff: { parentExamId: id },
          ip: actor.ip,
        },
        tx,
      );
      return mid;
    });
    return this.get(makeupId);
  }

  /** Materializes time-derived states (also computed on read, so this is bookkeeping only). */
  async lifecycleTick(now = new Date()): Promise<{ opened: number; closed: number }> {
    const closed = await this.prisma.exam.updateMany({
      where: { deletedAt: null, status: { in: ['SCHEDULED', 'OPEN'] }, windowEnd: { lte: now } },
      data: { status: 'CLOSED' },
    });
    const opened = await this.prisma.exam.updateMany({
      where: {
        deletedAt: null,
        status: 'SCHEDULED',
        windowStart: { lte: now },
        windowEnd: { gt: now },
      },
      data: { status: 'OPEN' },
    });
    return { opened: opened.count, closed: closed.count };
  }
}
