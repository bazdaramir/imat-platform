import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { Role, UserStatus } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';
import type { AppRequest, AuthContext } from '../common/http';

/** Over HTTPS the cookie carries the __Host- prefix: browsers then refuse it unless it is Secure, path / and has no Domain. */
export const sessionCookieName = (secure: boolean) => (secure ? '__Host-sid' : 'sid');
const CACHE_TTL_SEC = 300;
/** Sliding expiry is persisted at most this often (avoids a DB write per request). */
const EXTEND_EVERY_MS = 5 * 60 * 1000;

interface CachedSession {
  sessionId: string;
  userId: string;
  username: string;
  role: Role;
  status: UserStatus;
  mustChangePassword: boolean;
  mfaSetupRequired: boolean;
  createdAt?: number;
  expiresAt: number;
}

const cacheKey = (hash: string) => `sess:${hash}`;

/**
 * Opaque session tokens (§3.1 / §5.3): 32 random bytes, base64url. Only the SHA-256 hash is
 * stored (DB) and cached (Redis). Works with the `sid` cookie or `Authorization: Bearer`.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  static hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  get ttlMs(): number {
    return this.cfg.SESSION_TTL_HOURS * 3600 * 1000;
  }

  get cookieName(): string {
    return sessionCookieName(this.cfg.COOKIE_SECURE);
  }

  /** Staff need two-step sign-in (policy on) and have not set it up yet. */
  mfaSetupRequired(role: Role, totpEnabledAt: Date | null): boolean {
    return this.cfg.MFA_ENFORCE && role !== 'CANDIDATE' && !totpEnabledAt;
  }

  cookieOptions(): CookieSerializeOptions {
    return {
      httpOnly: true,
      secure: this.cfg.COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
      maxAge: Math.floor(this.ttlMs / 1000),
    };
  }

  extractToken(req: AppRequest): { value: string; viaBearer: boolean } | null {
    const header = String(req.headers.authorization ?? '');
    if (header.startsWith('Bearer ')) {
      const value = header.slice(7).trim();
      return value ? { value, viaBearer: true } : null;
    }
    const cookie = (req as unknown as { cookies?: Record<string, string | undefined> }).cookies?.[
      this.cookieName
    ];
    return cookie ? { value: cookie, viaBearer: false } : null;
  }

  async create(
    user: {
      id: string;
      username: string;
      role: Role;
      status: UserStatus;
      mustChangePassword: boolean;
      totpEnabledAt: Date | null;
    },
    meta: { ip?: string; userAgent?: string },
  ): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = SessionService.hashToken(token);
    const expiresAt = new Date(Date.now() + this.ttlMs);
    const s = await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
      },
    });
    await this.cache(tokenHash, {
      sessionId: s.id,
      userId: user.id,
      username: user.username,
      role: user.role,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      mfaSetupRequired: this.mfaSetupRequired(user.role, user.totpEnabledAt),
      createdAt: s.createdAt.getTime(),
      expiresAt: expiresAt.getTime(),
    });
    await this.enforceCap(user.id);
    return { token, sessionId: s.id, expiresAt };
  }

  /** Keeps only the newest SESSION_MAX_PER_USER sessions of an account (a stolen cookie cannot pile up forever). */
  private async enforceCap(userId: string): Promise<void> {
    const keep = this.cfg.SESSION_MAX_PER_USER;
    const stale = await this.prisma.session.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      skip: keep,
      select: { id: true, tokenHash: true },
    });
    if (stale.length === 0) return;
    await this.prisma.session.updateMany({
      where: { id: { in: stale.map((x) => x.id) } },
      data: { revokedAt: new Date() },
    });
    await this.redis.del(...stale.map((x) => cacheKey(x.tokenHash)));
  }

  async validate(token: string, viaBearer: boolean): Promise<AuthContext | null> {
    if (token.length > 200) return null;
    const tokenHash = SessionService.hashToken(token);
    let s = await this.readCache(tokenHash);
    if (!s) {
      const row = await this.prisma.session.findUnique({
        where: { tokenHash },
        include: { user: true },
      });
      if (!row || row.revokedAt || row.expiresAt.getTime() <= Date.now() || row.user.deletedAt) {
        return null;
      }
      s = {
        sessionId: row.id,
        userId: row.userId,
        username: row.user.username,
        role: row.user.role,
        status: row.user.status,
        mustChangePassword: row.user.mustChangePassword,
        mfaSetupRequired: this.mfaSetupRequired(row.user.role, row.user.totpEnabledAt),
        createdAt: row.createdAt.getTime(),
        expiresAt: row.expiresAt.getTime(),
      };
      await this.cache(tokenHash, s);
    }
    const now = Date.now();
    if ((s.status !== 'ACTIVE' && s.status !== 'PENDING_PAYMENT') || s.expiresAt <= now)
      return null;

    // Absolute limit: however active, a session ends N hours after sign-in.
    const hardEnd = (s.createdAt ?? now) + this.cfg.SESSION_ABSOLUTE_HOURS * 3600 * 1000;
    if (now >= hardEnd) {
      await this.revokeByHash(tokenHash);
      return null;
    }

    // Sliding expiry (never beyond the absolute limit).
    if (s.expiresAt - now < this.ttlMs - EXTEND_EVERY_MS) {
      const expiresAt = new Date(Math.min(now + this.ttlMs, hardEnd));
      const updated = await this.prisma.session.updateMany({
        where: { id: s.sessionId, revokedAt: null },
        data: { expiresAt, lastSeenAt: new Date(now) },
      });
      if (updated.count === 0) {
        await this.redis.del(cacheKey(tokenHash));
        return null;
      }
      s.expiresAt = expiresAt.getTime();
      await this.cache(tokenHash, s);
    }
    return { ...s, tokenHash, viaBearer };
  }

  async revokeByHash(tokenHash: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.redis.del(cacheKey(tokenHash));
  }

  /** Revokes every active session of a user (disable, password reset, explicit revoke). */
  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<number> {
    const active = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      select: { id: true, tokenHash: true },
    });
    if (active.length === 0) return 0;
    await this.prisma.session.updateMany({
      where: { id: { in: active.map((a) => a.id) } },
      data: { revokedAt: new Date() },
    });
    await this.redis.del(...active.map((a) => cacheKey(a.tokenHash)));
    return active.length;
  }

  /** Drops cached session snapshots so role/status/must-change changes apply immediately. */
  async invalidateUserCache(userId: string): Promise<void> {
    const active = await this.prisma.session.findMany({
      where: { userId, revokedAt: null },
      select: { tokenHash: true },
    });
    if (active.length) await this.redis.del(...active.map((a) => cacheKey(a.tokenHash)));
  }

  private async cache(tokenHash: string, s: CachedSession): Promise<void> {
    const ttl = Math.max(1, Math.min(CACHE_TTL_SEC, Math.floor((s.expiresAt - Date.now()) / 1000)));
    await this.redis.set(cacheKey(tokenHash), JSON.stringify(s), 'EX', ttl);
  }

  private async readCache(tokenHash: string): Promise<CachedSession | null> {
    const raw = await this.redis.get(cacheKey(tokenHash));
    return raw ? (JSON.parse(raw) as CachedSession) : null;
  }
}
