import * as path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/** Vite puts a content hash in bundle file names (name-HASH.ext): only those may be cached for good. */
export const HASHED_ASSET = /-[A-Za-z0-9_-]{8,}.(js|css|woff2?|webp|png|jpe?g|svg|gif|mp4)$/;

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; report-uri /api/v1/public/csp-report";

/**
 * Single-service deployments (Render, a small VPS without nginx): the API also serves the two web apps.
 * `dir` holds the candidate app at its root and the admin app in `dir/admin`, exactly like the nginx image.
 * Same security headers as nginx; files with a hash in their name are cached for a year, pages never.
 */
export async function registerStaticSites(app: NestFastifyApplication, dir: string): Promise<void> {
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.register(
    fastifyStatic as never,
    {
      root: path.resolve(dir),
      prefix: '/',
      index: ['index.html'],
      wildcard: true,
      setHeaders(reply: { header(n: string, v: string): unknown }, filePath: string) {
        const html = filePath.endsWith('.html');
        reply.header(
          'Cache-Control',
          html
            ? 'no-cache'
            : HASHED_ASSET.test(filePath)
              ? 'public, max-age=31536000, immutable'
              : 'public, max-age=3600, must-revalidate',
        );
        if (html) {
          reply.header('Content-Security-Policy', CSP);
          reply.header('X-Frame-Options', 'DENY');
          reply.header('X-Content-Type-Options', 'nosniff');
          reply.header('Referrer-Policy', 'no-referrer');
          reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }
      },
    } as never,
  );
}

/**
 * Single-page apps: a GET for something that is not an API route and has no file extension is a screen of an
 * app, so it gets that app's index.html. Used as Fastify's rewriteUrl (it runs before routing; a hook would be too late).
 */
export function spaRewrite(method: string | undefined, url: string): string {
  if (method !== 'GET' && method !== 'HEAD') return url;
  const p = url.split('?')[0]!;
  if (/^\/(api|healthz|readyz|metrics)(\/|$)/.test(p) || /\.[A-Za-z0-9]+$/.test(p)) return url;
  return p === '/admin' || p.startsWith('/admin/') ? '/admin/index.html' : '/index.html';
}
