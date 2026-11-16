import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { Queues } from '../queue/queue.module';
import { ExamsService } from './exams.service';

const QUEUE = 'exam-lifecycle';

/**
 * Every minute: SCHEDULED → OPEN → CLOSED by the clock. Reads never depend on it (status is also
 * derived on read), so a stopped worker cannot open or close an exam at the wrong time.
 */
@Injectable()
export class LifecycleProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(LifecycleProcessor.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly exams: ExamsService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.cfg.RUN_WORKER) return;
    this.queue = new Queue(QUEUE, {
      connection: this.redis.createBullConnection(),
      prefix: this.queues.prefix,
    });
    await this.queue.upsertJobScheduler(
      'tick',
      { every: 60_000 },
      { name: 'tick', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(
      QUEUE,
      async () => {
        const r = await this.exams.lifecycleTick();
        if (r.opened || r.closed) this.log.log(`Exams opened: ${r.opened}, closed: ${r.closed}`);
      },
      { connection: this.redis.createBullConnection(), prefix: this.queues.prefix, concurrency: 1 },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
