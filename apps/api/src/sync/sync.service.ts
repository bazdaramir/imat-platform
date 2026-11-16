import { Inject, Injectable, Logger } from '@nestjs/common';
import { Gauge } from 'prom-client';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ResultsService } from '../results/results.service';
import { SyncIngestService, type OutboxItem } from './sync-ingest.service';
import { SyncStateService } from './sync-state.service';
import { HttpTransport, type SyncTransport } from './transport';
import { EXAM_TABLES, MASTER_ENTITIES, PEER_KEY, STRIP_COLUMNS } from './sync.config';

const MAX_BODY = 600_000;
const CURSORS = 'sync.cursors';
const RANKINGS_PUSHED = 'sync.rankingsPushed';
const EPOCH = '1970-01-01T00:00:00.000Z';
const NIL = '00000000-0000-0000-0000-000000000000';

interface Cursors {
  attempts: { ts: string; id: string };
  answers: { ts: string; attempt: string; question: string };
}
const initialCursors = (): Cursors => ({
  attempts: { ts: EPOCH, id: NIL },
  answers: { ts: EPOCH, attempt: NIL, question: NIL },
});

export interface SyncStatusDto {
  enabled: boolean;
  region: string;
  peerConfigured: boolean;
  linkHealthy: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastPushedId: number;
  pendingOutbox: number;
  lagSeconds: number | null;
  pullCompleteAt: string | null;
  clockSkewMs: number | null;
  clockOk: boolean;
  consecutiveFailures: number;
  nextRetryAt: string | null;
}

const g = (name: string, help: string) => new Gauge({ name: `imat_sync_${name}`, help });
let gauges: { lag: Gauge; pending: Gauge; up: Gauge; skew: Gauge } | null = null;

/**
 * IR-side sync driver (§5.2): push the outbox to INTL, pull INTL attempts, merge rankings and send
 * them back. Progress is persisted (`sync_state`, cursors), so any outage length resumes exactly
 * where it stopped; failures back off exponentially (5 s → 10 min) with jitter.
 */
@Injectable()
export class SyncService {
  private readonly log = new Logger(SyncService.name);
  private transport: SyncTransport | null = null;
  private running = false;
  private failures = 0;
  private nextAt = 0;
  private skewMs: number | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ingest: SyncIngestService,
    private readonly state: SyncStateService,
    private readonly results: ResultsService,
    @Inject(ENV) private readonly cfg: Env,
  ) {
    gauges ??= {
      lag: g('lag_seconds', 'Age of the oldest unsent change'),
      pending: g('outbox_pending', 'Changes waiting to be sent'),
      up: g('link_up', '1 when the last sync cycle succeeded'),
      skew: g('clock_skew_ms', 'Clock difference to the peer in ms'),
    };
  }

  /** Tests plug an in-process transport in here. */
  setTransport(t: SyncTransport | null): void {
    this.transport = t;
  }

  private get http(): SyncTransport {
    this.transport ??= new HttpTransport(this.cfg.PEER_URL, this.cfg.SYNC_SHARED_SECRET);
    return this.transport;
  }

  get enabled(): boolean {
    return this.state.active || (this.transport !== null && this.cfg.REGION === 'IR');
  }

  // ───────────── one cycle ─────────────

  /** Runs one cycle unless one is running or we are backing off. Never throws. */
  async tick(force = false): Promise<{ ok: boolean; error?: string }> {
    if (!this.enabled) return { ok: true };
    if (this.running) {
      // A cycle is already in flight: a scheduled tick just skips, an operator "run now" waits for it and then runs its own.
      if (!force) return { ok: true };
      while (this.running) await new Promise((r) => setTimeout(r, 25));
    }
    if (!force && Date.now() < this.nextAt) return { ok: false, error: 'backing off' };
    this.running = true;
    try {
      await this.measureSkew();
      await this.push();
      await this.pullAttempts();
      await this.mergeRankings();
      await this.pushRankings();
      await this.success();
      return { ok: true };
    } catch (e) {
      await this.failure(e);
      return { ok: false, error: String(e) };
    } finally {
      this.running = false;
      await this.updateGauges().catch(() => undefined);
    }
  }

  private async success(): Promise<void> {
    this.failures = 0;
    this.nextAt = 0;
    await this.prisma.syncState.upsert({
      where: { peer: PEER_KEY },
      create: { peer: PEER_KEY, lastSuccessAt: new Date(), lastError: null },
      update: { lastSuccessAt: new Date(), lastError: null },
    });
  }

  private async failure(e: unknown): Promise<void> {
    this.failures += 1;
    const base = Math.min(600_000, 5_000 * 2 ** Math.min(this.failures - 1, 7));
    this.nextAt = Date.now() + base * (0.75 + Math.random() * 0.5);
    this.log.warn(`Sync cycle failed (${this.failures}): ${String(e)}`);
    await this.prisma.syncState.upsert({
      where: { peer: PEER_KEY },
      create: { peer: PEER_KEY, lastError: String(e).slice(0, 500) },
      update: { lastError: String(e).slice(0, 500) },
    });
  }

  private async measureSkew(): Promise<void> {
    const t0 = Date.now();
    const peer = await this.http.get<{ serverNow: string }>('/internal/sync/status');
    const t1 = Date.now();
    this.skewMs = Math.round(Date.parse(peer.serverNow) - (t0 + t1) / 2);
  }

  // ───────────── IR → INTL ─────────────

  private async push(): Promise<void> {
    const batch = this.cfg.SYNC_BATCH;
    for (;;) {
      const st = await this.prisma.syncState.findUnique({ where: { peer: PEER_KEY } });
      const after = st?.lastPushedId ?? 0n;
      const rows = await this.prisma.syncOutbox.findMany({
        where: { id: { gt: after } },
        orderBy: { id: 'asc' },
        take: batch,
      });
      if (!rows.length) return;
      const files: { key: string; base64: string }[] = [];
      const items: OutboxItem[] = [];
      let size = 0;
      let sent = rows[0]!.id;
      for (const r of rows) {
        const payload = { ...(r.payload as Record<string, unknown>) };
        for (const c of STRIP_COLUMNS[r.entity] ?? []) delete payload[c];
        const item: OutboxItem = {
          id: Number(r.id),
          entity: r.entity,
          entityId: r.entityId,
          op: r.op,
          payload,
        };
        let file: { key: string; base64: string } | null = null;
        if (r.entity === 'media' && r.op === 'UPSERT' && typeof payload.storage_key === 'string') {
          const buf = await this.storage.get(payload.storage_key);
          if (buf) file = { key: payload.storage_key, base64: buf.toString('base64') };
        }
        const add = JSON.stringify(payload).length + (file?.base64.length ?? 0);
        // Keep each request well under the server's body limit (1 MB); a single row always goes.
        if (items.length && size + add > MAX_BODY) break;
        items.push(item);
        if (file) files.push(file);
        size += add;
        sent = r.id;
      }
      await this.http.post('/internal/sync/ingest', { batch: items, files });
      const last = sent;
      await this.prisma.syncState.upsert({
        where: { peer: PEER_KEY },
        create: { peer: PEER_KEY, lastPushedId: last },
        update: { lastPushedId: last },
      });
      await this.prisma.syncOutbox.deleteMany({ where: { id: { lte: last } } });
      if (items.length === rows.length && rows.length < batch) return;
    }
  }

  // ───────────── INTL → IR ─────────────

  private async cursors(): Promise<Cursors> {
    const s = await this.prisma.setting.findUnique({ where: { key: CURSORS } });
    return (s?.value as unknown as Cursors | undefined) ?? initialCursors();
  }
  private async saveCursors(c: Cursors): Promise<void> {
    await this.prisma.setting.upsert({
      where: { key: CURSORS },
      create: { key: CURSORS, value: c as never },
      update: { value: c as never },
    });
  }

  private async pullAttempts(): Promise<void> {
    const started = new Date();
    const limit = this.cfg.SYNC_BATCH;
    for (;;) {
      const c = await this.cursors();
      const res = await this.http.get<{
        attempts: Record<string, unknown>[];
        answers: Record<string, unknown>[];
        next: Cursors;
      }>('/internal/sync/attempts', {
        aTs: c.attempts.ts,
        aId: c.attempts.id,
        xTs: c.answers.ts,
        xAttempt: c.answers.attempt,
        xQuestion: c.answers.question,
        limit,
      });
      const items: OutboxItem[] = [
        ...res.attempts.map((p) => ({
          id: 0,
          entity: 'attempts',
          entityId: String(p.id),
          op: 'UPSERT' as const,
          payload: p,
        })),
        ...res.answers.map((p) => ({
          id: 0,
          entity: 'attempt_answers',
          entityId: String(p.attempt_id),
          op: 'UPSERT' as const,
          payload: p,
        })),
      ];
      if (items.length) await this.ingest.apply(items, [], 'attempts');
      await this.saveCursors(res.next);
      if (res.attempts.length < limit && res.answers.length < limit) break;
    }
    await this.state.setPullComplete(started);
  }

  // ───────────── ranking merge ─────────────

  /** Released ranked exams whose ranking is still provisional are recomputed once INTL is complete. */
  private async mergeRankings(): Promise<void> {
    const exams = await this.prisma.exam.findMany({
      where: {
        deletedAt: null,
        rankingEnabled: true,
        resultsPublishedAt: { not: null },
        resultsRelease: { not: 'INSTANT_AFTER_SUBMIT' },
      },
      select: {
        id: true,
        windowEnd: true,
        regionOverrides: { select: { region: true, windowEndOverride: true } },
      },
    });
    for (const e of exams) {
      const last = await this.prisma.examRankingRun.findFirst({
        where: { examId: e.id },
        orderBy: { computedAt: 'desc' },
      });
      if (last?.status === 'FINAL') continue;
      const end = [e.windowEnd, ...e.regionOverrides.map((o) => o.windowEndOverride)].reduce(
        (a, b) => (a > b ? a : b),
      );
      if (await this.state.intlComplete(end)) await this.results.publishResults(e.id);
    }
  }

  /** Sends INTL candidates' ranks (and the exam statistics) back to INTL after each ranking run. */
  private async pushRankings(): Promise<void> {
    const pushedRow = await this.prisma.setting.findUnique({ where: { key: RANKINGS_PUSHED } });
    const pushed = (pushedRow?.value as Record<string, string> | undefined) ?? {};
    const runs = await this.prisma.$queryRawUnsafe<{ exam_id: string; id: string }[]>(
      `SELECT DISTINCT ON (exam_id) exam_id, id FROM exam_ranking_runs ORDER BY exam_id, computed_at DESC`,
    );
    for (const r of runs) {
      if (pushed[r.exam_id] === r.id) continue;
      const rankings = await this.prisma.$queryRawUnsafe<unknown[]>(
        `SELECT to_jsonb(k) AS r FROM exam_rankings k JOIN attempts a ON a.id = k.attempt_id
         WHERE k.exam_id = $1::uuid AND a.region = 'INTL'`,
        r.exam_id,
      );
      const stats = await this.prisma.$queryRawUnsafe<{ s: unknown }[]>(
        `SELECT to_jsonb(s) AS s FROM exam_stats s WHERE exam_id = $1::uuid`,
        r.exam_id,
      );
      await this.http.post('/internal/sync/rankings', {
        examId: r.exam_id,
        rankings: rankings.map((x) => (x as { r: unknown }).r),
        stats: stats[0]?.s ?? null,
      });
      pushed[r.exam_id] = r.id;
      await this.prisma.setting.upsert({
        where: { key: RANKINGS_PUSHED },
        create: { key: RANKINGS_PUSHED, value: pushed },
        update: { value: pushed },
      });
    }
  }

  // ───────────── snapshot (first sync / after a restore) ─────────────

  /** Queues every master-data row for INTL, parents first. Safe to repeat: ingest is idempotent. */
  async enqueueSnapshot(): Promise<number> {
    let n = 0;
    await this.prisma.$transaction(
      async (tx) => {
        for (const e of MASTER_ENTITIES) {
          const r = await tx.$executeRawUnsafe(
            `INSERT INTO sync_outbox (entity, entity_id, op, payload)
           SELECT '${e.table}', t."${e.idCol}", 'UPSERT', to_jsonb(t) FROM "${e.table}" t`,
          );
          n += Number(r);
        }
      },
      { timeout: 120_000 },
    );
    return n;
  }

  // ───────────── status ─────────────

  async status(now = new Date()): Promise<SyncStatusDto> {
    const st = await this.prisma.syncState.findUnique({ where: { peer: PEER_KEY } });
    const pending = await this.prisma.syncOutbox.count();
    const oldest = pending
      ? await this.prisma.syncOutbox.findFirst({
          orderBy: { id: 'asc' },
          select: { createdAt: true },
        })
      : null;
    return {
      enabled: this.enabled,
      region: this.cfg.REGION,
      peerConfigured: this.state.dualRegion,
      linkHealthy: await this.state.linkHealthy(now),
      lastSuccessAt: st?.lastSuccessAt?.toISOString() ?? null,
      lastError: st?.lastError ?? null,
      lastPushedId: Number(st?.lastPushedId ?? 0n),
      pendingOutbox: pending,
      lagSeconds: oldest ? Math.round((now.getTime() - oldest.createdAt.getTime()) / 1000) : 0,
      pullCompleteAt: (await this.state.pullCompleteAt())?.toISOString() ?? null,
      clockSkewMs: this.skewMs,
      clockOk: this.skewMs === null || Math.abs(this.skewMs) <= 1000,
      consecutiveFailures: this.failures,
      nextRetryAt: this.nextAt > Date.now() ? new Date(this.nextAt).toISOString() : null,
    };
  }

  /** Is this exam fully copied to INTL (nothing about it is waiting in the outbox)? null = single region. */
  async examSynced(examId: string): Promise<boolean | null> {
    if (!this.state.dualRegion) return null;
    const rows = await this.prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM sync_outbox
       WHERE entity = ANY($1::text[]) AND (entity_id = $2::uuid OR payload->>'exam_id' = $2::text)`,
      EXAM_TABLES,
      examId,
    );
    return Number(rows[0]?.n ?? 0) === 0 && (await this.state.linkHealthy());
  }

  private async updateGauges(): Promise<void> {
    if (!gauges) return;
    const s = await this.status();
    gauges.lag.set(s.lagSeconds ?? 0);
    gauges.pending.set(s.pendingOutbox);
    gauges.up.set(s.linkHealthy ? 1 : 0);
    gauges.skew.set(s.clockSkewMs ?? 0);
  }
}
