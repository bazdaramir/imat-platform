import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { createWriteStream, createReadStream, promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  ErrorCodes,
  videoMetaSchema,
  videoSettingsSchema,
  type VideoMetaInput,
  type VideoSettings,
} from '@imat/shared';
import { CurrentAuth, Public, Roles, SkipRateLimit } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { Inject } from '@nestjs/common';
import { ENV, Env } from '../config/env';
import { VideosService } from './videos.service';
import { videoDir } from './video.transcoder';

const EXTENSIONS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);

const bad = (m: string, status = HttpStatus.BAD_REQUEST) =>
  apiError(status, ErrorCodes.VALIDATION, m, { issues: [{ path: 'file', message: m }] });

/** Super Admin: upload and manage exam-analysis videos. */
@Controller('admin')
@Roles('SUPER_ADMIN')
export class VideosAdminController {
  constructor(
    private readonly videos: VideosService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  @Get('video-settings')
  settings() {
    return this.videos.settings();
  }

  @Put('video-settings')
  putSettings(
    @Body(zod(videoSettingsSchema)) body: VideoSettings,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.videos.putSettings(body, { auth, ip: clientIp(req) });
  }

  @Get('videos')
  list() {
    return this.videos.list();
  }

  @Get('videos/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.videos.get(id);
  }

  /**
   * multipart/form-data: a JSON `meta` field first, then the `file`. The file is streamed to disk (never
   * held in memory); processing continues in the worker.
   */
  @Post('videos')
  async upload(@Req() req: AppRequest, @CurrentAuth() auth: AuthContext) {
    if (!req.isMultipart()) throw bad('Expected a multipart upload.');
    const max = this.cfg.VIDEO_MAX_MB * 1024 * 1024;
    const id = randomUUID();
    const dir = videoDir(this.cfg, id);
    let meta: VideoMetaInput | null = null;
    let saved: { name: string; bytes: number } | null = null;
    try {
      for await (const part of req.parts({ limits: { fileSize: max, files: 1, fields: 4 } })) {
        if (part.type === 'field') {
          if (part.fieldname === 'meta') {
            let raw: unknown;
            try {
              raw = JSON.parse(String(part.value));
            } catch {
              throw bad('The details could not be read.');
            }
            const r = videoMetaSchema.safeParse(raw);
            if (!r.success)
              throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Check the form.', {
                issues: r.error.issues.map((i) => ({
                  path: i.path.join('.'),
                  message: i.message,
                })),
              });
            meta = r.data;
          }
          continue;
        }
        if (!meta) throw bad('Send the details before the file.');
        const ext = path.extname(part.filename).toLowerCase();
        if (!EXTENSIONS.has(ext)) throw bad('Upload an MP4, MOV, MKV or WebM video.');
        await fs.mkdir(dir, { recursive: true });
        const dest = path.join(dir, `source${ext}`);
        await pipeline(part.file, createWriteStream(dest));
        if (part.file.truncated)
          throw bad(
            `The video is larger than ${this.cfg.VIDEO_MAX_MB} MB.`,
            HttpStatus.PAYLOAD_TOO_LARGE,
          );
        saved = { name: part.filename, bytes: (await fs.stat(dest)).size };
      }
      if (!meta || !saved) throw bad('Choose a video file.');
      return await this.videos.create(id, meta, saved, { auth, ip: clientIp(req) });
    } catch (e) {
      await fs.rm(dir, { recursive: true, force: true });
      throw e;
    }
  }

  @Patch('videos/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(videoMetaSchema.partial())) body: Partial<VideoMetaInput>,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.videos.update(id, body, { auth, ip: clientIp(req) });
  }

  @Post('videos/:id/retry')
  retry(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.videos.retry(id, { auth, ip: clientIp(req) });
  }

  @Delete('videos/:id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.videos.remove(id, { auth, ip: clientIp(req) });
  }
}

/** Candidates (and the Super Admin previewing) watch through a signed playlist and a guarded key. */
@Controller()
@SkipRateLimit()
export class VideosPlayController {
  constructor(private readonly videos: VideosService) {}

  @Get('me/videos')
  @Roles('CANDIDATE')
  list(@CurrentAuth() auth: AuthContext) {
    return this.videos.listFor(auth.userId);
  }

  @Post('videos/:id/session')
  @Roles('CANDIDATE', 'SUPER_ADMIN')
  session(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { renew?: boolean } | undefined,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.videos.session(auth, id, { renew: body?.renew === true, ip: clientIp(req) });
  }

  @Get('video/:id/key')
  @Roles('CANDIDATE', 'SUPER_ADMIN')
  async key(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Res() reply: FastifyReply,
  ) {
    const k = await this.videos.key(auth, id);
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Cache-Control', 'no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .send(k);
  }

  /** Master playlist, variant playlists and segments. The token is part of the path, so relative links keep it. */
  @Get('video/:id/:token/:file')
  @Public()
  master(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('token') token: string,
    @Param('file') file: string,
    @Res() reply: FastifyReply,
  ) {
    return this.serve(id, token, file, reply);
  }

  @Get('video/:id/:token/:dir/:file')
  @Public()
  variant(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('token') token: string,
    @Param('dir') dir: string,
    @Param('file') file: string,
    @Res() reply: FastifyReply,
  ) {
    return this.serve(id, token, `${dir}/${file}`, reply);
  }

  private async serve(id: string, token: string, rel: string, reply: FastifyReply) {
    const p = await this.videos.hlsFile(id, token, rel);
    const stat = p ? await fs.stat(p).catch(() => null) : null;
    if (!p || !stat?.isFile())
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Not found.');
    return reply
      .header('Content-Type', p.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t')
      .header('Content-Length', stat.size)
      .header('Cache-Control', 'private, max-age=60')
      .header('X-Content-Type-Options', 'nosniff')
      .send(createReadStream(p));
  }
}
