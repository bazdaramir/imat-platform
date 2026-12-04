export const ROLES = ['SUPER_ADMIN', 'QUESTION_DESIGNER', 'CANDIDATE'] as const;
export type Role = (typeof ROLES)[number];
export const ADMIN_ROLES: readonly Role[] = ['SUPER_ADMIN', 'QUESTION_DESIGNER'];

export const USER_STATUSES = ['ACTIVE', 'DISABLED', 'PENDING_PAYMENT'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const REGIONS = ['IR', 'INTL'] as const;
export type Region = (typeof REGIONS)[number];

export const APP_AUDIENCES = ['admin', 'candidate'] as const;
export type AppAudience = (typeof APP_AUDIENCES)[number];

/** Both sections live on one domain: candidates at `/`, staff at `/admin/`. */
export const ADMIN_BASE_PATH = '/admin/';

export function homePathForRole(role: Role, mustChangePassword = false): string {
  const base = role === 'CANDIDATE' ? '/' : ADMIN_BASE_PATH;
  return mustChangePassword ? `${base}change-password` : base;
}

export function roleAllowedInApp(role: Role, app: AppAudience): boolean {
  return app === 'admin' ? ADMIN_ROLES.includes(role) : role === 'CANDIDATE';
}

export const JOB_STATUSES = [
  'PREVIEW',
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Machine-readable error codes returned in API error bodies (`code`). */
export const ErrorCodes = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  WRONG_APP: 'WRONG_APP',
  LOCKED_OUT: 'LOCKED_OUT',
  RATE_LIMITED: 'RATE_LIMITED',
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  CSRF: 'CSRF',
  VALIDATION: 'VALIDATION',
  CONFLICT: 'CONFLICT',
  NOT_FOUND: 'NOT_FOUND',
} as const;
