import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { IS_PUBLIC, ROLES_KEY } from '../src/common/decorators';
import { call, createUser, login, resetDb, startApp, TestCtx } from './helpers';

/**
 * Automatic authorization sweep: every route the API really exposes is discovered from the Nest metadata (so a
 * route added tomorrow is covered without anyone remembering to list it) and called with no session, with a
 * candidate session and with a designer session.
 */
let ctx: TestCtx;
let candidate: string;
let designer: string;

interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  isPublic: boolean;
  roles: string[] | undefined;
}
const NIL = '00000000-0000-7000-8000-000000000000';
const METHODS: Record<number, Route['method']> = {
  [RequestMethod.GET]: 'GET',
  [RequestMethod.POST]: 'POST',
  [RequestMethod.PUT]: 'PUT',
  [RequestMethod.PATCH]: 'PATCH',
  [RequestMethod.DELETE]: 'DELETE',
};
const join = (...p: (string | undefined)[]) =>
  '/' +
  p
    .flatMap((x) => (x ?? '').split('/'))
    .filter(Boolean)
    .join('/');

function discover(): Route[] {
  const reflector = new Reflector();
  const modules = ctx.app.get(ModulesContainer, { strict: false });
  const out: Route[] = [];
  const controllers = [...modules.values()].flatMap((m) => [...m.controllers.values()]);
  for (const w of controllers) {
    const cls = w.metatype as (new (...a: never[]) => unknown) | null;
    if (!cls) continue;
    const base = Reflect.getMetadata(PATH_METADATA, cls) as string | string[] | undefined;
    const proto = cls.prototype as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const handler = proto[name];
      if (typeof handler !== 'function' || name === 'constructor') continue;
      const m = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
      if (m === undefined || !(m in METHODS)) continue;
      const sub = Reflect.getMetadata(PATH_METADATA, handler) as string | string[] | undefined;
      const raw = join(Array.isArray(base) ? base[0] : base, Array.isArray(sub) ? sub[0] : sub);
      const path = raw.replace(/:[A-Za-z]+(\([^)]*\))?\??/g, NIL);
      const targets = [handler as never, cls as never];
      out.push({
        method: METHODS[m]!,
        path:
          path.startsWith('/internal') || /^\/(healthz|readyz|metrics)/.test(path)
            ? path
            : `/api/v1${path}`,
        isPublic: reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) === true,
        roles: reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, targets),
      });
    }
  }
  return out;
}

beforeAll(async () => {
  ctx = await startApp();
  await resetDb(ctx);
  await createUser(ctx, {
    username: 'designer',
    role: 'QUESTION_DESIGNER',
    phone: '+989120000002',
  });
  await createUser(ctx, { username: 'cand1' });
  designer = await login(ctx, 'designer', 'admin');
  candidate = await login(ctx, 'cand1', 'candidate');
});
afterAll(async () => {
  await ctx.app.close();
});

/** Routes that are meant to be reachable without a session. Anything new must be added here on purpose. */
const PUBLIC_ALLOWED = new Set([
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/logout',
  'GET /api/v1/public/config',
  'GET /api/v1/public/site',
  'GET /api/v1/public/registration',
  'GET /api/v1/public/captcha',
  'GET /api/v1/public/availability',
  'POST /api/v1/public/register',
  'POST /api/v1/public/csp-report', // browser-sent CSP violation reports: log only, 30/min/IP
  'GET /healthz',
  'GET /readyz',
  'GET /metrics', // blocked by nginx; 404 in single-service mode
]);

describe('route sweep', () => {
  it('finds the routes', () => {
    expect(discover().length).toBeGreaterThan(80);
  });

  it('only the intended routes are public', () => {
    const open = discover()
      .filter((r) => r.isPublic)
      .map((r) => `${r.method} ${r.path}`)
      .filter(
        (k) =>
          !PUBLIC_ALLOWED.has(k) &&
          !k.includes('/internal/') &&
          !k.includes('/api/v1/video/') /* HLS: guarded by the signed path token */,
      );
    expect(open).toEqual([]);
  });

  it('every non-public route answers 401 without a session', async () => {
    const bad: string[] = [];
    for (const r of discover().filter((x) => !x.isPublic)) {
      const res = await call(ctx, r.method, r.path, { body: r.method === 'GET' ? undefined : {} });
      if (res.status !== 401) bad.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(bad).toEqual([]);
  });

  it('a candidate gets 403 on every route restricted to staff', async () => {
    const bad: string[] = [];
    for (const r of discover().filter(
      (x) => !x.isPublic && x.roles && !x.roles.includes('CANDIDATE'),
    )) {
      const res = await call(ctx, r.method, r.path, {
        cookie: candidate,
        body: r.method === 'GET' ? undefined : {},
      });
      if (res.status !== 403) bad.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(bad).toEqual([]);
  });

  it('a designer gets 403 on every Super Admin-only route', async () => {
    const bad: string[] = [];
    for (const r of discover().filter(
      (x) => !x.isPublic && x.roles && x.roles.length > 0 && !x.roles.includes('QUESTION_DESIGNER'),
    )) {
      const res = await call(ctx, r.method, r.path, {
        cookie: designer,
        body: r.method === 'GET' ? undefined : {},
      });
      if (res.status !== 403) bad.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(bad).toEqual([]);
  });

  it('no /admin route is left without a role restriction', () => {
    const open = discover()
      .filter(
        (r) => !r.isPublic && r.path.startsWith('/api/v1/admin') && !(r.roles && r.roles.length),
      )
      .map((r) => `${r.method} ${r.path}`);
    expect(open).toEqual([]);
  });
});
