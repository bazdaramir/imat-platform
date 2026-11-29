import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { mediaIds, type ContentDoc } from '@imat/content';
import {
  ATTEMPT_ERROR_CODES,
  attemptDeadline,
  effectiveDeadline,
  ErrorCodes,
  type AnswerInput,
  type AttemptAnswerDto,
  type AttemptStartDto,
  type AttemptStateDto,
  type ExamRoomContentDto,
  type SaveAnswerResultDto,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisConnections } from '../redis/redis.module';
import { Queues } from '../queue/queue.module';
import { CandidateExamsService } from '../exams/candidate-exams.service';
import { apiError } from '../common/http';

/** Exam content is identical for every candidate, so it is cached once per exam (CR5). */
const CONTENT_TTL_S = 15 * 60;
const MEMORY_TTL_MS = 60_000;
const META_CACHE_MAX = 20_000;
/** Image links stay valid a little past the deadline so the last answers still render. */
const MEDIA_SLACK_S = 600;

interface ExamIndex {
  content: ExamRoomContentDto;
  /** exam_question id → allowed option ids */
  options: Map<string, Set<string>>;
  media: Set<string>;
}

const attemptSelect = {
  id: true,
  examId: true,
  userId: true,
  startedAt: true,
  deadlineAt: true,
  extraMinutes: true,
  submittedAt: true,
  submitReason: true,
  exam: { select: { graceSeconds: true, contentRev: true } },
} satisfies Prisma.AttemptSelect;
type AttemptRow = Prisma.AttemptGetPayload<{ select: typeof attemptSelect }>;

@Injectable()
export class AttemptsService {
  private readonly log = new Logger(AttemptsService.name);
  private readonly memory = new Map<string, { at: number; rev: number; index: ExamIndex }>();
  /** attemptId → owner/exam, so a save needs no lookup before the single upsert. */
  private readonly meta = new Map<string, { userId: string; examId: string }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    private readonly candidateExams: CandidateExamsService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  // ───────────── signed media access (bound to the session's user + attempt) ─────────────

  private sign(userId: string, attemptId: string, exp: number): string {
    return createHmac('sha256', this.cfg.SIGNING_SECRET)
      .update(`media:${userId}:${attemptId}:${exp}`)
      .digest('base64url');
  }

  /** Public wrapper: review links (Stage 5) are signed the same way. */
  signMedia(userId: string, attemptId: string, exp: number): string {
    return this.sign(userId, attemptId, exp);
  }

  /** Is the link well-formed, unexpired and signed for this user? Returns its attempt id. */
  signatureValid(userId: string, q: { a?: string; e?: string; s?: string }): string | null {
    const exp = Number(q.e);
    if (!q.a || !q.s || !Number.isFinite(exp) || exp < Date.now() / 1000) return null;
    const want = Buffer.from(this.sign(userId, q.a, exp));
    const got = Buffer.from(q.s);
    return want.length === got.length && timingSafeEqual(want, got) ? q.a : null;
  }

  async authorizeMedia(
    userId: string,
    mediaId: string,
    q: { a?: string; e?: string; s?: string },
  ): Promise<boolean> {
    const exp = Number(q.e);
    if (!q.a || !q.s || !Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    const want = Buffer.from(this.sign(userId, q.a, exp));
    const got = Buffer.from(q.s);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    const meta = await this.attemptMeta(q.a);
    if (!meta || meta.userId !== userId) return false;
    return (await this.examIndex(meta.examId)).media.has(mediaId);
  }

  // ───────────── exam content (cached) ─────────────

  /** `minRev`: the exam's current content revision when the caller knows it, so a correction is picked up at once. */
  private async examIndex(examId: string, minRev?: number): Promise<ExamIndex> {
    const hit = this.memory.get(examId);
    if (hit && Date.now() - hit.at < MEMORY_TTL_MS && (minRev === undefined || hit.rev >= minRev))
      return hit.index;

    const rev =
      minRev ??
      (
        await this.prisma.exam.findUniqueOrThrow({
          where: { id: examId },
          select: { contentRev: true },
        })
      ).contentRev;
    const key = `examroom:${examId}:${rev}`;
    const cached = await this.redis.main.get(key);
    let content: ExamRoomContentDto | null = cached
      ? (JSON.parse(cached) as ExamRoomContentDto)
      : null;
    const optionSets = new Map<string, Set<string>>();
    const media = new Set<string>();

    if (!content) {
      const e = await this.prisma.exam.findUniqueOrThrow({
        where: { id: examId },
        select: {
          title: true,
          durationMinutes: true,
          navigation: true,
          shuffleQuestions: true,
          shuffleOptions: true,
          sections: {
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              title: true,
              questions: {
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                select: { id: true, questionVersion: { select: { stem: true, options: true } } },
              },
            },
          },
        },
      });
      let n = 0;
      content = {
        title: e.title,
        durationMinutes: e.durationMinutes,
        navigation: e.navigation,
        shuffleQuestions: e.shuffleQuestions,
        shuffleOptions: e.shuffleOptions,
        questionCount: 0,
        sections: e.sections.map((s) => ({
          id: s.id,
          title: s.title,
          questions: s.questions.map((q) => ({
            id: q.id,
            number: ++n,
            stem: q.questionVersion.stem,
            // The correct option id is deliberately NOT selected (§3.4).
            options: (q.questionVersion.options as { id: string; body: unknown }[]).map((o) => ({
              id: o.id,
              body: o.body,
            })),
          })),
        })),
      };
      content.questionCount = n;
      await this.redis.main.set(key, JSON.stringify(content), 'EX', CONTENT_TTL_S);
    }
    for (const s of content.sections)
      for (const q of s.questions) {
        optionSets.set(q.id, new Set(q.options.map((o) => o.id)));
        for (const id of mediaIds(q.stem as ContentDoc)) media.add(id);
        for (const o of q.options) for (const id of mediaIds(o.body as ContentDoc)) media.add(id);
      }
    const index: ExamIndex = { content, options: optionSets, media };
    this.memory.set(examId, { at: Date.now(), rev, index });
    return index;
  }

  private async attemptMeta(attemptId: string): Promise<{ userId: string; examId: string } | null> {
    const hit = this.meta.get(attemptId);
    if (hit) return hit;
    const a = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { userId: true, examId: true },
    });
    if (!a) return null;
    if (this.meta.size >= META_CACHE_MAX) this.meta.clear();
    this.meta.set(attemptId, a);
    return a;
  }

  // ───────────── helpers ─────────────

  private deadlineOf(a: AttemptRow): Date {
    return effectiveDeadline(a.deadlineAt, a.extraMinutes);
  }

  private async answersOf(attemptId: string): Promise<AttemptAnswerDto[]> {
    const rows = await this.prisma.attemptAnswer.findMany({
      where: { attemptId },
      select: { examQuestionId: true, optionId: true, flagged: true, clientSeq: true },
    });
    return rows;
  }

  private toState(a: AttemptRow, answers: AttemptAnswerDto[], now = new Date()): AttemptStateDto {
    return {
      attemptId: a.id,
      examId: a.examId,
      serverNow: now.toISOString(),
      startedAt: a.startedAt.toISOString(),
      deadlineAt: this.deadlineOf(a).toISOString(),
      graceSeconds: a.exam.graceSeconds,
      contentRev: a.exam.contentRev,
      submittedAt: a.submittedAt?.toISOString() ?? null,
      submitReason: a.submitReason,
      answers,
    };
  }

  private async load(userId: string, attemptId: string): Promise<AttemptRow> {
    const a = await this.prisma.attempt.findFirst({
      where: { id: attemptId, userId },
      select: attemptSelect,
    });
    if (!a) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Attempt not found.');
    return a;
  }

  /** Lazy finalization: any read of an expired, unsubmitted attempt closes it (exactly once). */
  private async finalizeIfExpired(a: AttemptRow): Promise<AttemptRow> {
    if (a.submittedAt) return a;
    const limit = this.deadlineOf(a).getTime() + a.exam.graceSeconds * 1000;
    if (Date.now() <= limit) return a;
    await this.finalizeExpired(a.id);
    return this.load(a.userId, a.id);
  }

  /** Submits one expired attempt at its personal deadline. Returns true when this call did it. */
  async finalizeExpired(attemptId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "attempts" a
      SET "submitted_at" = LEAST(now(), a."deadline_at" + make_interval(mins => a."extra_minutes")),
          "submit_reason" = (CASE WHEN a."deadline_at" >= e."window_end"
                                  THEN 'WINDOW_CLOSED' ELSE 'TIMEOUT' END)::"SubmitReason",
          "updated_at" = now()
      FROM "exams" e
      WHERE e."id" = a."exam_id" AND a."id" = ${attemptId}::uuid AND a."submitted_at" IS NULL
        AND now() > a."deadline_at" + make_interval(mins => a."extra_minutes")
                  + make_interval(secs => e."grace_seconds")
      RETURNING a."id"`;
    return rows.length === 1;
  }

  /** Safety net for lost delayed jobs: closes every expired attempt. */
  async sweepExpired(): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "attempts" a
      SET "submitted_at" = LEAST(now(), a."deadline_at" + make_interval(mins => a."extra_minutes")),
          "submit_reason" = (CASE WHEN a."deadline_at" >= e."window_end"
                                  THEN 'WINDOW_CLOSED' ELSE 'TIMEOUT' END)::"SubmitReason",
          "updated_at" = now()
      FROM "exams" e
      WHERE e."id" = a."exam_id" AND a."submitted_at" IS NULL
        AND now() > a."deadline_at" + make_interval(mins => a."extra_minutes")
                  + make_interval(secs => e."grace_seconds")
      RETURNING a."id"`;
    return rows.length;
  }

  private async scheduleAutoSubmit(a: AttemptRow): Promise<void> {
    const at = this.deadlineOf(a).getTime() + a.exam.graceSeconds * 1000 + 250;
    await this.queues.attempts
      .add(
        'auto-submit',
        { attemptId: a.id },
        { jobId: a.id, delay: Math.max(0, at - Date.now()), removeOnComplete: true },
      )
      .catch((e: unknown) => this.log.warn(`auto-submit schedule failed: ${String(e)}`));
  }

  // ───────────── API ─────────────

  /** Start or resume. One response carries the whole exam, answers and the clock (CR5). */
  async start(userId: string, examId: string): Promise<AttemptStartDto> {
    let attempt = await this.prisma.attempt.findUnique({
      where: { examId_userId: { examId, userId } },
      select: attemptSelect,
    });
    if (!attempt) {
      const exam = await this.candidateExams.get(userId, examId); // 404 when not enabled
      if (!exam.canStart) {
        throw apiError(
          HttpStatus.CONFLICT,
          ATTEMPT_ERROR_CODES.NOT_OPEN,
          exam.reason === 'OTHER_REGION'
            ? 'This exam is taken on your home site.'
            : 'This exam is not open right now.',
          { reason: exam.reason, status: exam.status },
        );
      }
      const row = await this.prisma.exam.findUniqueOrThrow({
        where: { id: examId },
        select: {
          durationMinutes: true,
          windowEnd: true,
          regionOverrides: {
            where: { region: this.cfg.REGION },
            select: { windowEndOverride: true },
          },
        },
      });
      // CR6: a region that was given more time after an outage has a later end.
      const regionEnd = row.regionOverrides[0]?.windowEndOverride;
      const windowEnd = regionEnd && regionEnd > row.windowEnd ? regionEnd : row.windowEnd;
      const now = new Date();
      // UNIQUE(exam_id, user_id): a second tab/device racing us simply resumes the same attempt.
      const created = await this.prisma.attempt.createMany({
        data: [
          {
            examId,
            userId,
            region: this.cfg.REGION,
            startedAt: now,
            deadlineAt: attemptDeadline(now, row.durationMinutes, windowEnd),
          },
        ],
        skipDuplicates: true,
      });
      attempt = await this.prisma.attempt.findUniqueOrThrow({
        where: { examId_userId: { examId, userId } },
        select: attemptSelect,
      });
      if (created.count === 1) await this.scheduleAutoSubmit(attempt);
    }
    attempt = await this.finalizeIfExpired(attempt);
    this.meta.set(attempt.id, { userId, examId });
    const answers = await this.answersOf(attempt.id);
    const state = this.toState(attempt, answers);
    if (attempt.submittedAt) return { ...state, exam: null, media: null };
    const index = await this.examIndex(examId, attempt.exam.contentRev);
    const exp =
      Math.floor((this.deadlineOf(attempt).getTime() + attempt.exam.graceSeconds * 1000) / 1000) +
      MEDIA_SLACK_S;
    return {
      ...state,
      exam: index.content,
      media: { attempt: attempt.id, expires: exp, signature: this.sign(userId, attempt.id, exp) },
    };
  }

  /** Heartbeat / resume: answers + `serverNow`/`deadlineAt` only (cheap). */
  async state(userId: string, attemptId: string): Promise<AttemptStateDto> {
    const a = await this.finalizeIfExpired(await this.load(userId, attemptId));
    return this.toState(a, await this.answersOf(a.id));
  }

  /** Idempotent answer upsert; the highest `clientSeq` wins (§3.4). One SQL statement on the hot path. */
  async saveAnswer(
    userId: string,
    attemptId: string,
    examQuestionId: string,
    input: AnswerInput,
  ): Promise<SaveAnswerResultDto> {
    const meta = await this.attemptMeta(attemptId);
    if (!meta || meta.userId !== userId)
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Attempt not found.');
    let index = await this.examIndex(meta.examId);
    let allowed = index.options.get(examQuestionId);
    if (allowed && input.optionId && !allowed.has(input.optionId)) {
      // the question may have been corrected a moment ago (a new option): look at the current revision once
      const rev = await this.prisma.exam.findUniqueOrThrow({
        where: { id: meta.examId },
        select: { contentRev: true },
      });
      index = await this.examIndex(meta.examId, rev.contentRev);
      allowed = index.options.get(examQuestionId);
    }
    if (!allowed) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Question not found.');
    if (input.optionId && !allowed.has(input.optionId))
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'Unknown option for this question.',
      );

    const optionId = input.optionId;
    const rows = await this.prisma.$queryRaw<{ client_seq: number }[]>`
      INSERT INTO "attempt_answers"
        ("attempt_id", "exam_question_id", "option_id", "flagged", "client_seq",
         "answered_at", "server_updated_at", "created_at", "updated_at")
      SELECT a."id", ${examQuestionId}::uuid, ${optionId}::uuid, ${input.flagged}, ${input.clientSeq},
             CASE WHEN ${optionId}::uuid IS NULL THEN NULL ELSE now() END, now(), now(), now()
      FROM "attempts" a JOIN "exams" e ON e."id" = a."exam_id"
      WHERE a."id" = ${attemptId}::uuid AND a."user_id" = ${userId}::uuid AND a."submitted_at" IS NULL
        AND now() <= a."deadline_at" + make_interval(mins => a."extra_minutes")
                   + make_interval(secs => e."grace_seconds")
      ON CONFLICT ("attempt_id", "exam_question_id") DO UPDATE SET
        "option_id" = EXCLUDED."option_id", "flagged" = EXCLUDED."flagged",
        "client_seq" = EXCLUDED."client_seq", "answered_at" = EXCLUDED."answered_at",
        "server_updated_at" = now(), "updated_at" = now()
      WHERE "attempt_answers"."client_seq" < EXCLUDED."client_seq"
      RETURNING "client_seq"`;
    const now = new Date().toISOString();
    if (rows.length === 1) {
      return {
        applied: true,
        answer: { examQuestionId, optionId, flagged: input.flagged, clientSeq: input.clientSeq },
        serverNow: now,
      };
    }
    // Nothing written: either an older/duplicate clientSeq (fine) or the attempt is closed.
    const a = await this.finalizeIfExpired(await this.load(userId, attemptId));
    if (a.submittedAt || Date.now() > this.deadlineOf(a).getTime() + a.exam.graceSeconds * 1000) {
      throw apiError(
        HttpStatus.CONFLICT,
        ATTEMPT_ERROR_CODES.CLOSED,
        'This attempt is finished; the answer was not saved.',
        { state: this.toState(a, await this.answersOf(a.id)) },
      );
    }
    const cur = await this.prisma.attemptAnswer.findUnique({
      where: { attemptId_examQuestionId: { attemptId, examQuestionId } },
      select: { examQuestionId: true, optionId: true, flagged: true, clientSeq: true },
    });
    return { applied: false, answer: cur, serverNow: now };
  }

  /** Manual submit — exactly once; repeating it returns the same final state. */
  async submit(userId: string, attemptId: string): Promise<AttemptStateDto> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "attempts" a
      SET "submitted_at" = now(), "submit_reason" = 'MANUAL', "updated_at" = now()
      FROM "exams" e
      WHERE e."id" = a."exam_id" AND a."id" = ${attemptId}::uuid AND a."user_id" = ${userId}::uuid
        AND a."submitted_at" IS NULL
        AND now() <= a."deadline_at" + make_interval(mins => a."extra_minutes")
                   + make_interval(secs => e."grace_seconds")
      RETURNING a."id"`;
    void rows;
    const a = await this.finalizeIfExpired(await this.load(userId, attemptId));
    const state = this.toState(a, await this.answersOf(a.id));
    if (!a.submittedAt)
      throw apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, 'Could not submit the attempt.');
    await this.queues.attempts.remove(attemptId).catch(() => undefined);
    return state;
  }
}
