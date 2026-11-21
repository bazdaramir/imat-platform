import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { HASHED_ASSET, registerStaticSites, spaRewrite } from '../src/static-sites';

describe('single-service routing', () => {
  it('screens of the candidate app and of the admin app get their index.html', () => {
    expect(spaRewrite('GET', '/login')).toBe('/index.html');
    expect(spaRewrite('GET', '/exams/123/room?x=1')).toBe('/index.html');
    expect(spaRewrite('GET', '/')).toBe('/index.html');
    expect(spaRewrite('GET', '/admin')).toBe('/admin/index.html');
    expect(spaRewrite('GET', '/admin/question-bank/new')).toBe('/admin/index.html');
    expect(spaRewrite('HEAD', '/results')).toBe('/index.html');
  });
  it('leaves files, the API, health checks and every write alone', () => {
    expect(spaRewrite('GET', '/assets/logo.png')).toBe('/assets/logo.png');
    expect(spaRewrite('GET', '/admin/assets/index-abc.js')).toBe('/admin/assets/index-abc.js');
    expect(spaRewrite('GET', '/api/v1/auth/me')).toBe('/api/v1/auth/me');
    expect(spaRewrite('GET', '/healthz')).toBe('/healthz');
    expect(spaRewrite('GET', '/metrics')).toBe('/metrics');
    expect(spaRewrite('POST', '/login')).toBe('/login');
  });
});

describe('asset caching', () => {
  it('only content-hashed bundle files are immutable; brand images keep revalidating', () => {
    expect(HASHED_ASSET.test('/x/assets/index-B6b5d8JR.js')).toBe(true);
    expect(HASHED_ASSET.test('/x/assets/dark-island-Ab12Cd34.webp')).toBe(true);
    expect(HASHED_ASSET.test('/x/assets/logo.png')).toBe(false);
    expect(HASHED_ASSET.test('/x/assets/mascot/potato.webp')).toBe(false);
    expect(HASHED_ASSET.test('/x/assets/og-hero.jpg')).toBe(false);
  });
});

describe('serving the two web apps from one process', () => {
  it('serves the pages and files with the security and cache headers', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'static-'));
    mkdirSync(path.join(dir, 'assets'));
    mkdirSync(path.join(dir, 'admin'));
    writeFileSync(path.join(dir, 'index.html'), '<html>candidate</html>');
    writeFileSync(path.join(dir, 'admin', 'index.html'), '<html>admin</html>');
    writeFileSync(path.join(dir, 'assets', 'logo.png'), 'x');
    writeFileSync(path.join(dir, 'assets', 'index-AbCd1234.js'), 'x');
    const app = Fastify({ rewriteUrl: (r) => spaRewrite(r.method, r.url ?? '/') });
    await registerStaticSites({ getHttpAdapter: () => ({ getInstance: () => app }) } as never, dir);
    await app.ready();
    const home = await app.inject({ method: 'GET', url: '/login' });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('candidate');
    expect(home.headers['content-security-policy']).toContain("default-src 'self'");
    expect(home.headers['cache-control']).toBe('no-cache');
    expect((await app.inject({ method: 'GET', url: '/admin/question-bank' })).body).toContain(
      'admin',
    );
    expect(
      (await app.inject({ method: 'GET', url: '/assets/index-AbCd1234.js' })).headers[
        'cache-control'
      ],
    ).toContain('immutable');
    expect(
      (await app.inject({ method: 'GET', url: '/assets/logo.png' })).headers['cache-control'],
    ).toContain('must-revalidate');
    await app.close();
  });
});
