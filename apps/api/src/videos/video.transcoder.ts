import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const RENDITIONS = [
  { height: 720, bandwidth: 2_800_000 },
  { height: 480, bandwidth: 1_200_000 },
];

export const videoDir = (cfg: Env, id: string) => path.resolve(cfg.STORAGE_DIR, 'videos', id);

function exec(bin: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error(`${path.basename(bin)} timed out`));
    }, timeoutMs);
    p.stdout.on('data', (d: Buffer) => (out += d.toString()));
    p.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-4000)));
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`${path.basename(bin)} could not start: ${e.message}`));
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else
        reject(
          new Error(`${path.basename(bin)} failed (${code}): ${err.trim().split('\n').pop()}`),
        );
    });
  });
}

/**
 * MP4 (or MOV/MKV/WebM) → HLS, AES-128 encrypted, 720p + 480p (never upscaled). One key per video;
 * the playlists point at the API key endpoint, never at a file. Replaced by a fake in tests.
 */
@Injectable()
export class VideoTranscoder {
  private readonly log = new Logger(VideoTranscoder.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly cfg: Env,
  ) {}

  /** Finds the stored source file of a video (any extension). */
  async sourcePath(id: string): Promise<string | null> {
    const dir = videoDir(this.cfg, id);
    const f = (await fs.readdir(dir).catch(() => [])).find((n) => n.startsWith('source.'));
    return f ? path.join(dir, f) : null;
  }

  async run(id: string): Promise<void> {
    await this.prisma.video.update({ where: { id }, data: { status: 'PROCESSING', error: null } });
    try {
      const info = await this.transcode(id);
      await this.prisma.video.update({
        where: { id },
        data: {
          status: 'READY',
          durationS: info.durationS,
          storagePrefix: `videos/${id}`,
          hlsKeyId: info.keyId,
          error: null,
        },
      });
      // The source is only needed for a retry; keep storage small once it worked.
      const src = await this.sourcePath(id);
      if (src) await fs.rm(src, { force: true });
    } catch (e) {
      this.log.error(`Video ${id} failed: ${(e as Error).message}`);
      await this.prisma.video.update({
        where: { id },
        data: { status: 'FAILED', error: (e as Error).message.slice(0, 500) },
      });
    }
  }

  private async transcode(id: string): Promise<{ durationS: number; keyId: string }> {
    const src = await this.sourcePath(id);
    if (!src) throw new Error('The uploaded file is missing.');
    const dir = videoDir(this.cfg, id);

    const probe = JSON.parse(
      await exec(
        this.cfg.FFPROBE_PATH,
        [
          '-v',
          'error',
          '-protocol_whitelist',
          'file',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height:format=duration',
          '-of',
          'json',
          src,
        ],
        60_000,
      ),
    ) as { streams?: { width: number; height: number }[]; format?: { duration?: string } };
    const v = probe.streams?.[0];
    if (!v?.height || !v.width) throw new Error('This file has no video stream.');
    const durationS = Math.max(1, Math.round(Number(probe.format?.duration ?? 0)));

    // Never upscale; a small source gets one rendition at its own (even) height.
    let heights = RENDITIONS.filter((r) => r.height <= v.height);
    if (!heights.length) heights = [{ height: v.height - (v.height % 2), bandwidth: 800_000 }];

    const keyId = randomBytes(8).toString('hex');
    const keyFile = path.join(dir, 'key.bin');
    await fs.writeFile(keyFile, randomBytes(16), { mode: 0o600 });
    await fs.rm(path.join(dir, 'hls'), { recursive: true, force: true });

    const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
    for (const r of heights) {
      const name = `${r.height}p`;
      await fs.mkdir(path.join(dir, 'hls', name), { recursive: true });
      const keyInfo = path.join(dir, `${name}.keyinfo`);
      await fs.writeFile(
        keyInfo,
        `/api/v1/video/${id}/key\n${keyFile}\n${randomBytes(16).toString('hex')}\n`,
      );
      await exec(
        this.cfg.FFMPEG_PATH,
        [
          '-y',
          '-protocol_whitelist',
          'file',
          '-i',
          src,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-sn',
          '-dn',
          '-vf',
          `scale=-2:${r.height}`,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-profile:v',
          'main',
          '-pix_fmt',
          'yuv420p',
          '-g',
          '48',
          '-keyint_min',
          '48',
          '-sc_threshold',
          '0',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ac',
          '2',
          '-hls_time',
          '6',
          '-hls_playlist_type',
          'vod',
          '-hls_key_info_file',
          keyInfo,
          '-hls_segment_filename',
          path.join(dir, 'hls', name, 'seg%04d.ts'),
          path.join(dir, 'hls', name, 'index.m3u8'),
        ],
        6 * 3600_000,
      );
      await fs.rm(keyInfo, { force: true });
      const width = Math.round((v.width * r.height) / v.height / 2) * 2;
      lines.push(
        `#EXT-X-STREAM-INF:BANDWIDTH=${r.bandwidth},RESOLUTION=${width}x${r.height}`,
        `${name}/index.m3u8`,
      );
    }
    await fs.writeFile(path.join(dir, 'hls', 'master.m3u8'), `${lines.join('\n')}\n`);
    return { durationS, keyId };
  }
}
