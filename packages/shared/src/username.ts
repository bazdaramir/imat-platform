import { normalizeDigits } from './digits';

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

/** trim → digits normalized → lowercase (§5.3). */
export function normalizeUsername(input: string): string {
  return normalizeDigits(String(input ?? ''))
    .trim()
    .toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_RE.test(username);
}

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
