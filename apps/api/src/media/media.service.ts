import { HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ErrorCodes, type MediaDto } from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { VirusScanService } from '../security/virus-scan.service';
import { apiError, AuthContext } from '../common/http';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_EDGE = 2000;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'gif']);
/** Only processed images are ever served — never uploaded import files (they may hold passwords). */
export const SERVABLE_MIME = 'image/webp';

export const mediaUrl = (id: string) => `/api/v1/media/${id}`;

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly av: VirusScanService,
  ) {}

  /**
   * Image pipeline (Stage 2): sniff real format (ignores the client's MIME), auto-rotate, strip
   * metadata, fit inside 2000×2000, encode WebP. Dedupe by SHA-256 of the uploaded bytes.
   */
  async uploadImage(buf: Buffer, actor: { auth: AuthContext; ip: string }): Promise<MediaDto> {
    if (buf.length === 0)
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Empty file.');
    if (buf.length > MAX_IMAGE_BYTES) {
      throw apiError(
        HttpStatus.PAYLOAD_TOO_LARGE,
        ErrorCodes.VALIDATION,
        'Images must be at most 10 MB.',
      );
    }
    await this.av.assertClean(buf);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const existing = await this.prisma.media.findUnique({ where: { sha256 } });
    if (existing && existing.mime === SERVABLE_MIME) return this.toDto(existing);

    let meta: { format?: string; width?: number; height?: number };
    try {
      meta = await sharp(buf, { limitInputPixels: 40_000_000 }).metadata();
    } catch {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'This file is not a supported image (JPEG, PNG, WebP, GIF).',
      );
    }
    if (!meta.format || !ACCEPTED.has(meta.format)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'This file is not a supported image (JPEG, PNG, WebP, GIF).',
      );
    }
    let processed: { data: Buffer; info: { width: number; height: number; size: number } };
    try {
      processed = await sharp(buf, { limitInputPixels: 40_000_000, animated: false })
        .rotate()
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      // Valid header but corrupt pixel data (truncated upload, bad CRC…) → client error, not 500.
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'The image file is damaged and could not be read. Please export it again.',
      );
    }
    const { data, info } = processed;

    const storageKey = `media/${sha256}.webp`;
    await this.storage.put(storageKey, data);
    const row = await this.prisma.media.upsert({
      where: { sha256 },
      create: {
        sha256,
        mime: SERVABLE_MIME,
        bytes: data.length,
        width: info.width,
        height: info.height,
        storageKey,
        createdById: actor.auth.userId,
      },
      update: {
        mime: SERVABLE_MIME,
        bytes: data.length,
        width: info.width,
        height: info.height,
        storageKey,
      },
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'media.upload',
      entity: 'media',
      entityId: row.id,
      diff: {
        width: info.width,
        height: info.height,
        bytes: data.length,
        original: { format: meta.format, bytes: buf.length },
      },
      ip: actor.ip,
    });
    return this.toDto(row);
  }

  async read(id: string): Promise<{ data: Buffer; mime: string; sha256: string }> {
    const row = await this.prisma.media.findUnique({ where: { id } });
    if (!row || row.mime !== SERVABLE_MIME) {
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Image not found.');
    }
    const data = await this.storage.get(row.storageKey);
    if (!data) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Image not found.');
    return { data, mime: row.mime, sha256: row.sha256 };
  }

  /** Throws 400 unless every id is an existing, servable image. */
  async assertImagesExist(ids: string[]): Promise<void> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return;
    const n = await this.prisma.media.count({ where: { id: { in: unique }, mime: SERVABLE_MIME } });
    if (n !== unique.length) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'The content references an image that does not exist.',
      );
    }
  }

  private toDto(m: {
    id: string;
    mime: string;
    bytes: number;
    width: number | null;
    height: number | null;
  }): MediaDto {
    return {
      id: m.id,
      mime: m.mime,
      bytes: m.bytes,
      width: m.width,
      height: m.height,
      url: mediaUrl(m.id),
    };
  }
}
