import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import { ErrorCodes, type MfaStatusDto } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { RateLimitService } from '../common/rate-limit.service';
import { apiError, AuthContext } from '../common/http';
import { SecurityAlertService } from '../security/security-alert.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp';

const RECOVERY_COUNT = 10;
const PENDING_TTL_SEC = 10 * 60;
const pendingKey = (userId: string) => `mfa:pending:${userId}`;
const usedKey = (userId: string, step: number) => `mfa:used:${userId}:${step}`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** Recovery codes are typed by hand: lower-case, no dashes or spaces. */
const normalizeRecovery = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');

/**
 * Two-step sign-in for staff accounts (TOTP, RFC 6238), the control that keeps one leaked password from opening every
 * candidate record. The secret is encrypted at rest (AES-GCM, same key service as national IDs); recovery codes are
 * stored only as hashes and work once; a code that was accepted cannot be used again within its 30-second window.
 */
@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly limiter: RateLimitService,
    private readonly alerts: SecurityAlertService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  /** Status block for `/auth/me`; candidates have none. */
  statusOf(user: {
    role: string;
    totpEnabledAt: Date | null;
    totpRecoveryHashes: string[];
  }): MfaStatusDto | undefined {
    if (user.role === 'CANDIDATE') return undefined;
    return {
      enabled: !!user.totpEnabledAt,
      setupRequired: this.sessions.mfaSetupRequired(user.role as never, user.totpEnabledAt),
      enforced: this.cfg.MFA_ENFORCE,
      recoveryCodesLeft: user.totpRecoveryHashes.length,
    };
  }

  /** Guessing a 6-digit code through the signed-in routes: 10 tries per 5 minutes per account. */
  private async throttle(userId: string): Promise<void> {
    const r = await this.limiter.hit(`mfa:try:${userId}`, 10, 300);
    if (!r.allowed) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many attempts. Please wait a few minutes.',
        { retryAfterSec: r.retryAfterSec },
      );
    }
  }

  private async staffUser(auth: AuthContext) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.role === 'CANDIDATE') {
      throw apiError(HttpStatus.FORBIDDEN, ErrorCodes.FORBIDDEN, 'Two-step sign-in is for staff.');
    }
    return user;
  }

  /** Step 1: a fresh secret (kept only in Redis for 10 minutes until the first code proves the app has it). */
  async beginSetup(auth: AuthContext) {
    const user = await this.staffUser(auth);
    if (user.totpEnabledAt) {
      throw apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, 'Two-step sign-in is already on.');
    }
    const secret = generateTotpSecret();
    await this.redis.set(
      pendingKey(user.id),
      Buffer.from(this.crypto.encrypt(secret)).toString('base64'),
      'EX',
      PENDING_TTL_SEC,
    );
    return {
      secret,
      otpauthUrl: otpauthUrl(secret, user.username, this.cfg.BRAND_NAME),
    };
  }

  /** Step 2: the first code. Turns it on and returns the recovery codes (shown once). */
  async enable(auth: AuthContext, code: string, ip: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.staffUser(auth);
    if (user.totpEnabledAt) {
      throw apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, 'Two-step sign-in is already on.');
    }
    await this.throttle(user.id);
    const raw = await this.redis.get(pendingKey(user.id));
    if (!raw) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'The setup expired. Start again to get a new key.',
      );
    }
    const secret = this.crypto.decrypt(Buffer.from(raw, 'base64'));
    const step = verifyTotp(secret, code.replace(/\s/g, ''));
    if (step === null) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.MFA_INVALID,
        'That code is not right. Check the time on your phone and try the next code.',
      );
    }
    const recoveryCodes = this.newRecoveryCodes();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        totpSecretEnc: this.crypto.encrypt(secret),
        totpEnabledAt: new Date(),
        totpRecoveryHashes: recoveryCodes.map((c) => sha(normalizeRecovery(c))),
      },
    });
    await this.redis.del(pendingKey(user.id));
    await this.redis.set(usedKey(user.id, step), '1', 'EX', 120);
    await this.sessions.invalidateUserCache(user.id);
    await this.audit.log({
      actorId: user.id,
      action: 'auth.mfa_enabled',
      entity: 'user',
      entityId: user.id,
      ip,
    });
    return { recoveryCodes };
  }

  /** Turning it off is allowed only where the policy does not require it, and needs password + a current code. */
  async disable(auth: AuthContext, password: string, code: string, ip: string): Promise<void> {
    const user = await this.staffUser(auth);
    if (this.cfg.MFA_ENFORCE) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ErrorCodes.FORBIDDEN,
        'Staff accounts must keep two-step sign-in on. A Super Admin can reset it if you lost your device.',
      );
    }
    if (!user.totpEnabledAt) return;
    await this.throttle(user.id);
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.INVALID_CREDENTIALS,
        'Password is incorrect.',
      );
    }
    if (!(await this.verifyCode(user, code))) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.MFA_INVALID, 'That code is not right.');
    }
    await this.clear(user.id);
    await this.audit.log({
      actorId: user.id,
      action: 'auth.mfa_disabled',
      entity: 'user',
      entityId: user.id,
      ip,
    });
    await this.alerts.raise('mfa_disabled', { username: user.username }, { actorId: user.id, ip });
  }

  /** New set of recovery codes (the old ones stop working). Needs the password and a current code. */
  async regenerateRecovery(
    auth: AuthContext,
    password: string,
    code: string,
    ip: string,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.staffUser(auth);
    if (!user.totpEnabledAt) {
      throw apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, 'Two-step sign-in is not on.');
    }
    await this.throttle(user.id);
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.INVALID_CREDENTIALS,
        'Password is incorrect.',
      );
    }
    if (!(await this.verifyCode(user, code))) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.MFA_INVALID, 'That code is not right.');
    }
    const recoveryCodes = this.newRecoveryCodes();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpRecoveryHashes: recoveryCodes.map((c) => sha(normalizeRecovery(c))) },
    });
    await this.audit.log({
      actorId: user.id,
      action: 'auth.mfa_recovery_regenerated',
      entity: 'user',
      entityId: user.id,
      ip,
    });
    return { recoveryCodes };
  }

  /** A Super Admin clears someone's two-step sign-in (lost phone); they set it up again at their next sign-in. */
  async adminReset(userId: string, actor: { auth: AuthContext; ip: string }): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'User not found.');
    await this.clear(userId);
    await this.sessions.revokeAllForUser(
      userId,
      userId === actor.auth.userId ? actor.auth.sessionId : undefined,
    );
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'user.mfa_reset',
      entity: 'user',
      entityId: userId,
      ip: actor.ip,
    });
    await this.alerts.raise(
      'mfa_reset',
      { username: user.username, by: actor.auth.username },
      { actorId: actor.auth.userId, ip: actor.ip, subject: userId },
    );
  }

  /**
   * Sign-in check: a 6-digit code (each 30-second step works once) or a recovery code (works once, then is spent).
   * Returns false for anything else; the caller counts that as a failed attempt.
   */
  async verifyCode(
    user: {
      id: string;
      totpSecretEnc: Uint8Array | null;
      totpEnabledAt: Date | null;
      totpRecoveryHashes: string[];
    },
    codeRaw: string,
  ): Promise<boolean> {
    if (!user.totpSecretEnc || !user.totpEnabledAt) return false;
    const code = codeRaw.trim();
    if (/^\d{3}\s?\d{3}$/.test(code)) {
      const secret = this.crypto.decrypt(user.totpSecretEnc);
      const step = verifyTotp(secret, code.replace(/\s/g, ''));
      if (step === null) return false;
      // SET NX: the first caller with this step wins, a replay of the same code loses.
      const fresh = await this.redis.set(usedKey(user.id, step), '1', 'EX', 120, 'NX');
      return fresh === 'OK';
    }
    const h = sha(normalizeRecovery(code));
    if (!user.totpRecoveryHashes.includes(h)) return false;
    // Atomic spend: only the request that still finds the hash in the row removes it.
    const spent = await this.prisma.$executeRaw`
      UPDATE users SET totp_recovery_hashes = array_remove(totp_recovery_hashes, ${h})
      WHERE id = ${user.id}::uuid AND ${h} = ANY(totp_recovery_hashes)`;
    return spent === 1;
  }

  private async clear(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecretEnc: null, totpEnabledAt: null, totpRecoveryHashes: [] },
    });
    await this.redis.del(pendingKey(userId));
    await this.sessions.invalidateUserCache(userId);
  }

  private newRecoveryCodes(): string[] {
    return Array.from({ length: RECOVERY_COUNT }, () => {
      const h = randomBytes(5).toString('hex'); // 10 hex chars = 40 bits, single use
      return `${h.slice(0, 5)}-${h.slice(5)}`;
    });
  }
}
