import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  changePasswordSchema,
  loginSchema,
  mfaCodeSchema,
  mfaDisableSchema,
  type LoginInput,
} from '@imat/shared';
import {
  AllowPendingMfa,
  AllowPendingPasswordChange,
  AllowPendingPayment,
  CurrentAuth,
  Public,
} from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { SessionService } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(zod(loginSchema)) body: LoginInput,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { session, me } = await this.auth.login(body, {
      ip: clientIp(req),
      userAgent: req.headers['user-agent'],
    });
    reply.setCookie(this.sessions.cookieName, session.token, this.sessions.cookieOptions());
    return {
      ...me,
      expiresAt: session.expiresAt.toISOString(),
      ...(body.issueBearerToken ? { token: session.token } : {}),
    };
  }

  @AllowPendingPayment()
  @Post('logout')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  @AllowPendingMfa()
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.auth.logout(auth, clientIp(req));
    reply.clearCookie(this.sessions.cookieName, { path: '/' });
    // The browser also drops cached pages, cookies and local storage of this site (nothing personal stays on a shared PC).
    reply.header('Clear-Site-Data', '"cache", "cookies", "storage"');
    return { ok: true };
  }

  @AllowPendingPayment()
  @Get('me')
  @AllowPendingPasswordChange()
  @AllowPendingMfa()
  me(@CurrentAuth() auth: AuthContext) {
    return this.auth.me(auth);
  }

  @Post('change-password')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  @AllowPendingMfa()
  changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body(zod(changePasswordSchema)) body: { currentPassword: string; newPassword: string },
    @Req() req: AppRequest,
  ) {
    return this.auth.changePassword(auth, body, clientIp(req));
  }

  // ── Two-step sign-in (staff) ──
  @Post('mfa/setup')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  @AllowPendingMfa()
  mfaSetup(@CurrentAuth() auth: AuthContext) {
    return this.mfa.beginSetup(auth);
  }

  @Post('mfa/enable')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  @AllowPendingMfa()
  mfaEnable(
    @CurrentAuth() auth: AuthContext,
    @Body(zod(mfaCodeSchema)) body: { code: string },
    @Req() req: AppRequest,
  ) {
    return this.mfa.enable(auth, body.code, clientIp(req));
  }

  @Post('mfa/disable')
  @HttpCode(200)
  async mfaDisable(
    @CurrentAuth() auth: AuthContext,
    @Body(zod(mfaDisableSchema)) body: { password: string; code: string },
    @Req() req: AppRequest,
  ) {
    await this.mfa.disable(auth, body.password, body.code, clientIp(req));
    return { ok: true };
  }

  @Post('mfa/recovery-codes')
  @HttpCode(200)
  mfaRecovery(
    @CurrentAuth() auth: AuthContext,
    @Body(zod(mfaDisableSchema)) body: { password: string; code: string },
    @Req() req: AppRequest,
  ) {
    return this.mfa.regenerateRecovery(auth, body.password, body.code, clientIp(req));
  }
}
