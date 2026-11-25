import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, startApp, TestCtx } from './helpers';

let ctx: TestCtx;
beforeAll(async () => {
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
});

describe('CSP violation reports', () => {
  it('are accepted without a session or CSRF header, answered 204 and never echoed', async () => {
    const r = await call(ctx, 'POST', '/api/v1/public/csp-report', {
      csrf: false,
      headers: { 'content-type': 'application/csp-report' },
      payload: Buffer.from(
        JSON.stringify({
          'csp-report': {
            'violated-directive': 'script-src',
            'blocked-uri': 'https://evil.example/x.js',
          },
        }),
      ),
    });
    expect(r.status).toBe(204);
    expect(r.raw.length).toBe(0);
  });

  it('garbage bodies do not crash it', async () => {
    const r = await call(ctx, 'POST', '/api/v1/public/csp-report', {
      csrf: false,
      headers: { 'content-type': 'application/reports+json' },
      payload: Buffer.from('{not json'),
    });
    expect(r.status).toBe(204);
  });
});
