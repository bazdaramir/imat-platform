import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { Queues } from '../queue/queue.module';
import { SyncService } from './sync.service';

const QUEUE = 'sync';

/** Worker: runs a sync cycle every SYNC_INTERVAL_MS on the IR side (a cycle that is still running or backing off is skipped). */
@Injectable()
export class SyncProcessor implements OnModuleInit, OnModuleDestroy {
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly sync: SyncService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.cfg.RUN_WORKER || !this.sync.enabled) return;
    const base = { prefix: this.queues.prefix };
    this.queue = new Queue(QUEUE, { ...base, connection: this.redis.createBullConnection() });
    await this.queue.upsertJobScheduler(
      'cycle',
      { every: this.cfg.SYNC_INTERVAL_MS },
      { name: 'cycle', opts: { removeOnComplete: 10, removeOnFail: 10 } },
    );
    this.worker = new Worker(QUEUE, async () => void (await this.sync.tick()), {
      ...base,
      connection: this.redis.createBullConnection(),
      concurrency: 1,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
