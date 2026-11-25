import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCodes, type Role } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { SessionService } from '../auth/session.service';
import {
  ALLOW_PENDING_MFA,
  ALLOW_PENDING_PASSWORD,
  ALLOW_PENDING_PAYMENT,
  IS_PUBLIC,
  ROLES_KEY,
  SKIP_RATE_LIMIT,
} from './decorators';
import { apiError, AppRequest } from './http';
import { RateLimitService } from './rate-limit.service';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF (§5.3): cookies are SameSite=Lax AND every mutating request must carry
 * `X-Requested-With` (cannot be set cross-site without a CORS preflight, which we never allow).
 * Bearer-token clients are not exposed to CSRF and are exempt.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (!MUTATING.has(req.method)) return true;
    if (String(req.headers.authorization ?? '').startsWith('Bearer ')) return true;
    if (req.url.startsWith('/api/v1/public/csp-report')) return true; // browser-sent violation reports, log-only
    if (req.url.startsWith('/internal/')) return true; // peer-to-peer, HMAC-authenticated (Stage 6)
    if (!req.headers['x-requested-with']) {
      throw apiError(HttpStatus.FORBIDDEN, ErrorCodes.CSRF, 'Missing X-Requested-With header.');
    }
    return true;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);

    const token = this.sessions.extractToken(req);
    if (token) {
      const auth = await this.sessions.validate(token.value, token.viaBearer);
      if (auth) req.auth = auth;
    }
    if (isPublic) return true;
    if (!req.auth) {
      throw apiError(HttpStatus.UNAUTHORIZED, ErrorCodes.UNAUTHENTICATED, 'Please sign in.');
    }
    const allowPayment = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PAYMENT, targets);
    if (req.auth.status === 'PENDING_PAYMENT' && !allowPayment) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        'REGISTRATION_PENDING',
        'Your registration is waiting for payment confirmation.',
      );
    }
    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets);
    if (req.auth.mustChangePassword && !allowPending) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ErrorCodes.PASSWORD_CHANGE_REQUIRED,
        'You must change your password before continuing.',
      );
    }
    const allowMfa = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_MFA, targets);
    if (req.auth.mfaSetupRequired && !allowMfa) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ErrorCodes.MFA_SETUP_REQUIRED,
        'Set up two-step sign-in before continuing.',
      );
    }
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (!req.auth || !roles.includes(req.auth.role)) {
      throw apiError(
        HttpStatus.FORBIDDEN,
        ErrorCodes.FORBIDDEN,
        'You do not have access to this resource.',
      );
    }
    return true;
  }
}

/** Generic per-session limit (§3.7: 100/min per session). Login has its own limits. */
@Injectable()
export class GenericRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (skip || !req.auth) return true;
    const r = await this.limiter.hit(
      `gen:${req.auth.sessionId}`,
      this.cfg.RATE_LIMIT_GENERIC_PER_MIN,
      60,
    );
    if (!r.allowed) {
      throw apiError(
        HttpStatus.TOO_MANY_REQUESTS,
        ErrorCodes.RATE_LIMITED,
        'Too many requests. Please slow down.',
        {
          retryAfterSec: r.retryAfterSec,
        },
      );
    }
    return true;
  }
}
