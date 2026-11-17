import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { ENV, Env } from '../src/config/env';
import { CryptoService } from '../src/common/crypto.service';
import { VideoTranscoder, videoDir } from '../src/videos/video.transcoder';
import { VideosService } from '../src/videos/videos.service';
import { call, createUser, login, resetDb, startApp, TestCtx, waitFor } from './helpers';

let ctx: TestCtx;
let admin: string;
let designer: string;
let cands: Record<string, string> = {};
let cfg: Env;
let tagId: string;

const NID = '0012345678';

/** Stands in for ffmpeg: writes the files the real transcoder would and marks the video ready. */
function fakeTranscode() {
  const tr = ctx.app.get(VideoTranscoder);
  vi.spyOn(tr, 'run').mockImplementation(async (id: string) => {
    const dir = videoDir(cfg, id);
    await fs.mkdir(path.join(dir, 'hls', '480p'), { recursive: true });
    await fs.writeFile(path.join(dir, 'key.bin'), Buffer.alloc(16, 7));
    await fs.writeFile(
      path.join(dir, 'hls', 'master.m3u8'),
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n480p/index.m3u8\n',
    );
    await fs.writeFile(path.join(dir, 'hls', '480p', 'index.m3u8'), '#EXTM3U\nseg0000.ts\n');
    await fs.writeFile(path.join(dir, 'hls', '480p', 'seg0000.ts'), Buffer.from('TS'));
    await ctx.prisma.video.update({
      where: { id },
      data: { status: 'READY', durationS: 12, storagePrefix: `videos/${id}` },
    });
  });
}

function upload(
  cookie: string,
  meta: unknown,
  filename = 'analysis.mp4',
  bytes = Buffer.from('x'),
) {
  const b = '----vid' + Math.random().toString(16).slice(2);
  const payload = Buffer.concat([
    Buffer.from(
      `--${b}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n${JSON.stringify(meta)}\r\n` +
        `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: video/mp4\r\n\r\n`,
    ),
    bytes,
    Buffer.from(`\r\n--${b}--\r\n`),
  ]);
  return call(ctx, 'POST', '/api/v1/admin/videos', {
    cookie,
    payload,
    headers: { 'content-type': `multipart/form-data; boundary=${b}` },
  });
}

async function ready(meta: Record<string, unknown>) {
  const r = await upload(admin, { title: 'Analysis', accessTagIds: [], ...meta });
  expect(r.status).toBe(201);
  await waitFor(
    () => ctx.prisma.video.findUniqueOrThrow({ where: { id: r.body.id } }),
    (v) => v.status === 'READY',
    15_000,
  );
  return r.body.id as string;
}

beforeAll(async () => {
  ctx = await startApp();
  cfg = ctx.app.get(ENV);
  fakeTranscode();
});
afterAll(async () => {
  vi.restoreAllMocks();
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx);
  await ctx.prisma.video.deleteMany();
  await fs.rm(path.resolve(cfg.STORAGE_DIR, 'videos'), { recursive: true, force: true });
  await ctx.prisma.setting.deleteMany({ where: { key: 'video' } });
  await createUser(ctx, { username: 'boss', role: 'SUPER_ADMIN' });
  await createUser(ctx, { username: 'designer', role: 'QUESTION_DESIGNER' });
  const sara = await createUser(ctx, { username: 'sara' });
  await createUser(ctx, { username: 'omid' });
  await ctx.prisma.user.update({
    where: { id: sara.id },
    data: {
      firstName: 'Sara',
      lastName: 'Ahmadi',
      nationalIdEnc: ctx.app.get(CryptoService).encrypt(NID),
    },
  });
  admin = await login(ctx, 'boss', 'admin');
  designer = await login(ctx, 'designer', 'admin');
  cands = {
    sara: await login(ctx, 'sara', 'candidate'),
    omid: await login(ctx, 'omid', 'candidate'),
  };
  tagId = (await ctx.prisma.tag.create({ data: { name: `vip-${Date.now()}` } })).id;
  await ctx.prisma.userTag.create({ data: { userId: sara.id, tagId } });
});

describe('video upload and processing (CR-01 §8)', () => {
  it('only a Super Admin manages videos; the upload is checked', async () => {
    expect((await upload(designer, { title: 'x' })).status).toBe(403);
    expect((await upload(cands.sara!, { title: 'x' })).status).toBe(403);
    expect((await call(ctx, 'GET', '/api/v1/admin/videos', { cookie: designer })).status).toBe(403);
    expect((await upload(admin, { title: 'x' }, 'notes.txt')).status).toBe(400);
    expect((await upload(admin, { title: '' })).status).toBe(400);
    expect(
      (await upload(admin, { title: 'x', accessTagIds: ['00000000-0000-7000-8000-000000000000'] }))
        .status,
    ).toBe(400);
    expect(await ctx.prisma.video.count()).toBe(0);
  });

  it('uploads, processes, and is not published until the admin says so', async () => {
    const id = await ready({ title: 'Exam 5 analysis', accessTagIds: [tagId] });
    const v = (await call(ctx, 'GET', `/api/v1/admin/videos/${id}`, { cookie: admin })).body;
    expect(v).toMatchObject({
      status: 'READY',
      published: false,
      durationS: 12,
      sourceName: 'analysis.mp4',
    });
    expect(v.accessTags).toHaveLength(1);
    // Unpublished: invisible to candidates.
    const mine = await call(ctx, 'GET', '/api/v1/me/videos', { cookie: cands.sara });
    expect(mine.body).toEqual([]);
    const pub = await call(ctx, 'PATCH', `/api/v1/admin/videos/${id}`, {
      cookie: admin,
      body: { published: true },
    });
    expect(pub.status).toBe(200);
    expect((await call(ctx, 'GET', '/api/v1/me/videos', { cookie: cands.sara })).body).toHaveLength(
      1,
    );
  });

  it('cannot publish a video that is not ready; a failed one can be retried', async () => {
    const fail = vi
      .spyOn(ctx.app.get(VideoTranscoder), 'run')
      .mockImplementationOnce(async (id: string) => {
        await ctx.prisma.video.update({ where: { id }, data: { status: 'FAILED', error: 'boom' } });
      });
    const r = await upload(admin, { title: 'Bad', accessTagIds: [] });
    const id = r.body.id as string;
    await waitFor(
      () => ctx.prisma.video.findUniqueOrThrow({ where: { id } }),
      (v) => v.status === 'FAILED',
      15_000,
    );
    expect(
      (
        await call(ctx, 'PATCH', `/api/v1/admin/videos/${id}`, {
          cookie: admin,
          body: { published: true },
        })
      ).status,
    ).toBe(409);
    // The fake never removes the source, so a retry is possible; this time it succeeds.
    await fs.writeFile(path.join(videoDir(cfg, id), 'source.mp4'), 'x');
    expect(
      (await call(ctx, 'POST', `/api/v1/admin/videos/${id}/retry`, { cookie: admin })).status,
    ).toBe(201);
    await waitFor(
      () => ctx.prisma.video.findUniqueOrThrow({ where: { id } }),
      (v) => v.status === 'READY',
      15_000,
    );
    fail.mockRestore();
    fakeTranscode();
  });

  it('deleting removes the files', async () => {
    const id = await ready({ title: 'Gone' });
    expect(await fs.stat(videoDir(cfg, id))).toBeTruthy();
    expect(
      (await call(ctx, 'DELETE', `/api/v1/admin/videos/${id}`, { cookie: admin })).status,
    ).toBe(200);
    await expect(fs.stat(videoDir(cfg, id))).rejects.toThrow();
    expect(await ctx.prisma.video.count()).toBe(0);
  });
});

describe('who may watch, and the watermark', () => {
  it('tag rule: only tagged candidates; everyone else gets a plain 404', async () => {
    const id = await ready({ accessTagIds: [tagId], published: true });
    const sara = await call(ctx, 'POST', `/api/v1/videos/${id}/session`, {
      cookie: cands.sara,
      body: {},
    });
    expect(sara.status).toBe(201);
    const omid = await call(ctx, 'POST', `/api/v1/videos/${id}/session`, {
      cookie: cands.omid,
      body: {},
    });
    expect(omid.status).toBe(404);
    expect((await call(ctx, 'GET', '/api/v1/me/videos', { cookie: cands.omid })).body).toEqual([]);
    expect((await call(ctx, 'GET', `/api/v1/video/${id}/key`, { cookie: cands.omid })).status).toBe(
      404,
    );
    // A video without any rule is not shown to candidates at all.
    const open = await ready({ published: true });
    expect(
      (await call(ctx, 'POST', `/api/v1/videos/${open}/session`, { cookie: cands.sara, body: {} }))
        .status,
    ).toBe(404);
  });

  it('exam rule: a candidate who is enabled for the exam may watch', async () => {
    const boss = await ctx.prisma.user.findFirstOrThrow({ where: { username: 'boss' } });
    const sara = await ctx.prisma.user.findFirstOrThrow({ where: { username: 'sara' } });
    const exam = await ctx.prisma.exam.create({
      data: {
        title: 'Mock 9',
        windowStart: new Date(Date.now() + 86400_000),
        windowEnd: new Date(Date.now() + 2 * 86400_000),
        durationMinutes: 60,
        status: 'SCHEDULED',
        accessMode: 'OPT_IN',
        createdById: boss.id,
        accessRules: { create: [{ userId: sara.id }] },
      },
    });
    const id = await ready({ accessExamId: exam.id, published: true });
    expect(
      (await call(ctx, 'POST', `/api/v1/videos/${id}/session`, { cookie: cands.sara, body: {} }))
        .status,
    ).toBe(201);
    expect(
      (await call(ctx, 'POST', `/api/v1/videos/${id}/session`, { cookie: cands.omid, body: {} }))
        .status,
    ).toBe(404);
    const list = (await call(ctx, 'GET', '/api/v1/me/videos', { cookie: cands.sara })).body;
    expect(list[0].examTitle).toBe('Mock 9');
  });

  it('the watermark carries name, national ID and username; masking and templates are settings', async () => {
    const id = await ready({ accessTagIds: [tagId], published: true });
    const sess = async () =>
      (await call(ctx, 'POST', `/api/v1/videos/${id}/session`, { cookie: cands.sara, body: {} }))
        .body;
    let s = await sess();
    expect(s.watermark).toMatchObject({
      text: `Sara Ahmadi · ${NID} · sara`,
      moveMinMs: 5000,
      moveMaxMs: 10000,
    });

    const put = await call(ctx, 'PUT', '/api/v1/admin/video-settings', {
      cookie: admin,
      body: { watermarkTemplate: '{username} {national_id}', nationalIdMask: 'LAST4' },
    });
    expect(put.status).toBe(200);
    s = await sess();
    expect(s.watermark.text).toBe('sara ••••••5678');

    // Per-video template wins over the global one; unknown placeholders are refused.
    await call(ctx, 'PATCH', `/api/v1/admin/videos/${id}`, {
      cookie: admin,
      body: { watermarkTemplate: '{full_name}' },
    });
    expect((await sess()).watermark.text).toBe('Sara Ahmadi');
    expect(
      (
        await call(ctx, 'PUT', '/api/v1/admin/video-settings', {
          cookie: admin,
          body: { watermarkTemplate: '{phone}', nationalIdMask: 'FULL' },
        })
      ).status,
    ).toBe(400);
    expect(
      (await call(ctx, 'GET', '/api/v1/admin/video-settings', { cookie: designer })).status,
    ).toBe(403);
  });

  it('viewing is audited once per play, not on renewals', async () => {
    const id = await ready({ accessTagIds: [tagId], published: true });
    await call(ctx, 'POST', `/api/v1/videos/${id}/session`, { cookie: cands.sara, body: {} });
    await call(ctx, 'POST', `/api/v1/videos/${id}/session`, {
      cookie: cands.sara,
      body: { renew: true },
    });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'video.view', entityId: id } })).toBe(
      1,
    );
  });
});

describe('streaming: signed playlist, guarded key, no download link', () => {
  async function play() {
    const id = await ready({ accessTagIds: [tagId], published: true });
    const s = (
      await call(ctx, 'POST', `/api/v1/videos/${id}/session`, { cookie: cands.sara, body: {} })
    ).body;
    return { id, s };
  }

  it('serves playlists and segments for a valid token only', async () => {
    const { id, s } = await play();
    const master = await call(ctx, 'GET', s.playlistUrl);
    expect(master.status).toBe(200);
    expect(master.headers['content-type']).toContain('mpegurl');
    const variant = await call(ctx, 'GET', `/api/v1/video/${id}/${s.token}/480p/index.m3u8`);
    expect(variant.status).toBe(200);
    const seg = await call(ctx, 'GET', `/api/v1/video/${id}/${s.token}/480p/seg0000.ts`);
    expect(seg.status).toBe(200);
    expect(seg.headers['content-type']).toBe('video/mp2t');

    const [uid, exp] = s.token.split('.');
    for (const bad of [
      `${uid}.${exp}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`,
      `${uid}.${Number(exp) + 1}.${s.token.split('.')[2]}`,
      'junk',
    ]) {
      expect((await call(ctx, 'GET', `/api/v1/video/${id}/${bad}/master.m3u8`)).status).toBe(404);
    }
    // Never anything outside hls/: no source, no key, no traversal.
    for (const f of ['key.bin', '..%2Fkey.bin', 'source.mp4', '480p%2F..%2F..%2Fkey.bin']) {
      expect((await call(ctx, 'GET', `/api/v1/video/${id}/${s.token}/${f}`)).status).toBe(404);
    }
    // A token for one video does not open another.
    const other = await ready({ accessTagIds: [tagId], published: true });
    expect((await call(ctx, 'GET', `/api/v1/video/${other}/${s.token}/master.m3u8`)).status).toBe(
      404,
    );
  });

  it('tokens expire', async () => {
    const { id, s } = await play();
    const svc = ctx.app.get(VideosService);
    expect(svc.tokenValid(id, s.token)).toBe(true);
    expect(svc.tokenValid(id, s.token, Date.now() + (cfg.VIDEO_TOKEN_TTL_S + 5) * 1000)).toBe(
      false,
    );
  });

  it('the key needs a session and access, and is never cached', async () => {
    const { id } = await play();
    expect((await call(ctx, 'GET', `/api/v1/video/${id}/key`)).status).toBe(401);
    const k = await call(ctx, 'GET', `/api/v1/video/${id}/key`, { cookie: cands.sara });
    expect(k.status).toBe(200);
    expect(k.raw.length).toBe(16);
    expect(k.headers['cache-control']).toBe('no-store');
    expect((await call(ctx, 'GET', `/api/v1/video/${id}/key`, { cookie: cands.omid })).status).toBe(
      404,
    );
    // Unpublishing cuts the key off at once.
    await call(ctx, 'PATCH', `/api/v1/admin/videos/${id}`, {
      cookie: admin,
      body: { published: false },
    });
    expect((await call(ctx, 'GET', `/api/v1/video/${id}/key`, { cookie: cands.sara })).status).toBe(
      404,
    );
  });

  it('the Super Admin can preview an unpublished video', async () => {
    const id = await ready({ title: 'Draft' });
    const s = await call(ctx, 'POST', `/api/v1/videos/${id}/session`, { cookie: admin, body: {} });
    expect(s.status).toBe(201);
    expect((await call(ctx, 'GET', s.body.playlistUrl)).status).toBe(200);
    expect((await call(ctx, 'GET', `/api/v1/video/${id}/key`, { cookie: admin })).status).toBe(200);
  });
});
