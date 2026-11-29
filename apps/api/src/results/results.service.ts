import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ErrorCodes,
  RESULTS_ERROR_CODES,
  rankScores,
  releaseState,
  scoreAttempt,
  imatScore,
  type AdminResultsDto,
  type AdminResultsQuery,
  type AdminUserResultDto,
  type ArchiveItemDto,
  type AttemptScore,
  type ReleaseExam,
  type ReportCardDto,
  type ResultListItemDto,
  type ReviewDto,
  type AdminAnswerSheetDto,
  type ScorableQuestion,
  type SectionResultDto,
  type TopicGroupResultDto,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RedisConnections } from '../redis/redis.module';
import { apiError } from '../common/http';
import { AttemptsService } from '../attempts/attempts.service';
import { ENV, Env } from '../config/env';
import { SyncStateService } from '../sync/sync-state.service';
import { TopicsService } from '../questions/topics.service';

const KEYS_TTL_MS = 60_000;
const AGG_TTL_S = 60;
const SCORE_CHUNK = 100;

interface ExamKeys {
  id: string;
  title: string;
  windowStart: Date;
  rankingPolicy: 'PUBLISH_ON_TIME_MERGE_LATER' | 'WAIT_FOR_ALL_REGIONS';
  release: ReleaseExam;
  coeffs: { correct: number; wrong: number; blank: number };
  sections: { id: string; title: string; weight: number; topicId: string | null }[];
  questions: (ScorableQuestion & { number: number; sectionTitle: string })[];
}

const RELEASE_SELECT = {
  resultsRelease: true,
  answerKeyRelease: true,
  rankingEnabled: true,
  resultsReleaseAt: true,
  resultsPublishedAt: true,
  windowEnd: true,
  regionOverrides: { select: { windowEndOverride: true } },
} as const;
const toRelease = (e: Prisma.ExamGetPayload<{ select: typeof RELEASE_SELECT }>): ReleaseExam => ({
  resultsRelease: e.resultsRelease,
  answerKeyRelease: e.answerKeyRelease,
  rankingEnabled: e.rankingEnabled,
  resultsReleaseAt: e.resultsReleaseAt,
  resultsPublishedAt: e.resultsPublishedAt,
  // The answer key opens when the LAST region has finished.
  windowEnd: e.regionOverrides.reduce(
    (m, o) => (o.windowEndOverride > m ? o.windowEndOverride : m),
    e.windowEnd,
  ),
});
const toNum = (d: Prisma.Decimal | number | null | undefined): number => Number(d ?? 0);
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/** A score as a percentage of the best possible, never below 0. */
const pctOf = (score: number | null, max: number): number | null =>
  score === null || max <= 0 ? null : Math.max(0, Math.round((score / max) * 10_000) / 100);

@Injectable()
export class ResultsService {
  private readonly log = new Logger(ResultsService.name);
  private readonly keysCache = new Map<string, { at: number; rev: number; keys: ExamKeys }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly redis: RedisConnections,
    private readonly attempts: AttemptsService,
    private readonly syncState: SyncStateService,
    private readonly topics: TopicsService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  // ───────────── exam keys (correct options, sections, release rules) ─────────────

  /** Sections, questions and coefficients are cached; release fields are always read fresh. */
  async examKeys(examId: string): Promise<ExamKeys> {
    const rev = (
      await this.prisma.exam.findUniqueOrThrow({
        where: { id: examId },
        select: { contentRev: true },
      })
    ).contentRev;
    const cachedKeys = this.keysCache.get(examId);
    const hit = cachedKeys && cachedKeys.rev === rev ? cachedKeys : undefined;
    if (hit && Date.now() - hit.at < KEYS_TTL_MS) {
      const r = await this.prisma.exam.findUniqueOrThrow({
        where: { id: examId },
        select: RELEASE_SELECT,
      });
      return { ...hit.keys, release: toRelease(r) };
    }
    const e = await this.prisma.exam.findUniqueOrThrow({
      where: { id: examId },
      select: {
        id: true,
        title: true,
        windowStart: true,
        windowEnd: true,
        rankingPolicy: true,
        resultsRelease: true,
        answerKeyRelease: true,
        rankingEnabled: true,
        resultsReleaseAt: true,
        resultsPublishedAt: true,
        scoreCorrect: true,
        scoreWrong: true,
        scoreBlank: true,
        sections: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            title: true,
            weight: true,
            topicId: true,
            questions: {
              orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
              select: { id: true, questionVersion: { select: { correctOptionId: true } } },
            },
          },
        },
      },
    });
    let n = 0;
    const questions = e.sections.flatMap((s) =>
      s.questions.map((q) => ({
        id: q.id,
        sectionId: s.id,
        correctOptionId: q.questionVersion.correctOptionId,
        number: ++n,
        sectionTitle: s.title,
      })),
    );
    const keys: ExamKeys = {
      id: e.id,
      title: e.title,
      windowStart: e.windowStart,
      rankingPolicy: e.rankingPolicy,
      release: toRelease(
        await this.prisma.exam.findUniqueOrThrow({ where: { id: examId }, select: RELEASE_SELECT }),
      ),
      coeffs: {
        correct: toNum(e.scoreCorrect),
        wrong: toNum(e.scoreWrong),
        blank: toNum(e.scoreBlank),
      },
      sections: e.sections.map((s) => ({
        id: s.id,
        title: s.title,
        weight: toNum(s.weight),
        topicId: s.topicId,
      })),
      questions,
    };
    this.keysCache.set(examId, { at: Date.now(), rev, keys });
    return keys;
  }

  // ───────────── scoring ─────────────

  private computeFor(
    keys: ExamKeys,
    answers: { examQuestionId: string; optionId: string | null }[],
  ): AttemptScore {
    return scoreAttempt(
      keys.questions,
      keys.sections.map((s) => ({ id: s.id, weight: s.weight })),
      new Map(answers.map((a) => [a.examQuestionId, a.optionId])),
      keys.coeffs,
    );
  }

  private async persistScores(
    keys: ExamKeys,
    rows: { attemptId: string; score: AttemptScore }[],
  ): Promise<void> {
    if (!rows.length) return;
    await this.prisma.$transaction(async (tx) => {
      for (const { attemptId, score } of rows) {
        await tx.attempt.update({
          where: { id: attemptId },
          data: {
            score: score.score,
            correct: score.correct,
            wrong: score.wrong,
            blank: score.blank,
          },
        });
        for (const s of score.sections) {
          await tx.attemptSectionResult.upsert({
            where: { attemptId_sectionId: { attemptId, sectionId: s.sectionId } },
            create: {
              attemptId,
              sectionId: s.sectionId,
              correct: s.correct,
              wrong: s.wrong,
              blank: s.blank,
              score: s.score,
              percent: s.percent,
            },
            update: {
              correct: s.correct,
              wrong: s.wrong,
              blank: s.blank,
              score: s.score,
              percent: s.percent,
            },
          });
        }
      }
    });
    void keys;
  }

  /** Scores one submitted attempt (idempotent; a no-op when already scored or not submitted). */
  async scoreOne(attemptId: string): Promise<AttemptScore | null> {
    const a = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        examId: true,
        submittedAt: true,
        score: true,
        answers: { select: { examQuestionId: true, optionId: true } },
      },
    });
    if (!a || !a.submittedAt || a.score !== null) return null;
    const keys = await this.examKeys(a.examId);
    const score = this.computeFor(keys, a.answers);
    await this.persistScores(keys, [{ attemptId, score }]);
    return score;
  }

  /** Scores every submitted, not yet scored attempt of an exam. Returns how many it scored. */
  async scoreExam(examId: string): Promise<number> {
    const keys = await this.examKeys(examId);
    let done = 0;
    for (;;) {
      const batch = await this.prisma.attempt.findMany({
        where: { examId, submittedAt: { not: null }, score: null },
        take: SCORE_CHUNK,
        select: { id: true, answers: { select: { examQuestionId: true, optionId: true } } },
      });
      if (!batch.length) break;
      await this.persistScores(
        keys,
        batch.map((b) => ({ attemptId: b.id, score: this.computeFor(keys, b.answers) })),
      );
      done += batch.length;
    }
    return done;
  }

  // ───────────── release: ranking and statistics ─────────────

  /**
   * Final scoring, ranking and statistics. Safe to call repeatedly and from several processes
   * (a Redis lock keeps one running); recomputing gives the same result.
   */
  async publishResults(
    examId: string,
    opts: { manual?: boolean; now?: Date; force?: boolean } = {},
  ): Promise<void> {
    // IR owns scoring-for-ranking and ranks; INTL receives them (docs §7).
    if (this.cfg.REGION !== 'IR') return;
    const now = opts.now ?? new Date();
    const lock = await this.redis.main.set(`lock:publish:${examId}`, '1', 'EX', 300, 'NX');
    if (!lock) return;
    try {
      await this.attempts.sweepExpired(); // nobody may still be "in progress" past their deadline
      await this.scoreExam(examId);
      this.keysCache.delete(examId);
      const keys = await this.examKeys(examId);
      const submitted = await this.prisma.attempt.findMany({
        where: { examId, submittedAt: { not: null }, score: { not: null } },
        select: { id: true, score: true },
      });
      const ranked =
        keys.release.rankingEnabled && keys.release.resultsRelease !== 'INSTANT_AFTER_SUBMIT';
      // Provisional while INTL attempts may still be on their way (a Super Admin can force "final").
      const end = await this.latestEnd(examId, keys.release.windowEnd);
      const complete = opts.force || (await this.syncState.intlComplete(end, now));
      const rankStatus = complete ? ('FINAL' as const) : ('PROVISIONAL' as const);
      await this.prisma.$transaction(async (tx) => {
        if (ranked) {
          const r = rankScores(submitted.map((s) => ({ id: s.id, score: toNum(s.score) })));
          await tx.examRanking.deleteMany({ where: { examId } });
          await tx.examRanking.createMany({
            data: r.map((x) => ({
              examId,
              attemptId: x.id,
              rank: x.rank,
              percentile: x.percentile,
              status: rankStatus,
            })),
          });
          await tx.examRankingRun.create({
            data: {
              examId,
              status: rankStatus,
              attemptsCount: submitted.length,
              intlWatermark: await this.syncState.pullCompleteAt(),
            },
          });
        }
        const scores = submitted.map((s) => toNum(s.score));
        const sectionAgg = await tx.attemptSectionResult.groupBy({
          by: ['sectionId'],
          where: { attempt: { examId, submittedAt: { not: null } } },
          _avg: { percent: true, score: true },
        });
        const stats = {
          participants: scores.length,
          avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
          maxScore: scores.length ? Math.max(...scores) : 0,
          perSection: sectionAgg.map((s) => ({
            sectionId: s.sectionId,
            avgPercent: toNum(s._avg.percent),
            avgScore: toNum(s._avg.score),
          })),
          computedAt: now,
        };
        await tx.examStats.upsert({
          where: { examId },
          create: { examId, ...stats },
          update: stats,
        });
        await tx.exam.update({
          where: { id: examId },
          data: {
            resultsPublishedAt: opts.manual ? now : (keys.release.resultsPublishedAt ?? now),
            ...(keys.release.resultsRelease === 'INSTANT_AFTER_SUBMIT'
              ? {}
              : { status: 'RESULTS_PUBLISHED' as const }),
          },
        });
      });
      this.keysCache.delete(examId);
      await this.redis.main.del(`examagg:${examId}`);
      this.log.log(`Results published for exam ${examId}: ${submitted.length} participants`);
    } finally {
      await this.redis.main.del(`lock:publish:${examId}`);
    }
  }

  /**
   * Scores every submitted attempt again with the exam's CURRENT answer key (after a correction), then, when results
   * are already out, rebuilds ranks, percentiles and statistics. Safe to press more than once.
   */
  async recalculate(
    examId: string,
    actor: { userId: string; ip: string },
  ): Promise<{ attempts: number; changed: number; republished: boolean }> {
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, deletedAt: null },
      select: { id: true, resultsPublishedAt: true, status: true },
    });
    if (!exam) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Exam not found.');
    await this.attempts.sweepExpired();
    const before = await this.prisma.attempt.findMany({
      where: { examId, submittedAt: { not: null } },
      select: { id: true, score: true },
    });
    this.keysCache.delete(examId);
    await this.prisma.attempt.updateMany({
      where: { examId, submittedAt: { not: null } },
      data: { score: null },
    });
    const attempts = await this.scoreExam(examId);
    const after = new Map(
      (
        await this.prisma.attempt.findMany({
          where: { examId, submittedAt: { not: null } },
          select: { id: true, score: true },
        })
      ).map((a) => [a.id, a.score]),
    );
    const changed = before.filter((b) => String(b.score) !== String(after.get(b.id))).length;
    await this.redis.main.del(`examagg:${examId}`);
    const republished = !!exam.resultsPublishedAt || exam.status === 'RESULTS_PUBLISHED';
    if (republished) {
      const last = await this.prisma.examRankingRun.findFirst({
        where: { examId },
        orderBy: { computedAt: 'desc' },
        select: { status: true },
      });
      await this.publishResults(examId, { force: last?.status === 'FINAL' });
    }
    await this.audit.log({
      actorId: actor.userId,
      action: 'exam.recalculate',
      entity: 'exam',
      entityId: examId,
      diff: { attempts, changed, republished },
      ip: actor.ip,
    });
    return { attempts, changed, republished };
  }

  /** The last moment anyone (in any region) may still be taking the exam. */
  async latestEnd(examId: string, windowEnd: Date): Promise<Date> {
    const o = await this.prisma.examRegionOverride.findMany({
      where: { examId },
      select: { windowEndOverride: true },
    });
    return o.reduce((m, x) => (x.windowEndOverride > m ? x.windowEndOverride : m), windowEnd);
  }

  /** Worker tick: publishes every scheduled exam whose release time has passed. */
  async publishDue(now = new Date()): Promise<number> {
    if (this.cfg.REGION !== 'IR') return 0;
    const cand = await this.prisma.exam.findMany({
      where: {
        deletedAt: null,
        resultsRelease: 'AT_SCHEDULED_TIME',
        resultsReleaseAt: { lte: now },
        resultsPublishedAt: null,
        status: { in: ['SCHEDULED', 'OPEN', 'CLOSED'] },
        windowEnd: { lte: now },
      },
      select: { id: true, windowEnd: true },
      take: 20,
    });
    let n = 0;
    for (const e of cand) {
      if ((await this.latestEnd(e.id, e.windowEnd)) > now) continue; // a region was given more time
      await this.publishResults(e.id, { now });
      n += 1;
    }
    return n;
  }

  /** Ranked exams need their ranking before the first candidate reads it. */
  private async ensureRanking(keys: ExamKeys, now: Date): Promise<void> {
    const r = keys.release;
    if (!r.rankingEnabled || r.resultsRelease === 'INSTANT_AFTER_SUBMIT') return;
    if (r.resultsPublishedAt || this.cfg.REGION !== 'IR') return;
    await this.publishResults(keys.id, { now });
  }

  // ───────────── aggregates (average / highest of all participants) ─────────────

  private async aggregate(examId: string) {
    const key = `examagg:${examId}`;
    const hit = await this.redis.main.get(key);
    if (hit)
      return JSON.parse(hit) as {
        n: number;
        avg: number | null;
        max: number | null;
        sections: Record<string, number>;
        min: number | null;
        sectionMax: Record<string, number>;
      };
    // Lowest score and the best section results come from the attempts this server holds.
    const spread = await this.prisma.attempt.aggregate({
      where: { examId, submittedAt: { not: null }, score: { not: null } },
      _min: { score: true },
    });
    const best = await this.prisma.attemptSectionResult.groupBy({
      by: ['sectionId'],
      where: { attempt: { examId, submittedAt: { not: null } } },
      _max: { percent: true },
    });
    const min = spread._min.score === null ? null : toNum(spread._min.score);
    const sectionMax = Object.fromEntries(
      best.map((x) => [x.sectionId, Math.round(toNum(x._max.percent) * 100) / 100]),
    );
    // A released, ranked exam: the statistics IR computed over BOTH regions (INTL only holds its own attempts).
    const stats = await this.prisma.examStats.findUnique({ where: { examId } });
    const ex = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { rankingEnabled: true, resultsRelease: true },
    });
    if (stats && ex?.rankingEnabled && ex.resultsRelease !== 'INSTANT_AFTER_SUBMIT') {
      const sec = (stats.perSection as { sectionId: string; avgPercent: number }[]) ?? [];
      const out = {
        n: stats.participants,
        avg: Math.round(toNum(stats.avgScore) * 100) / 100,
        max: toNum(stats.maxScore),
        min,
        sectionMax,
        sections: Object.fromEntries(
          sec.map((x) => [x.sectionId, Math.round(x.avgPercent * 100) / 100]),
        ),
      };
      await this.redis.main.set(key, JSON.stringify(out), 'EX', AGG_TTL_S);
      return out;
    }
    const a = await this.prisma.attempt.aggregate({
      where: { examId, submittedAt: { not: null }, score: { not: null } },
      _count: { _all: true },
      _avg: { score: true },
      _max: { score: true },
    });
    const secs = await this.prisma.attemptSectionResult.groupBy({
      by: ['sectionId'],
      where: { attempt: { examId, submittedAt: { not: null } } },
      _avg: { percent: true },
    });
    const out = {
      n: a._count._all,
      avg: a._avg.score === null ? null : Math.round(toNum(a._avg.score) * 100) / 100,
      max: a._max.score === null ? null : toNum(a._max.score),
      min,
      sectionMax,
      sections: Object.fromEntries(
        secs.map((s) => [s.sectionId, Math.round(toNum(s._avg.percent) * 100) / 100]),
      ),
    };
    await this.redis.main.set(key, JSON.stringify(out), 'EX', AGG_TTL_S);
    return out;
  }

  // ───────────── candidate API ─────────────

  private async myAttempt(userId: string, examId: string) {
    const a = await this.prisma.attempt.findUnique({
      where: { examId_userId: { examId, userId } },
      select: {
        id: true,
        examId: true,
        submittedAt: true,
        score: true,
        correct: true,
        wrong: true,
        blank: true,
      },
    });
    if (!a) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Result not found.');
    if (!a.submittedAt) {
      // An expired but unfinalized attempt becomes final on first read.
      await this.attempts.finalizeExpired(a.id);
      const again = await this.prisma.attempt.findUniqueOrThrow({
        where: { id: a.id },
        select: {
          id: true,
          examId: true,
          submittedAt: true,
          score: true,
          correct: true,
          wrong: true,
          blank: true,
        },
      });
      if (!again.submittedAt)
        throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Result not found.');
      return again;
    }
    return a;
  }

  private gate(keys: ExamKeys, submittedAt: Date | null, now: Date) {
    return releaseState(keys.release, { submittedAt }, now);
  }

  async reportCard(userId: string, examId: string, now = new Date()): Promise<ReportCardDto> {
    const a = await this.myAttempt(userId, examId);
    const keys = await this.examKeys(examId);
    const state = this.gate(keys, a.submittedAt, now);
    if (!state.results) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        RESULTS_ERROR_CODES.NOT_RELEASED,
        'Results are not released yet.',
        {
          releaseAt: iso(keys.release.resultsReleaseAt),
          mode: keys.release.resultsRelease,
        },
      );
    }
    return this.buildReportCard(a.id, keys, state.rank, state.answerKey, now);
  }

  /** Section results rolled up by the top-level topic of each section (CR-01 §4). */
  private async topicGroups(
    keys: ExamKeys,
    sections: SectionResultDto[],
  ): Promise<TopicGroupResultDto[]> {
    const refs = await this.topics.refs(keys.sections.map((s) => s.topicId));
    const bySection = new Map(sections.map((s) => [s.sectionId, s]));
    const groups = new Map<string, TopicGroupResultDto>();
    for (const sec of keys.sections) {
      const ref = sec.topicId ? refs.get(sec.topicId) : undefined;
      const r = bySection.get(sec.id);
      if (!ref || !r) continue;
      const g = groups.get(ref.rootId) ?? {
        topicId: ref.rootId,
        name: ref.breadcrumb[0] ?? ref.name,
        color: ref.color,
        correct: 0,
        wrong: 0,
        blank: 0,
        total: 0,
        score: 0,
        percent: 0,
      };
      g.correct += r.correct;
      g.wrong += r.wrong;
      g.blank += r.blank;
      g.total += r.total;
      g.score = Math.round((g.score + r.score) * 100) / 100;
      g.percent = g.total ? Math.round((g.correct / g.total) * 10_000) / 100 : 0;
      groups.set(ref.rootId, g);
    }
    return [...groups.values()];
  }

  private async buildReportCard(
    attemptId: string,
    keys: ExamKeys,
    showRank: boolean,
    answerKey: boolean,
    now: Date,
    ensure = true,
  ): Promise<ReportCardDto> {
    if (showRank && ensure) await this.ensureRanking(keys, now);
    await this.scoreOne(attemptId);
    const a = await this.prisma.attempt.findUniqueOrThrow({
      where: { id: attemptId },
      select: {
        submittedAt: true,
        score: true,
        correct: true,
        wrong: true,
        blank: true,
        sectionResults: true,
        rankings: { where: { examId: keys.id }, take: 1 },
      },
    });
    const agg = await this.aggregate(keys.id);
    const byId = new Map(a.sectionResults.map((s) => [s.sectionId, s]));
    const sections: SectionResultDto[] = keys.sections.map((s) => {
      const r = byId.get(s.id);
      const total = (r?.correct ?? 0) + (r?.wrong ?? 0) + (r?.blank ?? 0);
      return {
        sectionId: s.id,
        title: s.title,
        correct: r?.correct ?? 0,
        wrong: r?.wrong ?? 0,
        blank: r?.blank ?? 0,
        total,
        score: toNum(r?.score),
        percent: toNum(r?.percent),
        averagePercent: agg.sections[s.id] ?? null,
        highestPercent: agg.sectionMax?.[s.id] ?? null,
      };
    });
    const topics = await this.topicGroups(keys, sections);
    const total = (a.correct ?? 0) + (a.wrong ?? 0) + (a.blank ?? 0);
    const full = scoreAttempt(
      keys.questions,
      keys.sections.map((s) => ({ id: s.id, weight: s.weight })),
      new Map(),
      keys.coeffs,
    );
    const rk0 = showRank ? a.rankings[0] : undefined;
    // WAIT_FOR_ALL_REGIONS: no rank until every region's attempts are merged (§7).
    const hidden = rk0?.status === 'PROVISIONAL' && keys.rankingPolicy === 'WAIT_FOR_ALL_REGIONS';
    const rk = hidden ? undefined : rk0;
    return {
      examId: keys.id,
      title: keys.title,
      submittedAt: a.submittedAt!.toISOString(),
      totalScore: toNum(a.score),
      imatScore: imatScore(a.correct ?? 0, a.wrong ?? 0),
      maxScore: full.maxScore,
      scorePercent:
        full.maxScore > 0
          ? Math.max(0, Math.round((toNum(a.score) / full.maxScore) * 10_000) / 100)
          : 0,
      correct: a.correct ?? 0,
      wrong: a.wrong ?? 0,
      blank: a.blank ?? 0,
      total,
      percent: total ? Math.round(((a.correct ?? 0) / total) * 10_000) / 100 : 0,
      scoring: keys.coeffs,
      sections,
      topics,
      rank: rk
        ? {
            rank: rk.rank,
            participants: agg.n,
            percentile: toNum(rk.percentile),
            status: rk.status,
          }
        : null,
      rankPending: showRank && !rk,
      average: agg.avg,
      highest: agg.max,
      participants: agg.n,
      extremes: {
        highestScore: agg.max,
        lowestScore: agg.min ?? null,
        highestPercent: pctOf(agg.max, full.maxScore),
        lowestPercent: pctOf(agg.min ?? null, full.maxScore),
      },
      answerKeyAvailable: answerKey,
    };
  }

  /** Admin print/export: no release gating, never triggers a release. Null if not submitted. */
  async adminReportCard(attemptId: string, now = new Date()): Promise<ReportCardDto | null> {
    const a = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { examId: true, submittedAt: true },
    });
    if (!a?.submittedAt) return null;
    const keys = await this.examKeys(a.examId);
    const rank =
      keys.release.rankingEnabled && keys.release.resultsRelease !== 'INSTANT_AFTER_SUBMIT';
    return this.buildReportCard(attemptId, keys, rank, true, now, false);
  }

  /** Every exam this candidate took, with the score, released to them or not (admin only). */
  async adminUserResults(
    userId: string,
    now = new Date(),
  ): Promise<{ items: AdminUserResultDto[] }> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!user) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'User not found.');
    const mine = await this.prisma.attempt.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, examId: true, submittedAt: true },
      take: 200,
    });
    const items: AdminUserResultDto[] = [];
    for (const m of mine) {
      const keys = await this.examKeys(m.examId);
      if (!m.submittedAt) {
        items.push({
          examId: keys.id,
          title: keys.title,
          submittedAt: null,
          totalScore: null,
          maxScore: null,
          scorePercent: null,
          correct: null,
          wrong: null,
          blank: null,
          releasedToCandidate: false,
        });
        continue;
      }
      const card = await this.buildReportCard(m.id, keys, false, true, now, false);
      items.push({
        examId: keys.id,
        title: keys.title,
        submittedAt: card.submittedAt,
        totalScore: card.totalScore,
        maxScore: card.maxScore,
        scorePercent: card.scorePercent,
        correct: card.correct,
        wrong: card.wrong,
        blank: card.blank,
        releasedToCandidate: this.gate(keys, m.submittedAt, now).results,
      });
    }
    return { items };
  }

  /** The report card of one candidate for one exam, whatever the release setting (admin only). */
  async adminUserReportCard(
    userId: string,
    examId: string,
    now = new Date(),
  ): Promise<ReportCardDto> {
    const a = await this.prisma.attempt.findUnique({
      where: { examId_userId: { examId, userId } },
      select: { id: true },
    });
    const card = a ? await this.adminReportCard(a.id, now) : null;
    if (!card)
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'No submitted attempt found.');
    return card;
  }

  /** Released results only, newest first (feeds the score-trend chart). */
  async list(userId: string, now = new Date()): Promise<{ items: ResultListItemDto[] }> {
    const mine = await this.prisma.attempt.findMany({
      where: { userId, submittedAt: { not: null } },
      orderBy: { submittedAt: 'desc' },
      select: { id: true, examId: true },
      take: 200,
    });
    const items: ResultListItemDto[] = [];
    for (const m of mine) {
      const keys = await this.examKeys(m.examId);
      const attempt = await this.prisma.attempt.findUniqueOrThrow({
        where: { id: m.id },
        select: { submittedAt: true },
      });
      const state = this.gate(keys, attempt.submittedAt, now);
      if (!state.results) continue;
      const card = await this.buildReportCard(m.id, keys, state.rank, state.answerKey, now);
      items.push({
        examId: keys.id,
        title: keys.title,
        submittedAt: card.submittedAt,
        windowEnd: keys.release.windowEnd.toISOString(),
        totalScore: card.totalScore,
        maxScore: card.maxScore,
        scorePercent: card.scorePercent,
        percent: card.percent,
        rank: card.rank?.rank ?? null,
        participants: card.rank ? card.participants : null,
        answerKeyAvailable: state.answerKey,
      });
    }
    return { items };
  }

  /** Every exam the candidate took, released or not (no scores are leaked here). */
  async archive(userId: string, now = new Date()): Promise<{ items: ArchiveItemDto[] }> {
    const mine = await this.prisma.attempt.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      select: {
        examId: true,
        submittedAt: true,
        exam: { select: { windowStart: true, windowEnd: true } },
      },
      take: 200,
    });
    const items: ArchiveItemDto[] = [];
    for (const m of mine) {
      const keys = await this.examKeys(m.examId);
      const state = this.gate(keys, m.submittedAt, now);
      items.push({
        examId: m.examId,
        title: keys.title,
        windowStart: m.exam.windowStart.toISOString(),
        windowEnd: m.exam.windowEnd.toISOString(),
        submittedAt: iso(m.submittedAt),
        released: state.results,
        resultsAt:
          keys.release.resultsRelease === 'AT_SCHEDULED_TIME'
            ? iso(keys.release.resultsReleaseAt)
            : null,
      });
    }
    return { items };
  }

  /** Question-by-question review: own answer, correct answer, explanation (answer key rule). */
  async review(userId: string, examId: string, now = new Date()): Promise<ReviewDto> {
    const a = await this.myAttempt(userId, examId);
    const keys = await this.examKeys(examId);
    const state = this.gate(keys, a.submittedAt, now);
    if (!state.results)
      throw apiError(
        HttpStatus.FORBIDDEN,
        RESULTS_ERROR_CODES.NOT_RELEASED,
        'Results are not released yet.',
        {
          releaseAt: iso(keys.release.resultsReleaseAt),
        },
      );
    if (!state.answerKey)
      throw apiError(
        HttpStatus.FORBIDDEN,
        RESULTS_ERROR_CODES.KEY_NOT_RELEASED,
        'The answer key is not available.',
      );
    const questions = await this.answerSheet(examId, a.id);
    const exp = Math.floor(now.getTime() / 1000) + 2 * 3600;
    return {
      examId,
      title: keys.title,
      questions,
      media: { attempt: a.id, expires: exp, signature: this.attempts.signMedia(userId, a.id, exp) },
    };
  }

  /** Every question of the exam with what this attempt chose and what was right, in exam order. */
  private async answerSheet(examId: string, attemptId: string): Promise<ReviewDto['questions']> {
    const rows = await this.prisma.examQuestion.findMany({
      where: { examId },
      orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        section: { select: { title: true } },
        questionVersion: {
          select: { stem: true, options: true, correctOptionId: true, explanation: true },
        },
        answers: { where: { attemptId }, select: { optionId: true } },
      },
    });
    return rows.map((r, i) => {
      const chosen = r.answers[0]?.optionId ?? null;
      const correct = r.questionVersion.correctOptionId;
      return {
        number: i + 1,
        section: r.section.title,
        stem: r.questionVersion.stem,
        options: r.questionVersion.options as { id: string; body: unknown }[],
        chosenOptionId: chosen,
        correctOptionId: correct,
        explanation: r.questionVersion.explanation ?? null,
        status:
          chosen === null
            ? ('blank' as const)
            : chosen === correct
              ? ('correct' as const)
              : ('wrong' as const),
      };
    });
  }

  /**
   * Super Admin: a candidate's complete answer sheet for one exam (to show a candidate how their score came about),
   * whatever the exam's release settings are.
   */
  async adminUserAnswers(userId: string, examId: string): Promise<AdminAnswerSheetDto> {
    const a = await this.prisma.attempt.findUnique({
      where: { examId_userId: { examId, userId } },
      select: { id: true, submittedAt: true, exam: { select: { title: true } } },
    });
    if (!a?.submittedAt)
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'No submitted attempt.');
    return { examId, title: a.exam.title, questions: await this.answerSheet(examId, a.id) };
  }

  /** May this candidate see `mediaId` through a review link (explanation images)? */
  async reviewMediaAllowed(
    userId: string,
    attemptId: string,
    mediaId: string,
    now = new Date(),
  ): Promise<boolean> {
    const a = await this.prisma.attempt.findFirst({
      where: { id: attemptId, userId, submittedAt: { not: null } },
      select: { examId: true, submittedAt: true },
    });
    if (!a) return false;
    const keys = await this.examKeys(a.examId);
    if (!this.gate(keys, a.submittedAt, now).answerKey) return false;
    const rows = await this.prisma.$queryRaw<{ ok: number }[]>`
      SELECT 1 AS ok FROM "exam_questions" eq
      JOIN "question_versions" qv ON qv."id" = eq."question_version_id"
      WHERE eq."exam_id" = ${a.examId}::uuid
        AND (qv."explanation"::text LIKE ${'%' + mediaId + '%'} OR qv."stem"::text LIKE ${'%' + mediaId + '%'}
             OR qv."options"::text LIKE ${'%' + mediaId + '%'})
      LIMIT 1`;
    return rows.length > 0;
  }

  // ───────────── admin ─────────────

  async adminResults(examId: string, q: AdminResultsQuery): Promise<AdminResultsDto> {
    const exam = await this.prisma.exam.findFirst({
      where: { id: examId, deletedAt: null },
      select: {
        id: true,
        title: true,
        resultsRelease: true,
        answerKeyRelease: true,
        rankingEnabled: true,
        resultsReleaseAt: true,
        resultsPublishedAt: true,
        sections: {
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: { id: true, title: true },
        },
      },
    });
    if (!exam) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Exam not found.');
    await this.attempts.sweepExpired();
    await this.scoreExam(examId);
    const participants = await this.prisma.attempt.findMany({
      where: { examId, user: { universityId: { not: null } } },
      select: { user: { select: { university: { select: { id: true, name: true } } } } },
    });
    const uni = new Map<string, { id: string; name: string; participants: number }>();
    for (const p of participants) {
      const u = p.user.university;
      if (!u) continue;
      const cur = uni.get(u.id) ?? { id: u.id, name: u.name, participants: 0 };
      cur.participants += 1;
      uni.set(u.id, cur);
    }
    // Position inside the chosen university (the overall rank stays as it is).
    const groupRanks = new Map<string, number>();
    if (q.universityId) {
      const group = await this.prisma.attempt.findMany({
        where: {
          examId,
          submittedAt: { not: null },
          score: { not: null },
          user: { universityId: q.universityId },
        },
        select: { id: true, score: true },
      });
      for (const g of rankScores(group.map((x) => ({ id: x.id, score: toNum(x.score) }))))
        groupRanks.set(g.id, g.rank);
    }
    const where: Prisma.AttemptWhereInput = {
      examId,
      ...(q.universityId ? { user: { universityId: q.universityId } } : {}),
      ...(q.q
        ? {
            user: {
              ...(q.universityId ? { universityId: q.universityId } : {}),
              OR: [
                { username: { contains: q.q, mode: 'insensitive' } },
                { firstName: { contains: q.q, mode: 'insensitive' } },
                { lastName: { contains: q.q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const liveRanks = new Map<string, number>();
    if (exam.rankingEnabled && exam.resultsRelease !== 'INSTANT_AFTER_SUBMIT') {
      const all = await this.prisma.attempt.findMany({
        where: { examId, submittedAt: { not: null }, score: { not: null } },
        select: { id: true, score: true },
      });
      for (const r of rankScores(all.map((x) => ({ id: x.id, score: toNum(x.score) }))))
        liveRanks.set(r.id, r.rank);
    }
    const [total, started, submitted, agg, rows] = await Promise.all([
      this.prisma.attempt.count({ where }),
      this.prisma.attempt.count({ where: { examId } }),
      this.prisma.attempt.count({ where: { examId, submittedAt: { not: null } } }),
      this.prisma.attempt.aggregate({
        where: { examId, submittedAt: { not: null }, score: { not: null } },
        _count: { _all: true },
        _avg: { score: true },
        _max: { score: true },
        _min: { score: true },
      }),
      this.prisma.attempt.findMany({
        where,
        orderBy: [{ score: { sort: 'desc', nulls: 'last' } }, { startedAt: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: {
          id: true,
          submittedAt: true,
          submitReason: true,
          score: true,
          correct: true,
          wrong: true,
          blank: true,
          user: {
            select: {
              id: true,
              username: true,
              firstName: true,
              lastName: true,
              homeRegion: true,
              universityId: true,
              universityOther: true,
              university: { select: { name: true } },
            },
          },
          sectionResults: {
            select: { sectionId: true, score: true, correct: true, wrong: true, blank: true },
          },
          rankings: { where: { examId }, select: { rank: true }, take: 1 },
        },
      }),
    ]);
    return {
      exam: {
        id: exam.id,
        title: exam.title,
        resultsRelease: exam.resultsRelease,
        answerKeyRelease: exam.answerKeyRelease,
        rankingEnabled: exam.rankingEnabled,
        resultsReleaseAt: iso(exam.resultsReleaseAt),
        resultsPublishedAt: iso(exam.resultsPublishedAt),
        sections: exam.sections,
      },
      stats: {
        started,
        submitted,
        scored: agg._count._all,
        average: agg._avg.score === null ? null : Math.round(toNum(agg._avg.score) * 100) / 100,
        highest: agg._max.score === null ? null : toNum(agg._max.score),
        lowest: agg._min.score === null ? null : toNum(agg._min.score),
      },
      universities: [...uni.values()].sort((a, b) => a.name.localeCompare(b.name, 'en')),
      items: rows.map((r) => ({
        attemptId: r.id,
        rank: liveRanks.get(r.id) ?? null,
        userId: r.user.id,
        username: r.user.username,
        firstName: r.user.firstName,
        lastName: r.user.lastName,
        homeRegion: r.user.homeRegion,
        universityId: r.user.universityId,
        university: r.user.university?.name ?? r.user.universityOther ?? null,
        groupRank: groupRanks.get(r.id) ?? null,
        imatScore: r.score === null ? null : imatScore(r.correct ?? 0, r.wrong ?? 0),
        submittedAt: iso(r.submittedAt),
        submitReason: r.submitReason,
        score: r.score === null ? null : toNum(r.score),
        correct: r.correct,
        wrong: r.wrong,
        blank: r.blank,
        sections: r.sectionResults.map((s) => ({
          sectionId: s.sectionId,
          score: toNum(s.score),
          correct: s.correct,
          wrong: s.wrong,
          blank: s.blank,
        })),
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Super Admin: release now (manual mode) or recompute ranking/statistics. */
  async adminPublish(examId: string, force = false): Promise<void> {
    const e = await this.prisma.exam.findFirst({
      where: { id: examId, deletedAt: null },
      select: { id: true },
    });
    if (!e) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Exam not found.');
    const keys = await this.examKeys(examId);
    if (keys.release.rankingEnabled && keys.release.windowEnd > new Date())
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'Results can be published after the exam window has ended.',
      );
    await this.publishResults(examId, { manual: true, force });
  }
}
