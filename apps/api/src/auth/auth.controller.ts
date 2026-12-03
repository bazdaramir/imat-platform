import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { changePasswordSchema, loginSchema, type LoginInput } from '@imat/shared';
import {
  AllowPendingPasswordChange,
  AllowPendingPayment,
  CurrentAuth,
  Public,
} from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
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
  me(@CurrentAuth() auth: AuthContext) {
    return this.auth.me(auth);
  }

  @Post('change-password')
  @HttpCode(200)
  @AllowPendingPasswordChange()
  changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body(zod(changePasswordSchema)) body: { currentPassword: string; newPassword: string },
    @Req() req: AppRequest,
  ) {
    return this.auth.changePassword(auth, body, clientIp(req));
  }
}
