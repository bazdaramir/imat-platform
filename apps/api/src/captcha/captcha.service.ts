import { Inject, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Redis } from 'ioredis';
import { ENV, Env } from '../config/env';
import { REDIS } from '../redis/redis.module';

export interface CaptchaChallenge {
  algorithm: 'SHA-256';
  challenge: string;
  salt: string;
  maxnumber: number;
  signature: string;
}

const TTL_S = 10 * 60;

/**
 * Self-hosted proof-of-work captcha (ALTCHA-style, no foreign service, §2.2): the browser must find
 * `number` with sha256(salt + number) == challenge. The challenge is signed, expires, and can be used once.
 */
@Injectable()
export class CaptchaService {
  constructor(
    @Inject(ENV) private readonly cfg: Env,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private sign(challenge: string, salt: string): string {
    return createHmac('sha256', this.cfg.CAPTCHA_SECRET)
      .update(`${challenge}.${salt}`)
      .digest('hex');
  }

  create(): CaptchaChallenge {
    const expires = Math.floor(Date.now() / 1000) + TTL_S;
    const salt = `${randomBytes(12).toString('hex')}?expires=${expires}`;
    const number = randomInt(0, this.cfg.CAPTCHA_MAX_NUMBER + 1);
    const challenge = createHash('sha256').update(`${salt}${number}`).digest('hex');
    return {
      algorithm: 'SHA-256',
      challenge,
      salt,
      maxnumber: this.cfg.CAPTCHA_MAX_NUMBER,
      signature: this.sign(challenge, salt),
    };
  }

  /** `payload` is base64(JSON{algorithm,challenge,number,salt,signature}). Consumes the challenge. */
  async verify(payload: string): Promise<boolean> {
    let p: {
      algorithm?: string;
      challenge?: string;
      number?: number;
      salt?: string;
      signature?: string;
    };
    try {
      p = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    } catch {
      return false;
    }
    if (
      p.algorithm !== 'SHA-256' ||
      !p.challenge ||
      !p.salt ||
      !p.signature ||
      !Number.isInteger(p.number)
    )
      return false;
    if (p.number! < 0 || p.number! > this.cfg.CAPTCHA_MAX_NUMBER) return false;
    const want = Buffer.from(this.sign(p.challenge, p.salt));
    const got = Buffer.from(p.signature);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    const exp = Number(/expires=(\d+)/.exec(p.salt)?.[1]);
    if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    if (createHash('sha256').update(`${p.salt}${p.number}`).digest('hex') !== p.challenge)
      return false;
    // One use only.
    const fresh = await this.redis.set(`captcha:used:${p.signature}`, '1', 'EX', TTL_S + 60, 'NX');
    return fresh === 'OK';
  }
}
