import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { ENV, Env } from '../config/env';

/** Local-disk object storage (one VM per region; backed up with the DB volume). */
@Injectable()
export class StorageService {
  private readonly root: string;

  constructor(@Inject(ENV) cfg: Env) {
    this.root = path.resolve(cfg.STORAGE_DIR);
  }

  private resolve(key: string): string {
    const p = path.resolve(this.root, key);
    if (!p.startsWith(this.root + path.sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.resolve(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await fs.readFile(this.resolve(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
