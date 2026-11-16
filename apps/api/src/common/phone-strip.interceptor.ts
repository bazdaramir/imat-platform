import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, Observable } from 'rxjs';
import type { AppRequest } from './http';

const PHONE_KEYS = new Set(['phone', 'phoneE164', 'phone_e164']);
/** National ID (CR1): never leaves the server for non-Super-Admins, in any shape. */
const SENSITIVE_KEYS = new Set([
  'nationalId',
  'nationalIdMasked',
  'nationalIdEnc',
  'nationalIdHmac',
  'national_id_enc',
  'national_id_hmac',
]);

/** Removes phone fields recursively from any value. */
export function stripPhones<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripPhones(v)) as unknown as T;
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (PHONE_KEYS.has(k) || SENSITIVE_KEYS.has(k)) continue;
      out[k] = stripPhones(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Defence-in-depth for A9: only SUPER_ADMIN responses may ever contain a phone number.
 * (DTO mappers already omit it; this catches anything that slips through.)
 */
@Injectable()
export class PhoneStripInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    return next.handle().pipe(
      map((body) => {
        if (req.auth?.role === 'SUPER_ADMIN') return body;
        if (body === null || body === undefined || Buffer.isBuffer(body)) return body;
        if (typeof body === 'object' && typeof (body as { pipe?: unknown }).pipe === 'function')
          return body;
        return stripPhones(body);
      }),
    );
  }
}
