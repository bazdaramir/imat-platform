import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCodes, passwordProblem, type Role } from '@imat/shared';
import { apiError } from '../common/http';
import * as argon2 from 'argon2';
import { randomInt } from 'node:crypto';

/** Argon2id, OWASP-recommended parameters (19 MiB, t=2, p=1). */
const ARGON_OPTS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

// No ambiguous characters (0/O, 1/l/I) — passwords are often re-typed from Telegram messages.
const LOWER = 'abcdefghjkmnpqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const ALL = LOWER + UPPER + DIGITS;

/**
 * Caps concurrent Argon2 work per process (CR5). Each hash needs ~19 MiB and a thread; a login
 * burst (1,000 candidates within minutes) must queue instead of exhausting RAM/CPU. Excess logins
 * simply wait their turn — the per-user/IP rate limits still apply in front of this.
 */
class Gate {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  constructor(private readonly limit: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) await new Promise<void>((r) => this.waiting.push(r));
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }
}
const concurrency = Math.max(1, Number(process.env.ARGON2_CONCURRENCY) || 4);

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | null = null;
  private readonly gate = new Gate(concurrency);

  hash(password: string): Promise<string> {
    return this.gate.run(() => argon2.hash(password, ARGON_OPTS));
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await this.gate.run(() => argon2.verify(hash, password));
    } catch {
      return false;
    }
  }

  /** Burns comparable time when the user does not exist (no username enumeration via timing). */
  async verifyDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash('dummy-password-for-timing');
    await this.verify(await this.dummyHash, password);
    return false;
  }

  /** Rejects a password the policy does not allow for this role (staff 12+, no common or trivial passwords). */
  assertPolicy(role: Role, password: string, username?: string): void {
    const problem = passwordProblem(role, password, username);
    if (problem) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, problem, {
        issues: [{ path: 'password', message: problem }],
      });
    }
  }

  /** Staff get a longer generated password than candidates. */
  generateFor(role: Role): string {
    return this.generate(role === 'CANDIDATE' ? 10 : 16);
  }

  generate(length = 10): string {
    const pick = (set: string) => set[randomInt(set.length)]!;
    const chars = [pick(LOWER), pick(UPPER), pick(DIGITS)];
    while (chars.length < length) chars.push(pick(ALL));
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j]!, chars[i]!];
    }
    return chars.join('');
  }
}
