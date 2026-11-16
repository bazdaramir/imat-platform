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
import { SessionService } from './session.service';

const failKey = (u: string) => `fail:${u}`;
const lockKey = (u: string) => `lock:${u}`;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly limiter: RateLimitService,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async login(input: LoginInput, meta: { ip: string; userAgent?: string }) {
    const username = normalizeUsername(input.username);

    // Temporary lockout after N failures (checked first so the message is specific).
    const lockTtl = await this.redis.ttl(lockKey(username));
    if (lockTtl > 0) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.LOCKED_OUT,
        `Too many failed attempts. Try again in ${Math.ceil(lockTtl / 60)} minute(s).`,
        { retryAfterSec: lockTtl },
      );
    }

    // Rate limits: per username and per IP (§3.7).
    const [byUser, byIp] = await Promise.all([
      this.limiter.hit(`login:u:${username}`, this.cfg.RATE_LIMIT_LOGIN_USER_PER_MIN, 60),
      this.limiter.hit(`login:ip:${meta.ip}`, this.cfg.RATE_LIMIT_LOGIN_IP_PER_MIN, 60),
    ]);
    if (!byUser.allowed || !byIp.allowed) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many sign-in attempts. Please wait a minute and try again.',
        { retryAfterSec: Math.max(byUser.retryAfterSec, byIp.retryAfterSec) },
      );
    }

    const user = await this.prisma.user.findFirst({
      where: { username, deletedAt: null },
      include: userInclude,
    });
    const ok = user
      ? await this.passwords.verify(user.passwordHash, input.password)
      : await this.passwords.verifyDummy(input.password);

    await this.prisma.loginAttempt.create({
      data: { username, ip: meta.ip, success: ok && !!user },
    });

    if (!user || !ok) {
      await this.registerFailure(username);
      await this.audit.log({
        actorId: user?.id ?? null,
        action: 'auth.login_failed',
        entity: 'session',
        diff: { username, app: input.app },
        ip: meta.ip,
      });
      throw apiError(
        HttpStatus.UNAUTHORIZED,
        ErrorCodes.INVALID_CREDENTIALS,
        'Invalid username or password.',
      );
    }

    await this.redis.del(failKey(username));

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

    const me: MeDto = { user: toUserDto(user, user.role), region: this.cfg.REGION };
    return { session, me };
  }

  private async registerFailure(username: string): Promise<void> {
    const n = await this.redis.incr(failKey(username));
    if (n === 1) await this.redis.expire(failKey(username), this.cfg.LOCKOUT_MINUTES * 60 * 3);
    if (n >= this.cfg.LOCKOUT_FAILURES) {
      await this.redis.set(lockKey(username), '1', 'EX', this.cfg.LOCKOUT_MINUTES * 60);
      await this.redis.del(failKey(username));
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
    return { user: toUserDto(user, user.role), region: this.cfg.REGION };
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
