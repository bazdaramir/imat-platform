import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createServer as createTcp, type Server as TcpServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import * as argon2 from 'argon2';
import {
  call,
  createUser,
  login,
  multipart,
  PASSWORD,
  resetDb,
  startApp,
  TestCtx,
} from './helpers';
import { makeSmallPng } from './png';
import { resetEnvCache } from '../src/config/env';

let ctx: TestCtx;
let hook: Server;
let clam: TcpServer;
const received: { text: string }[] = [];

/** A tiny stand-in for clamd: answers FOUND when the stream contains the word EICAR, OK otherwise. */
function fakeClamd(): Promise<TcpServer> {
  return new Promise((resolve) => {
    const s = createTcp((sock) => {
      const chunks: Buffer[] = [];
      sock.on('data', (d) => {
        chunks.push(d);
        const all = Buffer.concat(chunks);
        // the stream ends with a zero-length chunk (4 zero bytes at the very end)
        if (all.length >= 4 && all.subarray(all.length - 4).equals(Buffer.alloc(4))) {
          sock.end(all.includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0');
        }
      });
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

beforeAll(async () => {
  hook = createServer((req, res) => {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => {
      received.push(JSON.parse(b));
      res.end('ok');
    });
  });
  await new Promise<void>((r) => hook.listen(0, '127.0.0.1', r));
  clam = await fakeClamd();
  process.env.ALERT_WEBHOOK_URL = `http://127.0.0.1:${(hook.address() as AddressInfo).port}/hook`;
  process.env.PASSWORD_PEPPER = 'test-pepper-0123456789-abcdefghijklmnopqrstuvwxyz';
  process.env.CLAMAV_HOST = '127.0.0.1';
  process.env.CLAMAV_PORT = String((clam.address() as AddressInfo).port);
  resetEnvCache();
  ctx = await startApp();
});
afterAll(async () => {
  await ctx.app.close();
  hook.close();
  clam.close();
  for (const k of ['ALERT_WEBHOOK_URL', 'PASSWORD_PEPPER', 'CLAMAV_HOST', 'CLAMAV_PORT'])
    delete process.env[k];
  resetEnvCache();
});
beforeEach(async () => {
  await resetDb(ctx);
  received.length = 0;
});

const waitHook = async (n = 1) => {
  for (let i = 0; i < 50 && received.length < n; i++) await new Promise((r) => setTimeout(r, 50));
};

describe('security alerts', () => {
  it('a new staff account raises an alert: log, audit row and webhook, once per subject', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const admin = await login(ctx, 'boss', 'admin');
    const r = await call(ctx, 'POST', '/api/v1/admin/users', {
      cookie: admin,
      body: {
        firstName: 'N',
        lastName: 'D',
        username: 'new.designer',
        role: 'QUESTION_DESIGNER',
        password: 'Gentle-Falcon-42',
      },
    });
    expect(r.status).toBe(201);
    await waitHook();
    expect(received).toHaveLength(1);
    expect(received[0]!.text).toMatch(/new staff account/i);
    expect(received[0]!.text).toContain('new.designer');
    const row = await ctx.prisma.auditLog.findFirst({
      where: { action: 'security.alert.admin_created' },
    });
    expect(row).toBeTruthy();
  });

  it("raising a candidate to staff and resetting someone's two-step both alert", async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const cand = await createUser(ctx, { username: 'cand1' });
    const admin = await login(ctx, 'boss', 'admin');
    const r = await call(ctx, 'PATCH', `/api/v1/admin/users/${cand.id}`, {
      cookie: admin,
      body: { role: 'QUESTION_DESIGNER' },
    });
    expect(r.status).toBe(200);
    await waitHook();
    expect(received.some((m) => /role was raised/i.test(m.text))).toBe(true);
    await call(ctx, 'POST', `/api/v1/admin/users/${cand.id}/reset-mfa`, { cookie: admin });
    await waitHook(2);
    expect(received.some((m) => /two-step sign-in was reset/i.test(m.text))).toBe(true);
  });

  it('a staff sign-in from an address never used before alerts; the same address does not', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const signIn = (ip: string) =>
      ctx.app
        .getHttpAdapter()
        .getInstance()
        .inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          remoteAddress: ip,
          headers: { 'x-requested-with': 'x', 'content-type': 'application/json' },
          payload: JSON.stringify({ username: 'boss', password: PASSWORD, app: 'admin' }),
        });
    expect((await signIn('10.1.1.1')).statusCode).toBe(200); // first ever: nothing to compare
    expect((await signIn('10.1.1.1')).statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(received).toHaveLength(0);
    expect((await signIn('10.2.2.2')).statusCode).toBe(200);
    await waitHook();
    expect(received.some((m) => /new address/i.test(m.text))).toBe(true);
  });
});

describe('password pepper', () => {
  it('an old (un-peppered) hash still signs in and is upgraded; new hashes need the pepper', async () => {
    const u = await createUser(ctx, { username: 'cand1' });
    expect(await argon2.verify(u.passwordHash, PASSWORD)).toBe(true); // legacy form
    await login(ctx, 'cand1', 'candidate');
    const after = await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    const secret = Buffer.from(process.env.PASSWORD_PEPPER!);
    expect(after.passwordHash).not.toBe(u.passwordHash);
    expect(await argon2.verify(after.passwordHash, PASSWORD, { secret })).toBe(true);
    expect(await argon2.verify(after.passwordHash, PASSWORD)).toBe(false); // a stolen database alone is not enough
    await login(ctx, 'cand1', 'candidate'); // and it keeps working
  });
});

describe('virus scan (clamd)', () => {
  const upload = async (admin: string, buf: Buffer) => {
    const mp = multipart('x.png', buf, 'image/png');
    return call(ctx, 'POST', '/api/v1/admin/media', {
      cookie: admin,
      payload: mp.payload,
      headers: mp.headers,
    });
  };

  it('a clean image passes, an infected one is refused, an unreachable scanner refuses too', async () => {
    await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
    const admin = await login(ctx, 'boss', 'admin');
    expect((await upload(admin, makeSmallPng())).status).toBe(201);
    const bad = await upload(admin, Buffer.concat([makeSmallPng(), Buffer.from('EICAR')]));
    expect(bad.status).toBe(422);
    expect(JSON.stringify(bad.body)).toMatch(/virus scanner/i);

    // scanner down: fail closed
    await new Promise<void>((r) => clam.close(() => r()));
    process.env.CLAMAV_PORT = '1';
    resetEnvCache();
    const down = await upload(admin, Buffer.concat([makeSmallPng(), Buffer.from('other')]));
    expect(down.status).toBe(503);
    clam = await fakeClamd();
  });
});
