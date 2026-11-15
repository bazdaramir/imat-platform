import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { QUEUE_IMPORTS, Queues } from '../queue/queue.module';
import { ImportsService } from './imports.service';

/** BullMQ consumer. Runs in the `worker` service (RUN_WORKER=true), or inline in dev/tests. */
@Injectable()
export class ImportsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ImportsProcessor.name);
  private worker: Worker | null = null;

  constructor(
    private readonly imports: ImportsService,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  onModuleInit(): void {
    if (!this.cfg.RUN_WORKER) return;
    this.worker = new Worker(
      QUEUE_IMPORTS,
      async (job) => {
        await this.imports.run((job.data as { jobId: string }).jobId);
      },
      { connection: this.redis.createBullConnection(), prefix: this.queues.prefix, concurrency: 1 },
    );
    this.worker.on('failed', (job, err) => this.log.error(`Job ${job?.id} failed: ${err.message}`));
    this.log.log('Imports worker started');
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
