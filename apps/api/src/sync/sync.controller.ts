import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { ErrorCodes } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { Public, Roles, SkipRateLimit } from '../common/decorators';
import { apiError, AppRequest } from '../common/http';
import { PrismaService } from '../prisma/prisma.service';
import { SyncIngestService, type OutboxItem } from './sync-ingest.service';
import { SyncService } from './sync.service';
import { verifyRequest } from './transport';

const NIL = '00000000-0000-0000-0000-000000000000';

/**
 * Peer-to-peer endpoints. Only the other region (HMAC-signed) may call them; the reverse proxy
 * additionally restricts /api/v1/internal/ to the peer's IP address.
 */
@Controller('internal/sync')
@Public()
@SkipRateLimit()
export class SyncInternalController {
  constructor(
    private readonly ingest: SyncIngestService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  private verify(req: AppRequest): void {
    const body = req.method === 'GET' ? '' : JSON.stringify((req.body as unknown) ?? {});
    const ok = verifyRequest(
      this.cfg.SYNC_SHARED_SECRET,
      req.method,
      req.url,
      {
        timestamp: req.headers['x-sync-timestamp'] as string | undefined,
        signature: req.headers['x-sync-signature'] as string | undefined,
      },
      body,
    );
    if (!ok)
      throw apiError(
        HttpStatus.UNAUTHORIZED,
        ErrorCodes.UNAUTHENTICATED,
        'Invalid sync signature.',
      );
  }

  @Get('status')
  status(@Req() req: AppRequest) {
    this.verify(req);
    return { serverNow: new Date().toISOString(), region: this.cfg.REGION };
  }

  /** INTL accepts IR master data. */
  @Post('ingest')
  @HttpCode(200)
  async ingestBatch(
    @Req() req: AppRequest,
    @Body() body: { batch: OutboxItem[]; files?: { key: string; base64: string }[] },
  ) {
    this.verify(req);
    if (this.cfg.REGION !== 'INTL')
      throw apiError(HttpStatus.FORBIDDEN, ErrorCodes.FORBIDDEN, 'Only INTL accepts master data.');
    const batch = z
      .array(
        z.object({
          id: z.union([z.number(), z.string()]),
          entity: z.string(),
          entityId: z.string(),
          op: z.enum(['UPSERT', 'DELETE']),
          payload: z.record(z.string(), z.unknown()),
        }),
      )
      .parse(body.batch ?? []);
    const n = await this.ingest.apply(batch as OutboxItem[], body.files ?? [], 'master');
    return { applied: n };
  }

  /** INTL serves its attempts and answers as a change feed ordered by (updated_at, key). */
  @Get('attempts')
  async attempts(
    @Req() req: AppRequest,
    @Query()
    q: {
      aTs?: string;
      aId?: string;
      xTs?: string;
      xAttempt?: string;
      xQuestion?: string;
      limit?: string;
    },
  ) {
    this.verify(req);
    const limit = Math.min(1000, Math.max(1, Number(q.limit ?? 200)));
    const aTs = q.aTs ?? '1970-01-01T00:00:00.000Z';
    const aId = q.aId ?? NIL;
    const xTs = q.xTs ?? '1970-01-01T00:00:00.000Z';
    const xAttempt = q.xAttempt ?? NIL;
    const xQuestion = q.xQuestion ?? NIL;
    const attempts = await this.prisma.$queryRawUnsafe<{ r: Record<string, unknown> }[]>(
      `SELECT to_jsonb(a) AS r FROM attempts a
       WHERE a.region = 'INTL' AND (a.updated_at, a.id) > ($1::timestamptz, $2::uuid)
       ORDER BY a.updated_at, a.id LIMIT ${limit}`,
      aTs,
      aId,
    );
    const answers = await this.prisma.$queryRawUnsafe<{ r: Record<string, unknown> }[]>(
      `SELECT to_jsonb(x) AS r FROM attempt_answers x JOIN attempts a ON a.id = x.attempt_id
       WHERE a.region = 'INTL' AND (x.updated_at, x.attempt_id, x.exam_question_id) > ($1::timestamptz, $2::uuid, $3::uuid)
       ORDER BY x.updated_at, x.attempt_id, x.exam_question_id LIMIT ${limit}`,
      xTs,
      xAttempt,
      xQuestion,
    );
    const lastA = attempts[attempts.length - 1]?.r;
    const lastX = answers[answers.length - 1]?.r;
    return {
      attempts: attempts.map((x) => x.r),
      answers: answers.map((x) => x.r),
      next: {
        attempts: lastA
          ? { ts: String(lastA.updated_at), id: String(lastA.id) }
          : { ts: aTs, id: aId },
        answers: lastX
          ? {
              ts: String(lastX.updated_at),
              attempt: String(lastX.attempt_id),
              question: String(lastX.exam_question_id),
            }
          : { ts: xTs, attempt: xAttempt, question: xQuestion },
      },
    };
  }

  /** INTL receives its candidates' ranks and the exam statistics computed on IR. */
  @Post('rankings')
  @HttpCode(200)
  async rankings(
    @Req() req: AppRequest,
    @Body()
    body: {
      examId: string;
      rankings: Record<string, unknown>[];
      stats: Record<string, unknown> | null;
    },
  ) {
    this.verify(req);
    if (this.cfg.REGION !== 'INTL')
      throw apiError(HttpStatus.FORBIDDEN, ErrorCodes.FORBIDDEN, 'Only INTL accepts rankings.');
    await this.prisma.$transaction(async (tx) => {
      await tx.examRanking.deleteMany({ where: { examId: body.examId } });
      for (const r of body.rankings) {
        await tx.$executeRawUnsafe(
          `INSERT INTO exam_rankings SELECT * FROM jsonb_populate_record(NULL::exam_rankings, $1::jsonb)`,
          JSON.stringify(r),
        );
      }
      if (body.stats) {
        await tx.$executeRawUnsafe(
          `INSERT INTO exam_stats SELECT * FROM jsonb_populate_record(NULL::exam_stats, $1::jsonb)
           ON CONFLICT (exam_id) DO UPDATE SET participants = EXCLUDED.participants, avg_score = EXCLUDED.avg_score,
             max_score = EXCLUDED.max_score, per_section = EXCLUDED.per_section, computed_at = EXCLUDED.computed_at, updated_at = now()`,
          JSON.stringify(body.stats),
        );
      }
    });
    return { ok: true, rankings: body.rankings.length };
  }
}

/** Admin side: status, run now, first-time snapshot. */
@Controller('admin/sync')
@Roles('SUPER_ADMIN')
export class SyncAdminController {
  constructor(private readonly sync: SyncService) {}

  @Get('status')
  status() {
    return this.sync.status();
  }

  @Post('run')
  @HttpCode(200)
  async run() {
    const r = await this.sync.tick(true);
    return { ...r, status: await this.sync.status() };
  }

  /** Queue everything for INTL (first deployment, or after restoring INTL from scratch). */
  @Post('snapshot')
  @HttpCode(200)
  async snapshot() {
    return { queued: await this.sync.enqueueSnapshot() };
  }
}
