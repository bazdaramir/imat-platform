import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { QUEUE_EXPORTS, QUEUE_RECALCULATE, Queues } from '../queue/queue.module';
import { RecalculateService, type RecalculationJob } from '../results/recalculate.service';
import { ResultsService } from '../results/results.service';
import { ExportsService } from './exports.service';

const TICK_QUEUE = 'results-tick';

/** Worker side of Stage 5: export jobs (Excel/PDF) and the once-a-minute "release due results" tick. */
@Injectable()
export class ExportsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ExportsProcessor.name);
  private worker: Worker | null = null;
  private recalcWorker: Worker | null = null;
  private tickWorker: Worker | null = null;
  private tickQueue: Queue | null = null;

  constructor(
    private readonly exports: ExportsService,
    private readonly results: ResultsService,
    private readonly recalc: RecalculateService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.cfg.RUN_WORKER) return;
    const base = { prefix: this.queues.prefix };
    this.worker = new Worker(
      QUEUE_EXPORTS,
      async (job) => this.exports.run(String((job.data as { jobId: string }).jobId)),
      { ...base, connection: this.redis.createBullConnection(), concurrency: 1 },
    );
    this.recalcWorker = new Worker(
      QUEUE_RECALCULATE,
      async (job) => this.recalc.run(job.data as RecalculationJob),
      { ...base, connection: this.redis.createBullConnection(), concurrency: 1 },
    );
    this.tickQueue = new Queue(TICK_QUEUE, {
      ...base,
      connection: this.redis.createBullConnection(),
    });
    await this.tickQueue.upsertJobScheduler(
      'due',
      { every: 30_000 },
      { name: 'due', opts: { removeOnComplete: 20, removeOnFail: 20 } },
    );
    this.tickWorker = new Worker(
      TICK_QUEUE,
      async () => {
        const n = await this.results.publishDue();
        if (n) this.log.log(`Released results for ${n} exam(s)`);
      },
      { ...base, connection: this.redis.createBullConnection(), concurrency: 1 },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.recalcWorker?.close();
    await this.tickWorker?.close();
    await this.tickQueue?.close();
  }
}
