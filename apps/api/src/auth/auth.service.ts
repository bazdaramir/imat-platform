import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  ErrorCodes,
  normalizeUsername,
  roleAllowedInApp,
  type LoginInput,
  type MeDto,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';
import { AuditService } from '../audit/audit.service';
import { RateLimitService } from '../common/rate-limit.service';
import { apiError, AuthContext } from '../common/http';
import { toUserDto, userInclude } from '../users/user.mapper';
import { PasswordService } from './password.service';
import { MfaService } from './mfa.service';
import { SecurityAlertService } from '../security/security-alert.service';
import { SessionService } from './session.service';

// A lockout is per username AND address, so someone typing wrong passwords for a victim's username cannot lock
// the victim out from their own device. A much higher per-username threshold still stops a distributed guess.
const failKey = (u: string, ip: string) => `fail:${u}:${ip}`;
const lockKey = (u: string, ip: string) => `lock:${u}:${ip}`;
const failAnyKey = (u: string) => `fail:${u}`;
const lockAnyKey = (u: string) => `lock:${u}`;
const GLOBAL_FACTOR = 5;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly alerts: SecurityAlertService,
    private readonly limiter: RateLimitService,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async login(input: LoginInput, meta: { ip: string; userAgent?: string }) {
    const username = normalizeUsername(input.username);

    // Temporary lockout after N failures (checked first so the message is specific).
    const [a, b] = await Promise.all([
      this.redis.ttl(lockKey(username, meta.ip)),
      this.redis.ttl(lockAnyKey(username)),
    ]);
    const lockTtl = Math.max(a, b);
    if (lockTtl > 0) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.LOCKED_OUT,
        `Too many failed attempts. Try again in ${Math.ceil(lockTtl / 60)} minute(s).`,
        { retryAfterSec: lockTtl },
      );
    }

    // Rate limits: per username and per IP (§3.7).
    const perMin = this.cfg.RATE_LIMIT_LOGIN_USER_PER_MIN;
    const [byUser, byUserAny, byIp] = await Promise.all([
      this.limiter.hit(`login:u:${username}:${meta.ip}`, perMin, 60),
      // Many addresses guessing one username: a far higher ceiling that still stops a distributed attack.
      this.limiter.hit(`login:u:${username}`, perMin * GLOBAL_FACTOR * 4, 60),
      this.limiter.hit(`login:ip:${meta.ip}`, this.cfg.RATE_LIMIT_LOGIN_IP_PER_MIN, 60),
    ]);
    if (!byUser.allowed || !byUserAny.allowed || !byIp.allowed) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many sign-in attempts. Please wait a minute and try again.',
        {
          retryAfterSec: Math.max(
            byUser.retryAfterSec,
            byUserAny.retryAfterSec,
            byIp.retryAfterSec,
          ),
        },
      );
    }

    const user = await this.prisma.user.findFirst({
      where: { username, deletedAt: null },
      include: userInclude,
    });
    const check = user
      ? await this.passwords.verifyDetailed(user.passwordHash, input.password)
      : { ok: await this.passwords.verifyDummy(input.password), rehash: false };
    const ok = check.ok;

    await this.prisma.loginAttempt.create({
      data: { username, ip: meta.ip, success: ok && !!user },
    });

    if (!user || !ok) {
      await this.registerFailure(username, meta.ip);
      await this.audit.log({
        actorId: user?.id ?? null,
        action: 'auth.login_failed',
        entity: 'session',
        // A mistyped password pasted into the username box must not be written down: log only plausible usernames.
        diff: {
          username: /^[a-z0-9._-]{1,64}$/.test(username) ? username : '[not a username]',
          app: input.app,
        },
        ip: meta.ip,
      });
      throw apiError(
        HttpStatus.UNAUTHORIZED,
        ErrorCodes.INVALID_CREDENTIALS,
        'Invalid username or password.',
      );
    }

    if (
      user.status !== 'ACTIVE' &&
      !(user.status === 'PENDING_PAYMENT' && user.role === 'CANDIDATE')
    ) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ErrorCodes.ACCOUNT_DISABLED,
        'This account is disabled. Please contact the exam administrators.',
      );
    }
    if (input.app && !roleAllowedInApp(user.role, input.app)) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ErrorCodes.WRONG_APP,
        input.app === 'admin'
          ? 'This account cannot sign in to the admin panel. Candidates must use the exam site.'
          : 'Staff accounts cannot sign in here. Please use the admin panel.',
      );
    }

    // Two-step sign-in (staff). The failure counters are cleared only AFTER this step, so a right password cannot be
    // used to reset the lockout while guessing codes.
    if (user.role !== 'CANDIDATE' && user.totpEnabledAt) {
      if (!input.totpCode) {
        throw apiError(
          HttpStatus.UNAUTHORIZED,
          ErrorCodes.MFA_REQUIRED,
          'Enter the 6-digit code from your authenticator app.',
        );
      }
      if (!(await this.mfa.verifyCode(user, input.totpCode))) {
        await this.registerFailure(username, meta.ip);
        await this.audit.log({
          actorId: user.id,
          action: 'auth.mfa_failed',
          entity: 'session',
          diff: { app: input.app },
          ip: meta.ip,
        });
        throw apiError(
          HttpStatus.UNAUTHORIZED,
          ErrorCodes.MFA_INVALID,
          'That code is not right or was already used. Wait for the next code and try again.',
        );
      }
    }
    await this.redis.del(failKey(username, meta.ip));
    if (user.role !== 'CANDIDATE' && user.totpEnabledAt) {
      // a recovery code may just have been spent: report the real number left
      const fresh = await this.prisma.user.findUnique({
        where: { id: user.id },
        select: { totpRecoveryHashes: true },
      });
      if (fresh) user.totpRecoveryHashes = fresh.totpRecoveryHashes;
    }

    if (check.rehash) {
      // Pepper added after this password was set: store it in the new form now that we know the password.
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(input.password) },
      });
    }
    if (user.role !== 'CANDIDATE') await this.alertIfNewAddress(user, meta.ip);

    const session = await this.sessions.create(user, meta);
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({
      actorId: user.id,
      action: 'auth.login',
      entity: 'session',
      entityId: session.sessionId,
      diff: { app: input.app },
      ip: meta.ip,
    });

    const me: MeDto = {
      user: toUserDto(user, user.role),
      region: this.cfg.REGION,
      mfa: this.mfa.statusOf(user),
    };
    return { session, me };
  }

  /** A staff member signing in from an address none of their recent sessions used. */
  private async alertIfNewAddress(
    user: { id: string; username: string; role: string },
    ip: string,
  ): Promise<void> {
    const recent = await this.prisma.session.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { ip: true },
    });
    // The very first sign-in has nothing to compare with.
    if (recent.length > 0 && !recent.some((s) => s.ip === ip)) {
      await this.alerts.raise(
        'staff_new_ip',
        { username: user.username, role: user.role },
        { actorId: user.id, ip, subject: `${user.id}:${ip}` },
      );
    }
  }

  private async registerFailure(username: string, ip: string): Promise<void> {
    const window = this.cfg.LOCKOUT_MINUTES * 60;
    const n = await this.redis.incr(failKey(username, ip));
    if (n === 1) await this.redis.expire(failKey(username, ip), window * 3);
    if (n >= this.cfg.LOCKOUT_FAILURES) {
      const staff = await this.prisma.user.findFirst({
        where: { username, deletedAt: null, role: { not: 'CANDIDATE' } },
        select: { id: true },
      });
      if (staff)
        await this.alerts.raise(
          'staff_lockout',
          { username },
          { actorId: staff.id, ip, subject: username },
        );
      await this.redis.set(lockKey(username, ip), '1', 'EX', window);
      await this.redis.del(failKey(username, ip));
    }
    const all = await this.redis.incr(failAnyKey(username));
    if (all === 1) await this.redis.expire(failAnyKey(username), window * 3);
    if (all >= this.cfg.LOCKOUT_FAILURES * GLOBAL_FACTOR) {
      await this.redis.set(lockAnyKey(username), '1', 'EX', window);
      await this.redis.del(failAnyKey(username));
    }
  }

  async logout(auth: AuthContext, ip: string): Promise<void> {
    await this.sessions.revokeByHash(auth.tokenHash);
    await this.audit.log({
      actorId: auth.userId,
      action: 'auth.logout',
      entity: 'session',
      entityId: auth.sessionId,
      ip,
    });
  }

  async me(auth: AuthContext): Promise<MeDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      include: userInclude,
    });
    return {
      user: toUserDto(user, user.role),
      region: this.cfg.REGION,
      mfa: this.mfa.statusOf(user),
    };
  }

  async changePassword(
    auth: AuthContext,
    input: { currentPassword: string; newPassword: string },
    ip: string,
  ): Promise<MeDto> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.INVALID_CREDENTIALS,
        'Current password is incorrect.',
      );
    }
    this.passwords.assertPolicy(user.role, input.newPassword, user.username);
    if (input.currentPassword === input.newPassword) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'New password must differ from the current one.',
      );
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.passwords.hash(input.newPassword),
        mustChangePassword: false,
      },
    });
    // Other devices must sign in again; keep the current session.
    await this.sessions.revokeAllForUser(user.id, auth.sessionId);
    await this.sessions.invalidateUserCache(user.id);
    await this.audit.log({
      actorId: user.id,
      action: 'auth.change_password',
      entity: 'user',
      entityId: user.id,
      ip,
    });
    return this.me(auth);
  }
}
