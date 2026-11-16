import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';

export const QUEUE_IMPORTS = 'imports';
export const QUEUE_ATTEMPTS = 'attempts';

@Injectable()
export class Queues implements OnModuleDestroy {
  readonly imports: Queue;
  readonly attempts: Queue;
  readonly prefix: string;

  constructor(redis: RedisConnections, @Inject(ENV) cfg: Env) {
    this.prefix = `${cfg.REDIS_KEY_PREFIX}bull`;
    this.imports = new Queue(QUEUE_IMPORTS, {
      connection: redis.createBullConnection(),
      prefix: this.prefix,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    });
    this.attempts = new Queue(QUEUE_ATTEMPTS, {
      connection: redis.createBullConnection(),
      prefix: this.prefix,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnFail: 1000,
      },
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.imports.close();
    await this.attempts.close();
  }
}

@Global()
@Module({ providers: [Queues], exports: [Queues] })
export class QueueModule {}
