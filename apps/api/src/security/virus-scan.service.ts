import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createConnection } from 'node:net';
import { ErrorCodes } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { apiError } from '../common/http';

/**
 * Optional ClamAV scan (clamd, INSTREAM protocol) of every uploaded file before it is processed. Switched on by
 * CLAMAV_HOST (the `av` compose profile starts a clamd container). When it is on and the scanner cannot answer, the
 * upload is REFUSED (fail closed): an unscanned file is never accepted silently.
 */
@Injectable()
export class VirusScanService {
  constructor(@Inject(ENV) private readonly cfg: Env) {}

  get enabled(): boolean {
    return !!this.cfg.CLAMAV_HOST;
  }

  /** Returns normally for a clean file; throws 422 for an infected one and 503 when the scanner is unavailable. */
  async assertClean(buf: Buffer): Promise<void> {
    if (!this.enabled) return;
    let answer: string;
    try {
      answer = await this.instream(buf);
    } catch {
      throw apiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'SCANNER_UNAVAILABLE',
        'The file scanner is not available right now. Please try again in a few minutes.',
      );
    }
    if (/FOUND/.test(answer)) {
      throw apiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCodes.VALIDATION,
        'This file was rejected by the virus scanner.',
      );
    }
    if (!/OK/.test(answer)) {
      throw apiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'SCANNER_UNAVAILABLE',
        'The file scanner gave no answer.',
      );
    }
  }

  private instream(buf: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const sock = createConnection({ host: this.cfg.CLAMAV_HOST, port: this.cfg.CLAMAV_PORT });
      const chunks: Buffer[] = [];
      const fail = (e: Error) => {
        sock.destroy();
        reject(e);
      };
      sock.setTimeout(20_000, () => fail(new Error('scanner timeout')));
      sock.on('error', fail);
      sock.on('data', (d) => chunks.push(d));
      sock.on('end', () =>
        resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim()),
      );
      sock.on('connect', () => {
        sock.write('zINSTREAM\0');
        for (let i = 0; i < buf.length; i += 64 * 1024) {
          const part = buf.subarray(i, i + 64 * 1024);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          sock.write(len);
          sock.write(part);
        }
        sock.write(Buffer.alloc(4)); // zero-length chunk ends the stream
      });
    });
  }
}
