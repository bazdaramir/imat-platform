import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { ENV, Env } from '../config/env';
import { registerNationalIdDecryptor } from '../users/user.mapper';

const VERSION = 1;

/**
 * National IDs are sensitive (CR1): AES-256-GCM at rest (random IV per value, authenticated), and a
 * separate keyed HMAC so uniqueness can be checked without decrypting anything. The two keys live in
 * the environment, not in the database — back them up separately from the DB.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;
  private readonly hmacKey: Buffer;

  constructor(@Inject(ENV) cfg: Env) {
    const k = Buffer.from(cfg.NATIONAL_ID_KEY, 'base64');
    // Accept any key material: stretch/shrink to exactly 32 bytes with SHA-256 when it is not already.
    this.key =
      k.length === 32 ? k : createHmac('sha256', 'imat-national-id-key').update(k).digest();
    this.hmacKey = Buffer.from(cfg.NATIONAL_ID_HMAC_KEY, 'utf8');
    registerNationalIdDecryptor((b) => this.decrypt(b));
  }

  /** [version(1) | iv(12) | tag(16) | ciphertext] */
  encrypt(plain: string): Uint8Array<ArrayBuffer> {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), body]));
  }

  decrypt(blob: Uint8Array): string {
    const b = Buffer.from(blob);
    if (b[0] !== VERSION) throw new Error('Unknown ciphertext version');
    const d = createDecipheriv('aes-256-gcm', this.key, b.subarray(1, 13));
    d.setAuthTag(b.subarray(13, 29));
    return Buffer.concat([d.update(b.subarray(29)), d.final()]).toString('utf8');
  }

  /** Deterministic keyed hash of an already-normalized national ID. */
  hmac(normalized: string): Uint8Array<ArrayBuffer> {
    return new Uint8Array(createHmac('sha256', this.hmacKey).update(`nid:${normalized}`).digest());
  }
}
