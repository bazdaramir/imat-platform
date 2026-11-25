import type { Role } from './enums';

/** Staff can see everyone's data: they need a longer password than a candidate (OWASP ASVS 2.1.1: 12+). */
export const STAFF_PASSWORD_MIN_LENGTH = 12;

// The most used passwords (and their usual variants) are refused for everybody: they are the first thing guessed.
const COMMON = new Set(
  [
    'password',
    'password1',
    'password12',
    'password123',
    'password1234',
    'passw0rd',
    'p@ssw0rd',
    'qwerty',
    'qwerty12',
    'qwerty123',
    'qwertyuiop',
    'qwerty123456',
    '12345678',
    '123456789',
    '1234567890',
    '12345678910',
    '123456789012',
    '111111111111',
    'abc12345',
    'abcd1234',
    'abcd12345678',
    'iloveyou',
    'letmein1',
    'welcome1',
    'welcome123',
    'admin123',
    'admin1234',
    'admin12345',
    'administrator',
    'changeme',
    'changeme123',
    'demo12345',
    'demo123456',
    'test12345',
    'test123456',
    'loadtest123',
    'exam12345',
    'examabad',
    'examabad123',
    'imat12345',
    'imat123456',
    '1q2w3e4r',
    '1q2w3e4r5t',
    '1qaz2wsx',
    'zaq12wsx',
    'football1',
    'monkey123',
    'dragon123',
    'sunshine1',
    'master123',
    'superman1',
    'trustno1',
    'qazwsxedc',
    'asdfghjkl',
    'asdf1234',
    'zxcvbnm123',
  ].map((s) => s.toLowerCase()),
);

/** A run like aaaaaaaaaaaa, 123456789012 or abababababab. */
function isTrivial(p: string): boolean {
  if (/^(.)\1+$/.test(p)) return true;
  if (/^(.{1,3})\1{3,}$/.test(p)) return true;
  const digits = '01234567890123456789';
  const lower = p.toLowerCase();
  return (
    lower.length >= 6 && (digits.includes(lower) || [...digits].reverse().join('').includes(lower))
  );
}

/**
 * Returns what is wrong with a password, or null when it is acceptable for that role. Staff need 12+ characters;
 * everyone is refused common passwords, passwords equal to their username, and trivial runs.
 */
export function passwordProblem(role: Role, password: string, username?: string): string | null {
  const min = role === 'CANDIDATE' ? 8 : STAFF_PASSWORD_MIN_LENGTH;
  if (password.length < min) return `Password must be at least ${min} characters`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || isTrivial(password)) return 'That password is too easy to guess';
  if (username && lower.includes(username.toLowerCase()) && username.length >= 4)
    return 'Password must not contain the username';
  return null;
}
