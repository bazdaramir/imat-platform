import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { textDoc } from '@imat/content';
import { createApp } from '../src/bootstrap';
import { resetEnvCache } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { SyncService } from '../src/sync/sync.service';
import { SyncIngestService } from '../src/sync/sync-ingest.service';
import { ResultsService } from '../src/results/results.service';
import { signRequest, type SyncTransport } from '../src/sync/transport';
import { call, createUser, login, resetDb, type TestCtx } from './helpers';

const SECRET = 'test-sync-secret-test-sync-secret';
const BASE =
  process.env.TEST_DATABASE_URL ?? 'postgresql://imat:imat@localhost:5432/imat_test?schema=public';
const INTL_DB = BASE.replace('imat_test', 'imat_test_intl');
const HOUR = 3600_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

/** One region = one app with its own database, Redis namespace and storage folder. */
async function startRegion(env: Record<string, string>): Promise<TestCtx> {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(env)) saved[k] = process.env[k];
  Object.assign(process.env, env);
  try {
    resetEnvCache();
    const app = await createApp({ logger: false });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    return { app, prisma: app.get(PrismaService), redis: app.get(REDIS) };
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetEnvCache();
  }
}

/** The link between the regions, in-process, with the real HMAC signing and a switch to cut it. */
class Link implements SyncTransport {
  down = false;
  calls = 0;
  constructor(private readonly target: NestFastifyApplication) {}
  private async send<T>(method: 'GET' | 'POST', path: string, body: string): Promise<T> {
    if (this.down) throw new Error('link down');
    this.calls += 1;
    const ts = Date.now();
    const url = `/api/v1${path}`;
    const r = await this.target
      .getHttpAdapter()
      .getInstance()
      .inject({
        method,
        url,
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'imat-sync',
          'x-sync-timestamp': String(ts),
          'x-sync-signature': signRequest(SECRET, method, url, ts, body),
        },
        payload: method === 'POST' ? body : undefined,
      });
    if (r.statusCode >= 400)
      throw new Error(`peer answered ${r.statusCode}: ${r.body.slice(0, 200)}`);
    return JSON.parse(r.body) as T;
  }
  post<T>(path: string, body: unknown) {
    return this.send<T>('POST', path, JSON.stringify(body ?? {}));
  }
  get<T>(path: string, query: Record<string, string | number> = {}) {
    const q = new URLSearchParams(
      Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])),
    ).toString();
    return this.send<T>('GET', q ? `${path}?${q}` : path, '');
  }
}

let ir: TestCtx;
let intl: TestCtx;
let link: Link;
let sync: SyncService;
let admin: string;
let designer: string;
let subjectId: string;

beforeAll(async () => {
  ir = await startRegion({
    REGION: 'IR',
    PEER_URL: 'http://intl.invalid',
    PEER_PUBLIC_URL: 'https://intl.example',
    SYNC_SHARED_SECRET: SECRET,
    SYNC_INTERVAL_MS: '3600000',
    DATABASE_URL: BASE,
    REDIS_KEY_PREFIX: 'imat-test:',
    STORAGE_DIR: './storage-test',
  });
  intl = await startRegion({
    REGION: 'INTL',
    PEER_URL: '',
    PEER_PUBLIC_URL: 'https://ir.example',
    SYNC_SHARED_SECRET: SECRET,
    DATABASE_URL: INTL_DB,
    REDIS_KEY_PREFIX: 'imat-test-intl:',
    STORAGE_DIR: './storage-test-intl',
  });
  link = new Link(intl.app);
  sync = ir.app.get(SyncService);
  sync.setTransport(link);
});
afterAll(async () => {
  await ir.app.close();
  await intl.app.close();
});

const EXTRA =
  '"sync_state", "settings", "exam_region_overrides", "exam_ranking_runs", "subjects", "topics", "universities", "registration_plans"';
beforeEach(async () => {
  for (const c of [ir, intl]) {
    await resetDb(c);
    await c.prisma.$executeRawUnsafe(`TRUNCATE ${EXTRA} CASCADE`);
    await c.prisma.$executeRawUnsafe(`TRUNCATE "sync_outbox"`);
  }
  link.down = false;
  link.calls = 0;
  sync.setTransport(link);
  await createUser(ir, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ir, { username: 'designer', role: 'QUESTION_DESIGNER' });
  admin = await login(ir, 'boss', 'admin');
  designer = await login(ir, 'designer', 'admin');
  subjectId = (await ir.prisma.subject.create({ data: { code: 'PHYS', name: 'Physics' } })).id;
});

async function question(text: string): Promise<string> {
  const r = await call(ir, 'POST', '/api/v1/admin/questions', {
    cookie: designer,
    body: {
      topicId: subjectId,
      status: 'READY',
      stem: textDoc(text),
      options: ['A', 'B', 'C'].map((l) => ({ body: textDoc(l) })),
      correctIndex: 1,
    },
  });
  expect(r.status).toBe(201);
  return r.body.currentVersion.id;
}

/** A published exam, open now, with 2 questions. */
async function openExam(over: Record<string, unknown> = {}): Promise<string> {
  const v = [await question('Q1'), await question('Q2')];
  const e = (
    await call(ir, 'POST', '/api/v1/admin/exams', {
      cookie: admin,
      body: { mode: 'blank', title: 'Dual region exam' },
    })
  ).body;
  await call(ir, 'PUT', `/api/v1/admin/exams/${e.id}/structure`, {
    cookie: admin,
    body: { sections: [{ topicId: subjectId, title: 'Physics', questionVersionIds: v }] },
  });
  const p = await call(ir, 'PATCH', `/api/v1/admin/exams/${e.id}`, {
    cookie: admin,
    body: {
      windowStart: iso(-HOUR),
      windowEnd: iso(3 * HOUR),
      resultsReleaseAt: iso(4 * HOUR),
      durationMinutes: 60,
      ...over,
    },
  });
  expect(p.status).toBe(200);
  expect(
    (await call(ir, 'POST', `/api/v1/admin/exams/${e.id}/publish`, { cookie: admin })).status,
  ).toBe(200);
  return e.id;
}

async function play(ctx: TestCtx, user: string, examId: string, picks: number[]) {
  const cookie = await login(ctx, user, 'candidate');
  const s = await call(ctx, 'POST', `/api/v1/me/exams/${examId}/attempt`, { cookie });
  expect(s.status, `${user} start`).toBe(200);
  const qs = s.body.exam.sections[0].questions as { id: string; options: { id: string }[] }[];
  for (const [i, q] of qs.entries()) {
    const r = await call(ctx, 'PUT', `/api/v1/attempts/${s.body.attemptId}/answers/${q.id}`, {
      cookie,
      body: { optionId: q.options[picks[i]!]!.id, flagged: false, clientSeq: 1 },
    });
    expect(r.status).toBe(200);
  }
  expect(
    (await call(ctx, 'POST', `/api/v1/attempts/${s.body.attemptId}/submit`, { cookie })).status,
  ).toBe(200);
  return { cookie, attemptId: s.body.attemptId as string };
}

const counts = async (c: TestCtx) => ({
  attempts: await c.prisma.attempt.count(),
  answers: await c.prisma.attemptAnswer.count(),
  users: await c.prisma.user.count(),
  questions: await c.prisma.examQuestion.count(),
});

describe('replication IR → INTL', () => {
  it('copies master data, keeps national IDs on IR, and is idempotent', async () => {
    const irUser = await createUser(ir, { username: 'sara', role: 'CANDIDATE' });
    await ir.prisma.user.update({
      where: { id: irUser.id },
      data: { nationalIdEnc: new Uint8Array([1, 2, 3]), nationalIdHmac: new Uint8Array([4, 5, 6]) },
    });
    await createUser(ir, { username: 'giulia', role: 'CANDIDATE' });
    await ir.prisma.user.update({ where: { username: 'giulia' }, data: { homeRegion: 'INTL' } });
    const examId = await openExam();

    expect(await sync.enqueueSnapshot()).toBeGreaterThan(5);
    expect((await sync.tick(true)).ok).toBe(true);

    expect(await intl.prisma.user.count()).toBe(await ir.prisma.user.count());
    expect(await intl.prisma.examQuestion.count()).toBe(2);
    expect(await intl.prisma.questionVersion.count()).toBe(2);
    const onIntl = await intl.prisma.user.findUniqueOrThrow({ where: { username: 'sara' } });
    expect(onIntl.nationalIdEnc).toBeNull(); // national IDs never leave IR
    expect(onIntl.passwordHash).toBeTruthy(); // INTL candidates must be able to sign in
    expect((await intl.prisma.exam.findUniqueOrThrow({ where: { id: examId } })).title).toBe(
      'Dual region exam',
    );
    expect(await ir.prisma.syncOutbox.count()).toBe(0);

    const exam = await call(ir, 'GET', `/api/v1/admin/exams/${examId}`, { cookie: admin });
    expect(exam.body.syncedToIntl).toBe(true);

    // Running again, even with the whole snapshot re-queued, changes nothing.
    const before = await counts(intl);
    await sync.enqueueSnapshot();
    expect((await sync.tick(true)).ok).toBe(true);
    expect(await counts(intl)).toEqual(before);

    // A later edit on IR reaches INTL, an older copy never overwrites a newer one.
    await call(ir, 'PATCH', `/api/v1/admin/exams/${examId}`, {
      cookie: admin,
      body: { description: 'edited on IR' },
    });
    expect(
      (await call(ir, 'GET', `/api/v1/admin/exams/${examId}`, { cookie: admin })).body.syncedToIntl,
    ).toBe(false); // waiting in the outbox
    await sync.tick(true);
    expect((await intl.prisma.exam.findUniqueOrThrow({ where: { id: examId } })).description).toBe(
      'edited on IR',
    );
  });

  it('ingest rules: stale rows lose, deletes work, wrong entities are refused', async () => {
    const ing = intl.app.get(SyncIngestService);
    const tag = (name: string, updated: string) => ({
      id: 1,
      entity: 'tags',
      entityId: '0190a000-0000-7000-8000-0000000000aa',
      op: 'UPSERT' as const,
      payload: {
        id: '0190a000-0000-7000-8000-0000000000aa',
        name,
        color: null,
        description: null,
        created_at: updated,
        updated_at: updated,
      },
    });
    await ing.apply([tag('newer', '2026-06-02T00:00:00.000Z')], [], 'master');
    await ing.apply([tag('older', '2026-06-01T00:00:00.000Z')], [], 'master');
    expect((await intl.prisma.tag.findFirstOrThrow()).name).toBe('newer');
    await ing.apply([{ ...tag('x', '2026-06-03T00:00:00.000Z'), op: 'DELETE' }], [], 'master');
    expect(await intl.prisma.tag.count()).toBe(0);
    await expect(
      ing.apply(
        [
          {
            id: 2,
            entity: 'sessions',
            entityId: tag('a', 'x').entityId,
            op: 'UPSERT',
            payload: {},
          },
        ],
        [],
        'master',
      ),
    ).rejects.toThrow(/not accepted/);
    await expect(
      ing.apply([{ ...tag('a', '2026-06-01T00:00:00.000Z') }], [], 'attempts'),
    ).rejects.toThrow(/not accepted/);
  });

  it('the internal endpoints answer only to a correctly signed request from the peer', async () => {
    const url = '/api/v1/internal/sync/ingest';
    const body = JSON.stringify({ batch: [], files: [] });
    const send = (headers: Record<string, string>, payload = body, target = intl) =>
      call(target, 'POST', url, {
        headers: { 'content-type': 'application/json', ...headers },
        payload: Buffer.from(payload),
      });
    const ts = Date.now();
    const good = {
      'x-sync-timestamp': String(ts),
      'x-sync-signature': signRequest(SECRET, 'POST', url, ts, body),
    };
    expect((await send(good)).status).toBe(200);
    expect((await send({})).status).toBe(401); // unsigned
    expect((await send({ ...good, 'x-sync-signature': 'a'.repeat(64) })).status).toBe(401); // forged
    expect((await send(good, JSON.stringify({ batch: [{ x: 1 }] }))).status).toBe(401); // body changed after signing
    const old = ts - 10 * 60_000;
    expect(
      (
        await send({
          'x-sync-timestamp': String(old),
          'x-sync-signature': signRequest(SECRET, 'POST', url, old, body),
        })
      ).status,
    ).toBe(401); // replayed later
    // IR never accepts master data from anyone; INTL's feed is unreadable without a signature
    expect((await send(good, body, ir)).status).toBe(403);
    expect((await call(intl, 'GET', '/api/v1/internal/sync/attempts')).status).toBe(401);
    expect((await call(ir, 'GET', '/api/v1/admin/sync/status', { cookie: designer })).status).toBe(
      403,
    );
  });
});

describe('partition during an open exam, then heal (Stage 6 done-when)', () => {
  it('both sides keep serving; after healing nothing is lost or duplicated and the ranking becomes final', async () => {
    await createUser(ir, { username: 'sara', role: 'CANDIDATE' }); // IR-home
    await createUser(ir, { username: 'giulia', role: 'CANDIDATE' });
    await ir.prisma.user.update({ where: { username: 'giulia' }, data: { homeRegion: 'INTL' } });
    const examId = await openExam();
    await sync.enqueueSnapshot();
    expect((await sync.tick(true)).ok).toBe(true);

    // ── the link is cut while the exam is open ──
    link.down = true;
    const irPlay = await play(ir, 'sara', examId, [1, 1]); // 2 correct
    const intlPlay = await play(intl, 'giulia', examId, [1, 0]); // 1 correct, 1 wrong
    const failed = await sync.tick(true);
    expect(failed.ok).toBe(false);
    expect((await sync.status()).lastError).toContain('link down');
    expect(await ir.prisma.attempt.count()).toBe(1); // INTL's attempt is not here yet
    expect(await intl.prisma.attempt.count()).toBe(1);

    // an exam INTL already has cannot change while the link is down (both sides must stay identical)…
    await ir.prisma.syncState.update({
      where: { peer: 'peer' },
      data: { lastSuccessAt: new Date(Date.now() - HOUR) },
    });
    const frozen = await call(ir, 'PATCH', `/api/v1/admin/exams/${examId}`, {
      cookie: admin,
      body: { description: 'too early' },
    });
    expect(frozen.status).toBe(409);
    expect(frozen.body.code).toBe('LINK_DOWN');
    // …but drafts are IR-only and stay editable
    const draft = (
      await call(ir, 'POST', '/api/v1/admin/exams', {
        cookie: admin,
        body: { mode: 'blank', title: 'Draft' },
      })
    ).body;
    expect(
      (
        await call(ir, 'PATCH', `/api/v1/admin/exams/${draft.id}`, {
          cookie: admin,
          body: { description: 'fine' },
        })
      ).status,
    ).toBe(200);

    // ── the exam day ends; IR publishes on time without INTL's data ──
    await ir.prisma.setting.upsert({
      where: { key: 'sync.pullCompleteAt' },
      create: { key: 'sync.pullCompleteAt', value: new Date(Date.now() - 3 * HOUR).toISOString() },
      update: { value: new Date(Date.now() - 3 * HOUR).toISOString() },
    });
    await ir.prisma.exam.update({
      where: { id: examId },
      data: {
        windowStart: new Date(Date.now() - 5 * HOUR),
        windowEnd: new Date(Date.now() - 2 * HOUR),
        resultsReleaseAt: new Date(Date.now() - HOUR),
      },
    });
    expect(await ir.app.get(ResultsService).publishDue()).toBe(1);
    const prov = (await call(ir, 'GET', `/api/v1/me/results/${examId}`, { cookie: irPlay.cookie }))
      .body;
    expect(prov.rank).toMatchObject({ rank: 1, participants: 1, status: 'PROVISIONAL' });
    // INTL still has the old copy of the exam: nothing is released there before the link heals
    const early = await call(intl, 'GET', `/api/v1/me/results/${examId}`, {
      cookie: intlPlay.cookie,
    });
    expect(early.status).toBe(403);

    // ── the link heals ──
    link.down = false;
    const healed = await sync.tick(true);
    expect(healed.ok).toBe(true);

    // no lost, no duplicated attempts or answers; answers are identical on both sides
    expect(await ir.prisma.attempt.count()).toBe(2);
    expect(await intl.prisma.attempt.count()).toBe(1);
    expect(await ir.prisma.attemptAnswer.count()).toBe(4);
    const mine = await intl.prisma.attemptAnswer.findMany({
      where: { attemptId: intlPlay.attemptId },
      orderBy: { examQuestionId: 'asc' },
    });
    const theirs = await ir.prisma.attemptAnswer.findMany({
      where: { attemptId: intlPlay.attemptId },
      orderBy: { examQuestionId: 'asc' },
    });
    expect(theirs.map((a) => [a.examQuestionId, a.optionId, a.clientSeq])).toEqual(
      mine.map((a) => [a.examQuestionId, a.optionId, a.clientSeq]),
    );
    expect(
      (await ir.prisma.attempt.findUniqueOrThrow({ where: { id: intlPlay.attemptId } }))
        .submittedAt,
    ).not.toBeNull();

    // ranking: provisional run, then a final one over both regions
    const runs = await ir.prisma.examRankingRun.findMany({
      where: { examId },
      orderBy: { computedAt: 'asc' },
    });
    expect(runs.map((r) => [r.status, r.attemptsCount])).toEqual([
      ['PROVISIONAL', 1],
      ['FINAL', 2],
    ]);
    const fin = (await call(ir, 'GET', `/api/v1/me/results/${examId}`, { cookie: irPlay.cookie }))
      .body;
    expect(fin.rank).toMatchObject({ rank: 1, participants: 2, status: 'FINAL' });
    expect(fin.totalScore).toBe(3);

    // INTL's candidate now sees the released results with a final rank
    const abroad = (
      await call(intl, 'GET', `/api/v1/me/results/${examId}`, { cookie: intlPlay.cookie })
    ).body;
    expect(abroad).toMatchObject({ totalScore: 1.1, correct: 1, wrong: 1 });
    expect(abroad.rank).toMatchObject({ rank: 2, participants: 2, status: 'FINAL' });
    expect(abroad.rankPending).toBe(false);

    // repeating the cycle (or replaying the whole feed) changes nothing
    const snapshot = {
      ir: await counts(ir),
      intl: await counts(intl),
      runs: await ir.prisma.examRankingRun.count(),
    };
    await ir.prisma.setting.deleteMany({ where: { key: 'sync.cursors' } });
    expect((await sync.tick(true)).ok).toBe(true);
    expect({
      ir: await counts(ir),
      intl: await counts(intl),
      runs: await ir.prisma.examRankingRun.count(),
    }).toEqual(snapshot);
    expect(await ir.prisma.syncOutbox.count()).toBe(0);
  });

  it('WAIT_FOR_ALL_REGIONS hides the rank until the merge; a Super Admin can force it', async () => {
    await createUser(ir, { username: 'sara', role: 'CANDIDATE' });
    const examId = await openExam({ rankingPolicy: 'WAIT_FOR_ALL_REGIONS' });
    await sync.enqueueSnapshot();
    await sync.tick(true);
    const { cookie } = await play(ir, 'sara', examId, [1, 1]);
    link.down = true;
    // the last complete pull happened before the (time-travelled) window end
    await ir.prisma.setting.upsert({
      where: { key: 'sync.pullCompleteAt' },
      create: { key: 'sync.pullCompleteAt', value: new Date(Date.now() - 3 * HOUR).toISOString() },
      update: { value: new Date(Date.now() - 3 * HOUR).toISOString() },
    });
    await ir.prisma.exam.update({
      where: { id: examId },
      data: {
        windowStart: new Date(Date.now() - 5 * HOUR),
        windowEnd: new Date(Date.now() - 2 * HOUR),
        resultsReleaseAt: new Date(Date.now() - HOUR),
      },
    });
    await ir.app.get(ResultsService).publishDue();
    const hidden = (await call(ir, 'GET', `/api/v1/me/results/${examId}`, { cookie })).body;
    expect(hidden.rank).toBeNull();
    expect(hidden.rankPending).toBe(true);
    expect(hidden.totalScore).toBe(3); // the score itself is released on time
    await call(ir, 'POST', `/api/v1/admin/exams/${examId}/results/publish`, {
      cookie: admin,
      body: { force: true },
    });
    expect(
      (await call(ir, 'GET', `/api/v1/me/results/${examId}`, { cookie })).body.rank,
    ).toMatchObject({ rank: 1, status: 'FINAL' });
  });
});

describe('fairness after an outage (CR6)', () => {
  it('a region can be given more time: its candidates may still start, the results release moves for everyone', async () => {
    await createUser(ir, { username: 'sara', role: 'CANDIDATE' });
    await createUser(ir, { username: 'giulia', role: 'CANDIDATE' });
    await ir.prisma.user.update({ where: { username: 'giulia' }, data: { homeRegion: 'INTL' } });
    const examId = await openExam({ windowEnd: iso(HOUR), resultsReleaseAt: iso(HOUR) });
    await sync.enqueueSnapshot();
    await sync.tick(true);

    const bad = await call(ir, 'POST', `/api/v1/admin/exams/${examId}/region-overrides`, {
      cookie: admin,
      body: { region: 'INTL', windowEnd: iso(30 * 60_000), reason: 'link was down' },
    });
    expect(bad.status).toBe(400); // must be later than the current end
    expect(
      (
        await call(ir, 'POST', `/api/v1/admin/exams/${examId}/region-overrides`, {
          cookie: designer,
          body: { region: 'INTL', windowEnd: iso(3 * HOUR), reason: 'x y z' },
        })
      ).status,
    ).toBe(403);
    const ok = await call(ir, 'POST', `/api/v1/admin/exams/${examId}/region-overrides`, {
      cookie: admin,
      body: { region: 'INTL', windowEnd: iso(3 * HOUR), reason: 'link was down for 40 minutes' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.regionOverrides).toHaveLength(1);
    // results are never released while any region is still taking the exam
    expect(new Date(ok.body.resultsReleaseAt).getTime()).toBeGreaterThanOrEqual(
      Date.now() + 3 * HOUR - 5000,
    );
    expect(
      (await ir.prisma.auditLog.findMany({ where: { action: 'exam.region_override' } })).length,
    ).toBe(1);
    await sync.tick(true);
    expect(await intl.prisma.examRegionOverride.count()).toBe(1);

    // IR's window has passed, INTL's has not
    await ir.prisma.exam.update({
      where: { id: examId },
      data: {
        windowStart: new Date(Date.now() - 3 * HOUR),
        windowEnd: new Date(Date.now() - 10 * 60_000),
      },
    });
    await sync.tick(true);
    const irList = (
      await call(ir, 'GET', '/api/v1/me/exams', { cookie: await login(ir, 'sara', 'candidate') })
    ).body.items;
    expect(irList[0]).toMatchObject({ status: 'CLOSED', canStart: false });
    const intlList = (
      await call(intl, 'GET', '/api/v1/me/exams', {
        cookie: await login(intl, 'giulia', 'candidate'),
      })
    ).body.items;
    expect(intlList[0]).toMatchObject({ status: 'OPEN', canStart: true });
    const { attemptId } = await play(intl, 'giulia', examId, [1, 1]); // allowed on INTL
    const a = await intl.prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    const override = (await intl.prisma.examRegionOverride.findFirstOrThrow()).windowEndOverride;
    expect(a.deadlineAt.getTime()).toBeLessThanOrEqual(override.getTime());
    expect(a.deadlineAt.getTime()).toBeGreaterThan(Date.now() - 1000); // past IR's end
  });

  it('extra time for one candidate is audited, only for attempts on this server', async () => {
    await createUser(ir, { username: 'sara', role: 'CANDIDATE' });
    await createUser(ir, { username: 'giulia', role: 'CANDIDATE' });
    await ir.prisma.user.update({ where: { username: 'giulia' }, data: { homeRegion: 'INTL' } });
    const examId = await openExam();
    await sync.enqueueSnapshot();
    await sync.tick(true);
    const sara = await play(ir, 'sara', examId, [1, 1]);
    const giulia = await play(intl, 'giulia', examId, [1, 1]);
    await sync.tick(true);
    const ok = await call(ir, 'POST', `/api/v1/admin/attempts/${sara.attemptId}/extra-time`, {
      cookie: admin,
      body: { minutes: 15, reason: 'laptop crashed' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.extraMinutes).toBe(15);
    expect(
      (await ir.prisma.attempt.findUniqueOrThrow({ where: { id: sara.attemptId } })).submittedAt,
    ).toBeNull(); // reopened
    expect(
      (await ir.prisma.auditLog.findMany({ where: { action: 'attempt.extra_time' } })).length,
    ).toBe(1);
    const other = await call(ir, 'POST', `/api/v1/admin/attempts/${giulia.attemptId}/extra-time`, {
      cookie: admin,
      body: { minutes: 5, reason: 'lives on INTL' },
    });
    expect(other.status).toBe(409);
    expect(
      (
        await call(ir, 'POST', `/api/v1/admin/attempts/${sara.attemptId}/extra-time`, {
          cookie: admin,
          body: { minutes: 5, reason: '' },
        })
      ).status,
    ).toBe(400);
  });
});

describe('status for operators', () => {
  it('shows lag, link health, watermarks and clock skew', async () => {
    await createUser(ir, { username: 'sara', role: 'CANDIDATE' });
    await sync.enqueueSnapshot();
    expect(
      (await call(ir, 'GET', '/api/v1/admin/sync/status', { cookie: admin })).body.pendingOutbox,
    ).toBeGreaterThan(0);
    await sync.tick(true);
    const s = (await call(ir, 'GET', '/api/v1/admin/sync/status', { cookie: admin })).body;
    expect(s).toMatchObject({
      enabled: true,
      peerConfigured: true,
      linkHealthy: true,
      pendingOutbox: 0,
      lastError: null,
      clockOk: true,
    });
    expect(Math.abs(s.clockSkewMs)).toBeLessThan(1000);
    expect(s.lastPushedId).toBeGreaterThan(0);
    expect(s.pullCompleteAt).toBeTruthy();
  });
});
