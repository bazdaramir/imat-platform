import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';
import { resetEnvCache } from '../src/config/env';

let ctx: TestCtx;
beforeAll(async () => {
  process.env.SESSION_MAX_PER_USER = '2';
  process.env.SESSION_ABSOLUTE_HOURS = '2';
  resetEnvCache();
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
  delete process.env.SESSION_MAX_PER_USER;
  delete process.env.SESSION_ABSOLUTE_HOURS;
  resetEnvCache();
});
beforeEach(async () => {
  await resetDb(ctx);
});

const me = (cookie: string) => call(ctx, 'GET', '/api/v1/auth/me', { cookie });

describe('session limits', () => {
  it('only the newest N sessions of an account stay valid', async () => {
    await createUser(ctx, { username: 'cand1' });
    const a = await login(ctx, 'cand1', 'candidate');
    const b = await login(ctx, 'cand1', 'candidate');
    const c = await login(ctx, 'cand1', 'candidate');
    expect((await me(a)).status).toBe(401); // the oldest was ended
    expect((await me(b)).status).toBe(200);
    expect((await me(c)).status).toBe(200);
  });

  it('a session ends at the absolute limit even when it is in constant use', async () => {
    const u = await createUser(ctx, { username: 'cand1' });
    const a = await login(ctx, 'cand1', 'candidate');
    expect((await me(a)).status).toBe(200);
    await ctx.prisma
      .$executeRaw`UPDATE sessions SET created_at = now() - interval '3 hours' WHERE user_id = ${u.id}::uuid`;
    // drop the cached snapshot so the stored creation time is read again
    const keys = await ctx.redis.keys(`${ctx.redis.options.keyPrefix ?? ''}sess:*`);
    const prefix = (ctx.redis.options.keyPrefix ?? '') as string;
    if (keys.length) await ctx.redis.del(...keys.map((k) => k.slice(prefix.length)));
    expect((await me(a)).status).toBe(401);
  });
});
