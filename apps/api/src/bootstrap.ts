import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import { REDIS } from './redis/redis.module';
import { SecurityAlertService } from './security/security-alert.service';
import multipart from '@fastify/multipart';
import { AppModule } from './app.module';
import { env } from './config/env';
import { registerStaticSites, spaRewrite } from './static-sites';

/** Removes secrets that travel in URLs before they reach a log line. */
export function redactUrl(url: string): string {
  return url
    .replace(/(\/video\/[0-9a-f-]{36}\/)[^/?]+(\/)/i, '$1[token]$2')
    .replace(/\?.*$/, (q) => (q.length > 1 ? '?[query]' : ''));
}

/** Builds the HTTP app (used by main.ts and by integration tests). */
export async function createApp(opts: { logger?: boolean } = {}): Promise<NestFastifyApplication> {
  const cfg = env();
  const adapter = new FastifyAdapter({
    // nginx (a private-network hop) overwrites X-Forwarded-For with the real client address; nobody else is trusted,
    // so a client cannot invent its IP to dodge the per-IP limits or to forge the audit log.
    // Single-service mode: screens of the two web apps are answered with their index.html.
    ...(cfg.STATIC_DIR
      ? {
          rewriteUrl: (req: { method?: string; url?: string }) =>
            spaRewrite(req.method, req.url ?? '/'),
        }
      : {}),
    trustProxy: ['loopback', 'linklocal', 'uniquelocal'],
    bodyLimit: 1024 * 1024,
    logger:
      opts.logger === false || cfg.LOG_LEVEL === 'silent'
        ? false
        : {
            level: cfg.LOG_LEVEL,
            // Never log secrets (§3.7).
            redact: [
              'req.headers.cookie',
              'req.headers.authorization',
              'req.headers["x-sync-signature"]',
              'res.headers["set-cookie"]',
            ],
            // Short-lived tokens and signatures ride in URLs (video playlists, signed image links): keep them out of logs.
            serializers: {
              req(r: { method: string; url: string; hostname?: string; ip?: string }) {
                return {
                  method: r.method,
                  url: redactUrl(r.url),
                  host: r.hostname,
                  remoteAddress: r.ip,
                };
              },
            },
          },
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: opts.logger === false ? false : ['error', 'warn', 'log'],
    bufferLogs: false,
  });
  // Browsers post CSP violation reports with these content types (see the report-uri in the CSP).
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      ['application/csp-report', 'application/reports+json'],
      { parseAs: 'string', bodyLimit: 16 * 1024 },
      (_req: unknown, body: unknown, done: (e: Error | null, v?: unknown) => void) => {
        try {
          done(null, JSON.parse(String(body)));
        } catch {
          done(null, {});
        }
      },
    );
  // Sudden server errors are an attack or an outage: 20 responses with status 5xx within one minute raise an alert.
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onResponse', async (_req: unknown, reply: { statusCode: number }) => {
      if (reply.statusCode < 500) return;
      try {
        const redis = app.get(REDIS);
        const key = `err5xx:${Math.floor(Date.now() / 60_000)}`;
        const n = await redis.incr(key);
        if (n === 1) await redis.expire(key, 120);
        if (n === 20)
          await app
            .get(SecurityAlertService)
            .raise('error_spike', { perMinute: n }, { subject: 'all' });
      } catch {
        /* monitoring must never break a response */
      }
    });
  await app.register(cookie as never);
  await app.register(
    helmet as never,
    {
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    } as never,
  );
  await app.register(
    multipart as never,
    { limits: { fileSize: 10 * 1024 * 1024, files: 1 } } as never,
  );
  // API answers hold personal data: browsers and proxies must not keep them unless a route says otherwise
  // (media, video segments and exports set their own Cache-Control).
  app
    .getHttpAdapter()
    .getInstance()
    .addHook(
      'onSend',
      (
        _req: unknown,
        reply: { hasHeader(n: string): boolean; header(n: string, v: string): unknown },
        _payload: unknown,
        done: () => void,
      ) => {
        if (!reply.hasHeader('cache-control')) reply.header('Cache-Control', 'no-store');
        done();
      },
    );
  if (cfg.STATIC_DIR) await registerStaticSites(app, cfg.STATIC_DIR);
  app.setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz', 'metrics'] });
  app.enableShutdownHooks();
  return app;
}
