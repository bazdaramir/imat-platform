import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { Video } from '@prisma/client';
import {
  DEFAULT_VIDEO_SETTINGS,
  ErrorCodes,
  renderWatermark,
  videoSettingsSchema,
  WATERMARK_MOVE_MS,
  type VideoAdminDto,
  type VideoListItemDto,
  type VideoMetaInput,
  type VideoSessionDto,
  type VideoSettings,
} from '@imat/shared';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { apiError, AuthContext } from '../common/http';
import { CandidateExamsService } from '../exams/candidate-exams.service';
import { Queues } from '../queue/queue.module';
import { VideoTranscoder, videoDir } from './video.transcoder';

type Actor = { auth: AuthContext; ip: string };
const SETTINGS_KEY = 'video';

const notFound = () => apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Video not found.');
const invalid = (m: string, path = 'file') =>
  apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, m, { issues: [{ path, message: m }] });

const adminInclude = {
  accessExam: { select: { id: true, title: true } },
} as const;

@Injectable()
export class VideosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly crypto: CryptoService,
    private readonly candidateExams: CandidateExamsService,
    private readonly queues: Queues,
    private readonly transcoder: VideoTranscoder,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  // ───────────── settings ─────────────

  async settings(): Promise<VideoSettings> {
    const row = await this.prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
    return { ...DEFAULT_VIDEO_SETTINGS, ...((row?.value as Partial<VideoSettings>) ?? {}) };
  }

  async putSettings(input: VideoSettings, actor: Actor): Promise<VideoSettings> {
    const next = videoSettingsSchema.parse(input);
    await this.prisma.setting.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, value: next },
      update: { value: next },
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'video.settings',
      entity: 'setting',
      entityId: SETTINGS_KEY,
      diff: next,
      ip: actor.ip,
    });
    return next;
  }

  // ───────────── admin ─────────────

  private async toAdmin(v: Video & { accessExam: { id: string; title: string } | null }) {
    const tags = v.accessTagIds.length
      ? await this.prisma.tag.findMany({
          where: { id: { in: v.accessTagIds } },
          select: { id: true, name: true, color: true },
          orderBy: { name: 'asc' },
        })
      : [];
    return {
      id: v.id,
      title: v.title,
      description: v.description,
      status: v.status,
      error: v.error,
      published: v.published,
      durationS: v.durationS,
      sourceName: v.sourceName,
      sourceBytes: v.sourceBytes === null ? null : Number(v.sourceBytes),
      accessExam: v.accessExam,
      accessTags: tags,
      watermarkTemplate: v.watermarkTemplate,
      createdAt: v.createdAt.toISOString(),
    } satisfies VideoAdminDto;
  }

  private async assertRefs(meta: Partial<VideoMetaInput>) {
    if (meta.accessExamId) {
      const n = await this.prisma.exam.count({ where: { id: meta.accessExamId, deletedAt: null } });
      if (!n) throw invalid('Unknown exam.', 'accessExamId');
    }
    if (meta.accessTagIds?.length) {
      const n = await this.prisma.tag.count({ where: { id: { in: meta.accessTagIds } } });
      if (n !== new Set(meta.accessTagIds).size) throw invalid('Unknown tag.', 'accessTagIds');
    }
  }

  /** The upload has been written to `videos/<id>/source.<ext>`; register it and start processing. */
  async create(
    id: string,
    meta: VideoMetaInput,
    file: { name: string; bytes: number },
    actor: Actor,
  ): Promise<VideoAdminDto> {
    await this.assertRefs(meta);
    const v = await this.prisma.video.create({
      data: {
        id,
        title: meta.title,
        description: meta.description ?? null,
        accessExamId: meta.accessExamId ?? null,
        accessTagIds: [...new Set(meta.accessTagIds ?? [])],
        watermarkTemplate: meta.watermarkTemplate ?? null,
        published: meta.published ?? false,
        sourceName: file.name.slice(0, 200),
        sourceBytes: BigInt(file.bytes),
        createdById: actor.auth.userId,
      },
      include: adminInclude,
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'video.upload',
      entity: 'video',
      entityId: id,
      diff: { title: meta.title, bytes: file.bytes },
      ip: actor.ip,
    });
    await this.enqueue(id);
    return this.toAdmin(v);
  }

  async enqueue(id: string): Promise<void> {
    await this.queues.video.add('transcode', { videoId: id });
    // Development and tests have no worker process: run it here, in the background.
    if (this.cfg.NODE_ENV !== 'production' && !this.cfg.RUN_WORKER) void this.transcoder.run(id);
  }

  async list(): Promise<VideoAdminDto[]> {
    const rows = await this.prisma.video.findMany({
      orderBy: { createdAt: 'desc' },
      include: adminInclude,
    });
    return Promise.all(rows.map((r) => this.toAdmin(r)));
  }

  async get(id: string): Promise<VideoAdminDto> {
    const v = await this.prisma.video.findUnique({ where: { id }, include: adminInclude });
    if (!v) throw notFound();
    return this.toAdmin(v);
  }

  async update(id: string, meta: Partial<VideoMetaInput>, actor: Actor): Promise<VideoAdminDto> {
    const cur = await this.prisma.video.findUnique({ where: { id } });
    if (!cur) throw notFound();
    await this.assertRefs(meta);
    if (meta.published && cur.status !== 'READY')
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'Only a video that finished processing can be published.',
      );
    await this.prisma.video.update({
      where: { id },
      data: {
        ...(meta.title !== undefined ? { title: meta.title } : {}),
        ...(meta.description !== undefined ? { description: meta.description } : {}),
        ...(meta.accessExamId !== undefined ? { accessExamId: meta.accessExamId } : {}),
        ...(meta.accessTagIds !== undefined
          ? { accessTagIds: [...new Set(meta.accessTagIds)] }
          : {}),
        ...(meta.watermarkTemplate !== undefined
          ? { watermarkTemplate: meta.watermarkTemplate }
          : {}),
        ...(meta.published !== undefined ? { published: meta.published } : {}),
      },
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'video.update',
      entity: 'video',
      entityId: id,
      diff: meta,
      ip: actor.ip,
    });
    return this.get(id);
  }

  async retry(id: string, actor: Actor): Promise<VideoAdminDto> {
    const v = await this.prisma.video.findUnique({ where: { id } });
    if (!v) throw notFound();
    if (v.status !== 'FAILED' && v.status !== 'UPLOADED')
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'Only a failed video can be retried.',
      );
    if (!(await this.transcoder.sourcePath(id)))
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'The uploaded file is no longer on the server. Upload the video again.',
      );
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'video.retry',
      entity: 'video',
      entityId: id,
      ip: actor.ip,
    });
    await this.enqueue(id);
    return this.get(id);
  }

  async remove(id: string, actor: Actor) {
    const v = await this.prisma.video.findUnique({ where: { id } });
    if (!v) throw notFound();
    await this.prisma.video.delete({ where: { id } });
    await fs.rm(videoDir(this.cfg, id), { recursive: true, force: true });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'video.delete',
      entity: 'video',
      entityId: id,
      diff: { title: v.title },
      ip: actor.ip,
    });
    return { ok: true };
  }

  // ───────────── candidate side ─────────────

  /** Staff (Super Admin) may preview anything that is ready; candidates need a rule that lets them in. */
  private async mayWatch(auth: { userId: string; role: string }, v: Video): Promise<boolean> {
    if (v.status !== 'READY') return false;
    if (auth.role === 'SUPER_ADMIN') return true;
    if (auth.role !== 'CANDIDATE' || !v.published) return false;
    if (v.accessTagIds.length) {
      const mine = await this.prisma.userTag.count({
        where: { userId: auth.userId, tagId: { in: v.accessTagIds } },
      });
      if (mine) return true;
    }
    return v.accessExamId ? this.candidateExams.canSee(auth.userId, v.accessExamId) : false;
  }

  async listFor(userId: string): Promise<VideoListItemDto[]> {
    const rows = await this.prisma.video.findMany({
      where: { status: 'READY', published: true },
      orderBy: { createdAt: 'desc' },
      include: adminInclude,
    });
    const out: VideoListItemDto[] = [];
    for (const v of rows) {
      if (await this.mayWatch({ userId, role: 'CANDIDATE' }, v))
        out.push({
          id: v.id,
          title: v.title,
          description: v.description,
          durationS: v.durationS,
          examTitle: v.accessExam?.title ?? null,
        });
    }
    return out;
  }

  private async watchable(auth: { userId: string; role: string }, id: string): Promise<Video> {
    const v = await this.prisma.video.findUnique({ where: { id } });
    // Same answer for "does not exist" and "not yours".
    if (!v || !(await this.mayWatch(auth, v))) throw notFound();
    return v;
  }

  private sign(videoId: string, userId: string, exp: number): string {
    return createHmac('sha256', this.cfg.SIGNING_SECRET)
      .update(`vid:${videoId}:${userId}:${exp}`)
      .digest('base64url')
      .slice(0, 32);
  }

  /** Short-lived playlist token: `<userId>.<exp>.<mac>`; bound to one video and one user. */
  private issueToken(videoId: string, userId: string, now = Date.now()) {
    const exp = Math.floor(now / 1000) + this.cfg.VIDEO_TOKEN_TTL_S;
    return { token: `${userId}.${exp}.${this.sign(videoId, userId, exp)}`, exp };
  }

  tokenValid(videoId: string, token: string, now = Date.now()): boolean {
    const [userId, expRaw, mac] = token.split('.');
    const exp = Number(expRaw);
    if (!userId || !mac || !Number.isInteger(exp) || exp * 1000 < now) return false;
    const want = Buffer.from(this.sign(videoId, userId, exp));
    const got = Buffer.from(mac);
    return want.length === got.length && timingSafeEqual(want, got);
  }

  async session(
    auth: { userId: string; role: string },
    id: string,
    opts: { renew: boolean; ip: string },
  ): Promise<VideoSessionDto> {
    const v = await this.watchable(auth, id);
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { firstName: true, lastName: true, username: true, nationalIdEnc: true },
    });
    const settings = await this.settings();
    let nationalId: string | null = null;
    if (u.nationalIdEnc) {
      try {
        nationalId = this.crypto.decrypt(u.nationalIdEnc);
      } catch {
        nationalId = null;
      }
    }
    const text = renderWatermark(v.watermarkTemplate ?? settings.watermarkTemplate, {
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      nationalId,
      username: u.username,
      mask: settings.nationalIdMask,
    });
    const { token, exp } = this.issueToken(id, auth.userId);
    if (!opts.renew)
      await this.audit.log({
        actorId: auth.userId,
        action: 'video.view',
        entity: 'video',
        entityId: id,
        ip: opts.ip,
      });
    return {
      playlistUrl: `/api/v1/video/${id}/${token}/master.m3u8`,
      token,
      expiresAt: new Date(exp * 1000).toISOString(),
      keyUrl: `/api/v1/video/${id}/key`,
      watermark: { text, moveMinMs: WATERMARK_MOVE_MS.min, moveMaxMs: WATERMARK_MOVE_MS.max },
    };
  }

  /** AES key: needs a live session and the same access as the player (not just a playlist token). */
  async key(auth: { userId: string; role: string }, id: string): Promise<Buffer> {
    await this.watchable(auth, id);
    const k = await fs.readFile(path.join(videoDir(this.cfg, id), 'key.bin')).catch(() => null);
    if (!k) throw notFound();
    return k;
  }

  /** Path of an HLS file for a valid token, or null. Only `hls/` is ever served. */
  async hlsFile(id: string, token: string, rel: string): Promise<string | null> {
    if (!this.tokenValid(id, token)) return null;
    if (!/^(?:\d{3,4}p\/)?[\w.-]+\.(?:m3u8|ts)$/.test(rel)) return null;
    const v = await this.prisma.video.findUnique({
      where: { id },
      select: { status: true, published: true },
    });
    if (!v || v.status !== 'READY') return null;
    const root = path.join(videoDir(this.cfg, id), 'hls');
    const p = path.resolve(root, rel);
    return p.startsWith(root + path.sep) ? p : null;
  }
}
