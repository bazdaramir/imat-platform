import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { Redis } from 'ioredis';
import { collectDefaultMetrics, register } from 'prom-client';
import type { PublicConfigDto } from '@imat/shared';
import { ENV, Env } from '../config/env';
import { Public, SkipRateLimit } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';

let metricsStarted = false;

@Controller()
@Public()
@SkipRateLimit()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly cfg: Env,
  ) {
    if (!metricsStarted) {
      collectDefaultMetrics({ prefix: 'imat_' });
      metricsStarted = true;
    }
  }

  /** Liveness: process is up. */
  @Get('healthz')
  healthz() {
    return { status: 'ok', region: this.cfg.REGION };
  }

  /** Readiness: DB + Redis reachable. */
  @Get('readyz')
  async readyz(@Res() reply: FastifyReply) {
    const checks: Record<string, string> = {};
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.db = 'ok';
    } catch {
      checks.db = 'down';
    }
    try {
      checks.redis = (await this.redis.ping()) === 'PONG' ? 'ok' : 'down';
    } catch {
      checks.redis = 'down';
    }
    const ok = Object.values(checks).every((v) => v === 'ok');
    reply
      .status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .send({ status: ok ? 'ok' : 'degraded', checks });
  }

  /** Prometheus metrics — internal only (blocked by Nginx). */
  @Get('metrics')
  async metrics(@Res() reply: FastifyReply) {
    // Without nginx in front (single-service deployments) there is nothing that hides this page.
    if (this.cfg.STATIC_DIR) return reply.code(404).send({ statusCode: 404, message: 'Not found' });
    reply.header('Content-Type', register.contentType).send(await register.metrics());
  }
}

@Controller('public')
@Public()
export class PublicController {
  constructor(
    @Inject(ENV) private readonly cfg: Env,
    private readonly prisma: PrismaService,
  ) {}

  /** Public, non-sensitive runtime config for the SPAs (region badge, cross-region link). */
  @Get('config')
  async config(): Promise<PublicConfigDto> {
    const ui = await this.prisma.setting.findUnique({ where: { key: 'ui.easter_eggs_enabled' } });
    return {
      region: this.cfg.REGION,
      brandName: this.cfg.BRAND_NAME,
      candidateUrl: this.cfg.PUBLIC_BASE_URL,
      adminUrl: this.cfg.ADMIN_BASE_URL,
      peerCandidateUrl: this.cfg.PEER_PUBLIC_URL || null,
      defaultTimeZone: this.cfg.TZ_DEFAULT,
      easterEggsEnabled: (ui?.value as { enabled?: boolean } | undefined)?.enabled !== false,
    };
  }
}
