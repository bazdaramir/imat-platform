import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { Queues } from '../queue/queue.module';
import { RatesService } from './rates.service';

const QUEUE = 'rates';

/** Worker: pulls the EUR rate every RATE_REFRESH_MINUTES (Navasan by default, Bonbast when its key is set). */
@Injectable()
export class RatesProcessor implements OnModuleInit, OnModuleDestroy {
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly rates: RatesService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.cfg.RUN_WORKER || !this.rates.automaticConfigured) return;
    const base = { prefix: this.queues.prefix };
    this.queue = new Queue(QUEUE, { ...base, connection: this.redis.createBullConnection() });
    await this.queue.upsertJobScheduler(
      'refresh',
      { every: this.cfg.RATE_REFRESH_MINUTES * 60_000 },
      { name: 'refresh', opts: { removeOnComplete: 20, removeOnFail: 20 } },
    );
    this.worker = new Worker(QUEUE, async () => void (await this.rates.refresh()), {
      ...base,
      connection: this.redis.createBullConnection(),
      concurrency: 1,
    });
    void this.rates.refresh(); // do not wait a full period for the first reading
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
