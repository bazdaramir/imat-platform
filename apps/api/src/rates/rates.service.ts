import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  chooseRate,
  ErrorCodes,
  type RateSnapshot,
  type RateStatusDto,
  type RegistrationSettings,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { apiError } from '../common/http';
import { RegistrationSettingsService } from '../registration/settings.service';

/** One reading of the EUR → IRR rate. */
export interface FetchedRate {
  /** IRR per 1 EUR */
  eurIrr: number;
  fetchedAt: Date;
  source: 'BONBAST';
}

export interface RateProvider {
  fetch(kind: 'SELL' | 'BUY' | 'AVG'): Promise<FetchedRate>;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * bonbast.com webmaster API (paid; HTTP POST, JSON, key in BONBAST_API_KEY). We never scrape their pages.
 * The exact response layout is confirmed when the key arrives; parsing is deliberately tolerant:
 * `eur1`/`eur2` (sell/buy), or `{ eur: { sell, buy } }`, or `{ EUR: { sell, buy } }`.
 * Bonbast quotes Toman, which BONBAST_UNIT converts to IRR.
 */
export class BonbastProvider implements RateProvider {
  constructor(private readonly cfg: Env) {}

  parse(json: unknown, kind: 'SELL' | 'BUY' | 'AVG'): number {
    const j = (json ?? {}) as Record<string, unknown>;
    const nested = (j.eur ?? j.EUR ?? j.Eur) as Record<string, unknown> | undefined;
    const sell = num(j.eur1) ?? num(nested?.sell) ?? num(nested?.Sell);
    const buy = num(j.eur2) ?? num(nested?.buy) ?? num(nested?.Buy);
    const v = kind === 'SELL' ? sell : kind === 'BUY' ? buy : sell && buy ? (sell + buy) / 2 : null;
    if (v === null) throw new Error('Bonbast response has no EUR rate');
    return Math.round(this.cfg.BONBAST_UNIT === 'TOMAN' ? v * 10 : v);
  }

  async fetch(kind: 'SELL' | 'BUY' | 'AVG'): Promise<FetchedRate> {
    const res = await fetch(this.cfg.BONBAST_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ api_key: this.cfg.BONBAST_API_KEY }).toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Bonbast answered ${res.status}`);
    return { eurIrr: this.parse(await res.json(), kind), fetchedAt: new Date(), source: 'BONBAST' };
  }
}

@Injectable()
export class RatesService {
  private readonly log = new Logger(RatesService.name);
  readonly provider: RateProvider | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RegistrationSettingsService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly cfg: Env,
  ) {
    this.provider = cfg.BONBAST_API_KEY ? new BonbastProvider(cfg) : null;
  }

  get automaticConfigured(): boolean {
    return this.provider !== null;
  }

  private snap(r: {
    rate: unknown;
    source: 'BONBAST' | 'MANUAL';
    kind: 'SELL' | 'BUY' | 'AVG';
    fetchedAt: Date;
  }): RateSnapshot {
    return { rate: Number(r.rate), source: r.source, kind: r.kind, fetchedAt: r.fetchedAt };
  }

  /**
   * The rate a new quote uses. Reads the database only — a user request never calls out to the
   * internet, so a Bonbast outage or a national-internet cut cannot break registration (§2.2).
   */
  async current(now = new Date(), s?: RegistrationSettings): Promise<RateSnapshot | null> {
    const cfg = s ?? (await this.settings.get());
    const [auto, manual] = await Promise.all([
      this.prisma.exchangeRate.findFirst({
        where: { pair: 'EUR_IRR', source: 'BONBAST', kind: cfg.rateKind },
        orderBy: { fetchedAt: 'desc' },
      }),
      this.prisma.exchangeRate.findFirst({
        where: { pair: 'EUR_IRR', source: 'MANUAL' },
        orderBy: { fetchedAt: 'desc' },
      }),
    ]);
    return chooseRate(auto ? this.snap(auto) : null, manual ? this.snap(manual) : null, {
      pinManual: cfg.pinManualRate,
      maxAgeMs: this.cfg.RATE_MAX_AGE_HOURS * 3600_000,
      now,
    });
  }

  /** Worker job (every RATE_REFRESH_MINUTES). Failures are logged; the stale rule covers the gap. */
  async refresh(): Promise<boolean> {
    if (!this.provider) return false;
    const s = await this.settings.get();
    try {
      const r = await this.provider.fetch(s.rateKind);
      await this.prisma.exchangeRate.create({
        data: {
          pair: 'EUR_IRR',
          rate: r.eurIrr,
          kind: s.rateKind,
          source: 'BONBAST',
          fetchedAt: r.fetchedAt,
        },
      });
      return true;
    } catch (e) {
      this.log.warn(`Rate refresh failed: ${String(e)}`);
      const cur = await this.current();
      if (!cur)
        this.log.error(
          'No usable exchange rate: card-to-card registration is unavailable until an admin sets one.',
        );
      return false;
    }
  }

  async setManual(rateIrr: number, actor: { userId: string; ip: string }): Promise<RateStatusDto> {
    await this.prisma.exchangeRate.create({
      data: { pair: 'EUR_IRR', rate: rateIrr, kind: 'SELL', source: 'MANUAL' },
    });
    await this.audit.log({
      actorId: actor.userId,
      action: 'rate.manual',
      entity: 'exchange_rate',
      diff: { rateIrr },
      ip: actor.ip,
    });
    return this.status();
  }

  async setPinned(pinned: boolean, actor: { userId: string; ip: string }): Promise<RateStatusDto> {
    if (pinned) {
      const m = await this.prisma.exchangeRate.findFirst({ where: { source: 'MANUAL' } });
      if (!m)
        throw apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, 'Enter a manual rate first.');
    }
    await this.settings.patch({ pinManualRate: pinned });
    await this.audit.log({
      actorId: actor.userId,
      action: 'rate.pin',
      entity: 'exchange_rate',
      diff: { pinned },
      ip: actor.ip,
    });
    return this.status();
  }

  async status(now = new Date()): Promise<RateStatusDto> {
    const s = await this.settings.get();
    const cur = await this.current(now, s);
    const history = await this.prisma.exchangeRate.findMany({
      where: { pair: 'EUR_IRR' },
      orderBy: { fetchedAt: 'desc' },
      take: 60,
    });
    const latestAuto = history.find((h) => h.source === 'BONBAST');
    return {
      current: cur
        ? {
            rateIrr: cur.rate,
            source: cur.source,
            kind: cur.kind,
            fetchedAt: cur.fetchedAt.toISOString(),
          }
        : null,
      automaticConfigured: this.automaticConfigured,
      stale:
        this.automaticConfigured &&
        (!latestAuto ||
          now.getTime() - latestAuto.fetchedAt.getTime() > this.cfg.RATE_MAX_AGE_HOURS * 3600_000),
      pinned: s.pinManualRate,
      history: history.map((h) => ({
        id: h.id,
        rateIrr: Number(h.rate),
        source: h.source,
        kind: h.kind,
        fetchedAt: h.fetchedAt.toISOString(),
      })),
    };
  }
}
