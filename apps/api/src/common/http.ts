import { HttpException, HttpStatus } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Role, UserStatus } from '@imat/shared';

export interface AuthContext {
  sessionId: string;
  tokenHash: string;
  userId: string;
  username: string;
  role: Role;
  status: UserStatus;
  mustChangePassword: boolean;
  /** Staff without two-step sign-in while the policy requires it: only the setup routes are open. */
  mfaSetupRequired: boolean;
  viaBearer: boolean;
}

export type AppRequest = FastifyRequest & { auth?: AuthContext };

/** Uniform error body: { statusCode, code, message, ...extra } */
export function apiError(
  status: HttpStatus | number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
): HttpException {
  return new HttpException({ statusCode: status, code, message, ...extra }, status);
}

export function clientIp(req: FastifyRequest): string {
  return req.ip ?? 'unknown';
}
