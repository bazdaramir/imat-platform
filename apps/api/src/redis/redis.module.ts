import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import IORedis, { Redis } from 'ioredis';
import { ENV, Env } from '../config/env';

export const REDIS = Symbol('REDIS');

/** Owns every Redis connection so they all close on shutdown. */
@Injectable()
export class RedisConnections implements OnModuleDestroy {
  readonly main: Redis;
  private readonly extra: Redis[] = [];

  constructor(@Inject(ENV) private readonly cfg: Env) {
    this.main = new IORedis(cfg.REDIS_URL, { keyPrefix: cfg.REDIS_KEY_PREFIX, lazyConnect: false });
  }

  /** BullMQ needs its own connections without keyPrefix and with maxRetriesPerRequest=null. */
  createBullConnection(): Redis {
    const c = new IORedis(this.cfg.REDIS_URL, { maxRetriesPerRequest: null });
    this.extra.push(c);
    return c;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.main, ...this.extra].map((c) => c.quit()));
  }
}

@Global()
@Module({
  providers: [
    RedisConnections,
    { provide: REDIS, useFactory: (c: RedisConnections) => c.main, inject: [RedisConnections] },
  ],
  exports: [REDIS, RedisConnections],
})
export class RedisModule {}
