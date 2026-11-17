import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Worker } from 'bullmq';
import { ENV, Env } from '../config/env';
import { RedisConnections } from '../redis/redis.module';
import { QUEUE_VIDEO, Queues } from '../queue/queue.module';
import { VideoTranscoder } from './video.transcoder';

/** Worker side of Stage 7: one transcode at a time (ffmpeg is CPU-heavy). */
@Injectable()
export class VideoProcessor implements OnModuleInit, OnModuleDestroy {
  private worker: Worker | null = null;

  constructor(
    private readonly transcoder: VideoTranscoder,
    private readonly redis: RedisConnections,
    private readonly queues: Queues,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  onModuleInit(): void {
    if (!this.cfg.RUN_WORKER) return;
    this.worker = new Worker(
      QUEUE_VIDEO,
      async (job) => this.transcoder.run(String((job.data as { videoId: string }).videoId)),
      {
        prefix: this.queues.prefix,
        connection: this.redis.createBullConnection(),
        concurrency: 1,
        lockDuration: 10 * 60_000,
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
