import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { QUEUE_ATTEMPTS, Queues } from '../queue/queue.module';
import { AttemptsService } from './attempts.service';

const SWEEP_QUEUE = 'attempts-sweep';

/**
 * Auto-submit (§3.4): a delayed BullMQ job per attempt at `deadline + grace`, plus a 30 s sweep that
 * catches anything a lost job missed. Lazy finalization on reads means correctness never depends
 * on this worker running.
 */
@Injectable()
export class AttemptsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AttemptsProcessor.name);
  private worker: Worker | null = null;
  private sweepWorker: Worker | null = null;
  private sweepQueue: Queue | null = null;

  constructor(
    private readonly attempts: AttemptsService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.cfg.RUN_WORKER) return;
    const base = { prefix: this.queues.prefix };
    this.worker = new Worker(
      QUEUE_ATTEMPTS,
      async (job) => {
        const done = await this.attempts.finalizeExpired(String(job.data.attemptId));
        if (done) this.log.debug(`auto-submitted ${String(job.data.attemptId)}`);
      },
      { ...base, connection: this.redis.createBullConnection(), concurrency: 20 },
    );
    this.sweepQueue = new Queue(SWEEP_QUEUE, {
      ...base,
      connection: this.redis.createBullConnection(),
    });
    await this.sweepQueue.upsertJobScheduler(
      'sweep',
      { every: 30_000 },
      { name: 'sweep', opts: { removeOnComplete: 50, removeOnFail: 50 } },
    );
    this.sweepWorker = new Worker(
      SWEEP_QUEUE,
      async () => {
        const n = await this.attempts.sweepExpired();
        if (n) this.log.log(`Sweep auto-submitted ${n} expired attempt(s)`);
      },
      { ...base, connection: this.redis.createBullConnection(), concurrency: 1 },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.sweepWorker?.close();
    await this.sweepQueue?.close();
  }
}
