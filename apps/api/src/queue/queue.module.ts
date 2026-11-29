import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';

export const QUEUE_IMPORTS = 'imports';
export const QUEUE_ATTEMPTS = 'attempts';
export const QUEUE_EXPORTS = 'exports';
export const QUEUE_VIDEO = 'video';
export const QUEUE_RECALCULATE = 'recalculate';

@Injectable()
export class Queues implements OnModuleDestroy {
  readonly imports: Queue;
  readonly attempts: Queue;
  readonly exports: Queue;
  readonly video: Queue;
  readonly recalculate: Queue;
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
    this.exports = new Queue(QUEUE_EXPORTS, {
      connection: redis.createBullConnection(),
      prefix: this.prefix,
      defaultJobOptions: { attempts: 2, removeOnComplete: 200, removeOnFail: 200 },
    });
    this.video = new Queue(QUEUE_VIDEO, {
      connection: redis.createBullConnection(),
      prefix: this.prefix,
      defaultJobOptions: { attempts: 1, removeOnComplete: 100, removeOnFail: 100 },
    });
    this.recalculate = new Queue(QUEUE_RECALCULATE, {
      connection: redis.createBullConnection(),
      prefix: this.prefix,
      defaultJobOptions: { attempts: 1, removeOnComplete: 100, removeOnFail: 100 },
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
    await this.exports.close();
    await this.video.close();
    await this.recalculate.close();
  }
}

@Global()
@Module({ providers: [Queues], exports: [Queues] })
export class QueueModule {}
