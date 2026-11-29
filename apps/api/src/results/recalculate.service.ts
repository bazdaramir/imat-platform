import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RecalculationDto } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { Queues } from '../queue/queue.module';
import { RedisConnections } from '../redis/redis.module';
import { ResultsService } from './results.service';

const key = (examId: string) => `recalc:${examId}`;
const IDLE: RecalculationDto = {
  state: 'IDLE',
  done: 0,
  total: 0,
  changed: null,
  republished: null,
  finishedAt: null,
};

export interface RecalculationJob {
  examId: string;
  userId: string;
  ip: string;
}

/**
 * "Recalculate results" runs on the worker with visible progress. Starting it again while it runs does nothing new;
 * running it again afterwards gives the same numbers (it always scores from the stored answers and the current key).
 */
@Injectable()
export class RecalculateService {
  private readonly log = new Logger(RecalculateService.name);

  constructor(
    private readonly results: ResultsService,
    private readonly queues: Queues,
    private readonly redis: RedisConnections,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  async status(examId: string): Promise<RecalculationDto> {
    const raw = await this.redis.main.get(key(examId));
    return raw ? (JSON.parse(raw) as RecalculationDto) : IDLE;
  }

  private async save(examId: string, s: RecalculationDto): Promise<void> {
    // a job that dies leaves its state behind for at most this long, then it can be started again
    const ttl = s.state === 'QUEUED' || s.state === 'RUNNING' ? 15 * 60 : 24 * 3600;
    await this.redis.main.set(key(examId), JSON.stringify(s), 'EX', ttl);
  }

  async start(job: RecalculationJob): Promise<RecalculationDto> {
    await this.results.assertExam(job.examId);
    const current = await this.status(job.examId);
    if (current.state === 'QUEUED' || current.state === 'RUNNING') return current;
    const queued: RecalculationDto = { ...IDLE, state: 'QUEUED' };
    await this.save(job.examId, queued);
    if (this.cfg.NODE_ENV !== 'production' && !this.cfg.RUN_WORKER) void this.run(job);
    else await this.queues.recalculate.add('recalculate', job);
    return queued;
  }

  /** Worker entry point. Never throws: the outcome is in the status. */
  async run(job: RecalculationJob): Promise<void> {
    const base: RecalculationDto = { ...IDLE, state: 'RUNNING' };
    await this.save(job.examId, base);
    try {
      let total = 0;
      const r = await this.results.recalculate(
        job.examId,
        { userId: job.userId, ip: job.ip },
        async (done, all) => {
          total = all;
          await this.save(job.examId, { ...base, done, total: all });
        },
      );
      await this.save(job.examId, {
        state: 'DONE',
        done: r.attempts,
        total: Math.max(total, r.attempts),
        changed: r.changed,
        republished: r.republished,
        finishedAt: new Date().toISOString(),
      });
    } catch (e) {
      this.log.error(`Recalculation of ${job.examId} failed: ${String(e)}`);
      await this.save(job.examId, {
        ...base,
        state: 'FAILED',
        finishedAt: new Date().toISOString(),
      });
    }
  }
}
