import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  bulkTagSchema,
  createUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserSchema,
  type CreateUserInput,
  type ListUsersQuery,
  type ResetPasswordInput,
  type UpdateUserInput,
} from '@imat/shared';
import { CurrentAuth, Roles } from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { MfaService } from '../auth/mfa.service';
import { UsersService } from './users.service';

/** User management — SUPER_ADMIN only (A1, A9). Designers get 403 on every route here. */
@Controller('admin/users')
@Roles('SUPER_ADMIN')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly mfa: MfaService,
  ) {}

  @Get()
  list(@Query(zod(listUsersQuerySchema)) q: ListUsersQuery, @CurrentAuth() auth: AuthContext) {
    return this.users.list(q, auth);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentAuth() auth: AuthContext) {
    return this.users.get(id, auth);
  }

  @Post()
  create(
    @Body(zod(createUserSchema)) body: CreateUserInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.create(body, { auth, ip: clientIp(req) });
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updateUserSchema)) body: UpdateUserInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.update(id, body, { auth, ip: clientIp(req) });
  }

  @Post('bulk-tags')
  @HttpCode(200)
  bulkTags(
    @Body(zod(bulkTagSchema))
    body: { userIds: string[]; tagIds: string[]; action: 'add' | 'remove' },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.bulkTags(body, { auth, ip: clientIp(req) });
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.setStatus(id, 'DISABLED', { auth, ip: clientIp(req) });
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.setStatus(id, 'ACTIVE', { auth, ip: clientIp(req) });
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(resetPasswordSchema)) body: ResetPasswordInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.resetPassword(id, { auth, ip: clientIp(req) }, body.password);
  }

  /** Lost phone: clears the account's two-step sign-in (it is set up again at the next sign-in). */
  @Post(':id/reset-mfa')
  @HttpCode(200)
  async resetMfa(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    await this.mfa.adminReset(id, { auth, ip: clientIp(req) });
    return { ok: true };
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.remove(id, { auth, ip: clientIp(req) });
  }

  @Post(':id/revoke-sessions')
  @HttpCode(200)
  revokeSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.users.revokeSessions(id, { auth, ip: clientIp(req) });
  }
}

/** Dashboard counters — visible to every admin role (contains no personal data). */
@Controller('admin/dashboard')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
export class DashboardController {
  constructor(private readonly users: UsersService) {}

  @Get()
  get() {
    return this.users.dashboard();
  }
}
