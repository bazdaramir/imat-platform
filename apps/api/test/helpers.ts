import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PrismaClient, Role } from '@prisma/client';
import type { Redis } from 'ioredis';
import * as argon2 from 'argon2';
import { resetEnvCache } from '../src/config/env';
import { createApp } from '../src/bootstrap';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';

export const PASSWORD = 'Password123';

export interface TestCtx {
  app: NestFastifyApplication;
  prisma: PrismaClient;
  redis: Redis;
}

export async function startApp(): Promise<TestCtx> {
  resetEnvCache();
  const app = await createApp({ logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return { app, prisma: app.get(PrismaService), redis: app.get(REDIS) };
}

const TABLES = [
  'attempts',
  'exam_access_rules',
  'exam_questions',
  'exam_sections',
  'exams',
  'question_tags',
  'question_versions',
  'questions',
  'source_exams',
  'audit_log',
  'sync_outbox',
  'login_attempts',
  'sessions',
  'user_tags',
  'import_jobs',
  'media',
  'exam_access_rules',
  'tags',
  'users',
];

export async function resetDb(ctx: TestCtx): Promise<void> {
  await ctx.prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} CASCADE`);
  // Only our own prefixed keys (REDIS_KEY_PREFIX=imat-test:).
  // ioredis does not apply keyPrefix to KEYS patterns; BullMQ keys are left alone.
  const prefix = (ctx.redis.options.keyPrefix ?? '') as string;
  const keys = (await ctx.redis.keys(`${prefix}*`)).filter((k) => !k.startsWith(`${prefix}bull:`));
  if (keys.length) await ctx.redis.del(...keys.map((k) => k.slice(prefix.length)));
}

let hashCache: string | null = null;
export async function createUser(
  ctx: TestCtx,
  data: Partial<{
    username: string;
    role: Role;
    status: 'ACTIVE' | 'DISABLED';
    mustChangePassword: boolean;
    phone: string | null;
  }> = {},
) {
  hashCache ??= await argon2.hash(PASSWORD, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
  });
  return ctx.prisma.user.create({
    data: {
      username: data.username ?? `user${Math.random().toString(36).slice(2, 8)}`,
      firstName: 'Test',
      lastName: 'User',
      role: data.role ?? 'CANDIDATE',
      status: data.status ?? 'ACTIVE',
      mustChangePassword: data.mustChangePassword ?? false,
      phoneE164: data.phone === undefined ? '+989121234567' : data.phone,
      passwordHash: hashCache,
    },
  });
}

export interface Res {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  headers: Record<string, string | string[] | undefined>;
  raw: Buffer;
}

export async function call(
  ctx: TestCtx,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  opts: {
    cookie?: string;
    bearer?: string;
    body?: unknown;
    csrf?: boolean;
    headers?: Record<string, string>;
    payload?: Buffer;
  } = {},
): Promise<Res> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.csrf !== false) headers['x-requested-with'] = 'XMLHttpRequest';
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  let payload: string | Buffer | undefined;
  if (opts.payload) payload = opts.payload;
  else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(opts.body);
  }
  const r = await ctx.app.getHttpAdapter().getInstance().inject({ method, url, headers, payload });
  let body: unknown = r.body;
  try {
    body = JSON.parse(r.body);
  } catch {
    /* non-JSON */
  }
  return { status: r.statusCode, body, headers: r.headers as Res['headers'], raw: r.rawPayload };
}

export function sessionCookie(res: Res): string {
  const set = res.headers['set-cookie'];
  const list = Array.isArray(set) ? set : set ? [set] : [];
  const sid = list.find((c) => c.startsWith('sid='));
  if (!sid) throw new Error(`no sid cookie (status ${res.status})`);
  return sid.split(';')[0]!;
}

export async function login(
  ctx: TestCtx,
  username: string,
  app: 'admin' | 'candidate',
  password = PASSWORD,
) {
  const r = await call(ctx, 'POST', '/api/v1/auth/login', { body: { username, password, app } });
  if (r.status !== 200) throw new Error(`login failed ${r.status} ${JSON.stringify(r.body)}`);
  return sessionCookie(r);
}

export function multipart(
  filename: string,
  content: Buffer,
  contentType: string,
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----imat' + Math.random().toString(16).slice(2);
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, content, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

export async function waitFor<T>(
  fn: () => Promise<T>,
  ok: (v: T) => boolean,
  timeoutMs = 60_000,
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (ok(v)) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 250));
  }
}
