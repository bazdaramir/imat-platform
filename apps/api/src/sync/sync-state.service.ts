import { Inject, Injectable } from '@nestjs/common';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { PEER_KEY } from './sync.config';

const PULL_COMPLETE = 'sync.pullCompleteAt';

/**
 * Small read-side of the sync machinery, shared by the ranking code and the exam-edit guard
 * (kept separate from the worker so they do not depend on each other).
 */
@Injectable()
export class SyncStateService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  /** IR with a peer configured: the only side that drives the sync. */
  get active(): boolean {
    return this.cfg.REGION === 'IR' && !!this.cfg.PEER_URL && !!this.cfg.SYNC_SHARED_SECRET;
  }

  /** The two regions run at all (IR with an INTL peer). */
  get dualRegion(): boolean {
    return this.cfg.REGION === 'IR' && !!this.cfg.PEER_URL;
  }

  async pullCompleteAt(): Promise<Date | null> {
    const s = await this.prisma.setting.findUnique({ where: { key: PULL_COMPLETE } });
    return s ? new Date(String(s.value)) : null;
  }

  async setPullComplete(at: Date): Promise<void> {
    await this.prisma.setting.upsert({
      where: { key: PULL_COMPLETE },
      create: { key: PULL_COMPLETE, value: at.toISOString() },
      update: { value: at.toISOString() },
    });
  }

  /**
   * Has everything INTL could have written before `until` reached IR? True when no peer is
   * configured (single region), or when a complete pull *started* after `until` (+ a small margin
   * for attempts finalized by INTL's own sweeper).
   */
  async intlComplete(until: Date, now = new Date()): Promise<boolean> {
    if (!this.dualRegion) return true;
    const done = await this.pullCompleteAt();
    return !!done && done.getTime() >= until.getTime() + 60_000 && done <= now;
  }

  async linkHealthy(now = new Date()): Promise<boolean> {
    if (!this.dualRegion) return true;
    const st = await this.prisma.syncState.findUnique({ where: { peer: PEER_KEY } });
    if (!st?.lastSuccessAt) return false;
    return (
      now.getTime() - st.lastSuccessAt.getTime() <
      Math.min(300_000, Math.max(60_000, this.cfg.SYNC_INTERVAL_MS * 6))
    );
  }
}
