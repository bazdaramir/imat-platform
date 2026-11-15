import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@imat/shared';
import type { AppRequest, AuthContext } from './http';

export const IS_PUBLIC = 'imat:isPublic';
export const ROLES_KEY = 'imat:roles';
export const ALLOW_PENDING_PASSWORD = 'imat:allowPendingPassword';
export const SKIP_RATE_LIMIT = 'imat:skipRateLimit';

/** Route does not require a session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route policy: only these roles may call it (RBAC, §3.7). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Route is reachable while `must_change_password` is still pending. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD, true);

export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT, true);

export const CurrentAuth = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AppRequest>();
  return req.auth as AuthContext;
});
