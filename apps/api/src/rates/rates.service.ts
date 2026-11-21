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
  source: 'BONBAST' | 'NAVASAN';
}

export interface RateProvider {
  readonly source: 'BONBAST' | 'NAVASAN';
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
  readonly source = 'BONBAST' as const;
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

/** Persian (and Arabic-Indic) digits to Latin, thousands separators removed. */
export function latinNumber(s: string): number | null {
  const t = s
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[,\u066c\s]/g, '');
  return num(t);
}

/** Decodes the body of a JavaScript single-quoted string literal (the feed wraps its answer in one). */
function unescapeJs(s: string): string {
  return s.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (_m, e: string) => {
    if (e.length === 5 && e.startsWith('u')) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e === 'n') return '\n';
    if (e === 'r') return '\r';
    if (e === 't') return '\t';
    return e;
  });
}

/**
 * navasan.tech public rates feed (the one behind their WordPress widget, no API key). The answer is
 * navasanret('"<html table>"'): a JavaScript call whose argument is a JSON string holding an HTML table with one row
 * per currency (<tr id="eur"> ... <td class="val">296,480</td>, Toman, Persian digits). Nothing is ever executed: the
 * text is decoded and the one value we need is read out. The free-market euro price (eur) is used for every kind.
 */
export class NavasanProvider implements RateProvider {
  readonly source = 'NAVASAN' as const;
  constructor(private readonly cfg: Env) {}

  parse(raw: string, item = 'eur'): number {
    const m = /^\s*navasanret\(\s*'([\s\S]*)'\s*\)\s*;?\s*$/.exec(raw);
    if (!m) throw new Error('Navasan answered in an unexpected format');
    let html: unknown;
    try {
      html = JSON.parse(unescapeJs(m[1]!));
    } catch {
      throw new Error('Navasan answer could not be decoded');
    }
    if (typeof html !== 'string') throw new Error('Navasan answer is not a table');
    const row = new RegExp('<tr id="' + item + '">[\\s\\S]*?<td class="val">([^<]+)</td>').exec(
      html,
    );
    const toman = row ? latinNumber(row[1]!) : null;
    // Sanity: a euro costs between 1,000 and 10,000,000 Toman; anything else is a broken feed, not a rate.
    if (toman === null || toman < 1_000 || toman > 10_000_000)
      throw new Error('Navasan answer has no usable EUR rate');
    return Math.round(toman * 10);
  }

  async fetch(): Promise<FetchedRate> {
    const res = await fetch(this.cfg.NAVASAN_URL + '?eur', {
      headers: { Accept: '*/*', 'User-Agent': 'ExamAbad/1.0 (rate refresh)' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error('Navasan answered ' + res.status);
    return { eurIrr: this.parse(await res.text()), fetchedAt: new Date(), source: 'NAVASAN' };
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
    this.provider =
      cfg.RATE_PROVIDER === 'NAVASAN'
        ? new NavasanProvider(cfg)
        : cfg.RATE_PROVIDER === 'BONBAST' && cfg.BONBAST_API_KEY
          ? new BonbastProvider(cfg)
          : null;
  }

  get automaticConfigured(): boolean {
    return this.provider !== null;
  }

  private snap(r: {
    rate: unknown;
    source: 'BONBAST' | 'NAVASAN' | 'MANUAL';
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
        where: { pair: 'EUR_IRR', source: { in: ['BONBAST', 'NAVASAN'] }, kind: cfg.rateKind },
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
          source: r.source,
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
    const latestAuto = history.find((h) => h.source !== 'MANUAL');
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
