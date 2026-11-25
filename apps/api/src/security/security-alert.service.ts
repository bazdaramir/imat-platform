import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ENV, Env } from '../config/env';
import { REDIS } from '../redis/redis.module';
import { AuditService } from '../audit/audit.service';

export type AlertKind =
  | 'admin_created'
  | 'role_elevated'
  | 'mfa_reset'
  | 'mfa_disabled'
  | 'staff_new_ip'
  | 'staff_lockout'
  | 'export_download'
  | 'payment_burst'
  | 'error_spike';

const TITLE: Record<AlertKind, string> = {
  admin_created: 'A new staff account was created',
  role_elevated: "A user's role was raised to staff",
  mfa_reset: "Someone's two-step sign-in was reset",
  mfa_disabled: 'Two-step sign-in was switched off',
  staff_new_ip: 'Staff sign-in from a new address',
  staff_lockout: 'A staff account was locked after failed sign-ins',
  export_download: 'Candidate data was exported',
  payment_burst: 'Unusually many payment decisions in a short time',
  error_spike: 'A sudden rise in server errors (HTTP 5xx)',
};

/**
 * Security alerts: things a person should hear about when they happen, not only find later in a log.
 * Every alert (1) is written to the process log at ERROR level as a single "SECURITY_ALERT" line (Uptime Kuma, a log
 * shipper or `docker logs | grep` pick it up), (2) is stored in the Audit Log, and (3) is POSTed as JSON to
 * ALERT_WEBHOOK_URL when that is set (Telegram bot sendMessage, Slack/Discord/Mattermost incoming webhook: the body
 * carries both `text` and `content`). The same alert is sent at most once per 10 minutes per subject, so a burst
 * cannot flood the channel. Sending never blocks or fails the request that caused it.
 */
@Injectable()
export class SecurityAlertService {
  private readonly log = new Logger('security');

  constructor(
    private readonly audit: AuditService,
    @Inject(ENV) private readonly cfg: Env,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async raise(
    kind: AlertKind,
    detail: Record<string, unknown>,
    ctx: { actorId?: string | null; ip?: string | null; subject?: string } = {},
  ): Promise<void> {
    try {
      const subject = ctx.subject ?? String(detail.username ?? detail.userId ?? ctx.actorId ?? '-');
      const fresh = await this.redis.set(`alert:${kind}:${subject}`, '1', 'EX', 600, 'NX');
      if (fresh !== 'OK') return;
      const line = `${TITLE[kind]} [${kind}] ${JSON.stringify(detail)}${ctx.ip ? ` ip=${ctx.ip}` : ''}`;
      this.log.error(`SECURITY_ALERT ${line}`);
      await this.audit.log({
        actorId: ctx.actorId ?? null,
        action: `security.alert.${kind}`,
        entity: 'security',
        diff: detail,
        ip: ctx.ip ?? null,
      });
      if (this.cfg.ALERT_WEBHOOK_URL) void this.send(`${this.cfg.BRAND_NAME}: ${line}`);
    } catch (e) {
      // An alert must never break the action that triggered it.
      this.log.warn(`alert failed: ${(e as Error).message}`);
    }
  }

  private async send(text: string): Promise<void> {
    try {
      const res = await fetch(this.cfg.ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 3500), content: text.slice(0, 1900) }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) this.log.warn(`alert webhook answered ${res.status}`);
    } catch (e) {
      this.log.warn(`alert webhook failed: ${(e as Error).message}`);
    }
  }
}
