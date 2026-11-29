import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  ErrorCodes,
  isValidUsername,
  normalizePhone,
  normalizeUsername,
  PASSWORD_MIN_LENGTH,
  telegramUsernameSchema,
  type ImportJobDto,
  type ImportPreviewRow,
  type ImportResultRow,
  type ImportRowError,
  type Region,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';
import { StorageService } from '../storage/storage.service';
import { Queues } from '../queue/queue.module';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { apiError, AuthContext } from '../common/http';
import {
  buildCredentialsXlsx,
  ImportFormatError,
  parseImportFile,
  RawImportRow,
} from './import-parser';

interface Actor {
  auth: AuthContext;
  ip: string;
}

interface StoredReport {
  generatePasswords: boolean;
  filename: string;
  storageKey: string;
  newTags: string[];
  invalidRows: number;
  rows: ImportPreviewRow[];
  results: ImportResultRow[];
}

interface ValidatedRow {
  preview: ImportPreviewRow;
  password: string;
}

const CREDENTIALS_TTL_SEC = 24 * 3600;
const credKey = (jobId: string) => `importcred:${jobId}`;
const credStorageKey = (jobId: string) => `credentials/${jobId}.xlsx`;

@Injectable()
export class ImportsService {
  private readonly log = new Logger(ImportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queues: Queues,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ───────────── validation ─────────────

  private async validate(
    raw: RawImportRow[],
    generatePasswords: boolean,
  ): Promise<{
    rows: ValidatedRow[];
    newTags: string[];
  }> {
    const usernames = raw.map((r) => normalizeUsername(r.values.username)).filter(Boolean);
    const existing = new Set(
      (
        await this.prisma.user.findMany({
          where: { username: { in: usernames } },
          select: { username: true },
        })
      ).map((u) => u.username.toLowerCase()),
    );
    const allTagNames = new Set<string>();
    const seen = new Map<string, number>();

    const rows = raw.map((r): ValidatedRow => {
      const v = r.values;
      const errors: ImportRowError[] = [];
      const err = (field: string, message: string) => errors.push({ row: r.row, field, message });

      if (!v.first_name) err('first_name', 'First name is required.');
      if (!v.last_name) err('last_name', 'Last name is required.');

      const username = normalizeUsername(v.username);
      if (!username) err('username', 'Username is required.');
      else if (!isValidUsername(username))
        err('username', 'Invalid username (3–32 chars: a–z, 0–9, . _ -).');
      else if (seen.has(username))
        err('username', `Duplicate username in file (first seen on row ${seen.get(username)}).`);
      else if (existing.has(username)) err('username', 'Username already exists.');
      if (username && !seen.has(username)) seen.set(username, r.row);

      let phone = '';
      if (v.phone) {
        phone = normalizePhone(v.phone) ?? '';
        if (!phone) err('phone', 'Invalid phone number.');
      }

      if (v.password && v.password.length < PASSWORD_MIN_LENGTH) {
        err('password', `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`);
      } else if (!v.password && !generatePasswords) {
        err('password', 'Password is empty. Fill it in or enable "auto-generate passwords".');
      }

      const telegram = telegramUsernameSchema.safeParse(v.telegram);
      if (!telegram.success) err('telegram', 'Use the Telegram username, like @name_123.');

      let homeRegion: Region = 'IR';
      const region = v.home_region.trim().toUpperCase();
      if (region === 'INTL' || region === 'IR') homeRegion = region;
      else if (region) err('home_region', 'home_region must be IR or INTL.');

      const tags = [
        ...new Set(
          v.tags
            .split(';')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ];
      tags.forEach((t) => allTagNames.add(t));
      if (tags.some((t) => t.length > 60)) err('tags', 'Tag names must be at most 60 characters.');

      return {
        password: v.password,
        preview: {
          row: r.row,
          firstName: v.first_name,
          lastName: v.last_name,
          phone,
          telegram: telegram.success ? (telegram.data ?? '') : v.telegram,
          username,
          hasPassword: Boolean(v.password),
          tags,
          homeRegion,
          errors,
        },
      };
    });

    const known = new Set(
      (
        await this.prisma.tag.findMany({
          where: { name: { in: [...allTagNames], mode: 'insensitive' } },
        })
      ).map((t) => t.name.toLowerCase()),
    );
    const newTags = [...allTagNames].filter((t) => !known.has(t.toLowerCase()));
    return { rows, newTags };
  }

  // ───────────── preview / confirm ─────────────

  async upload(
    file: { buffer: Buffer; filename: string; mimetype: string },
    generatePasswords: boolean,
    actor: Actor,
  ): Promise<ImportJobDto> {
    let raw: RawImportRow[];
    try {
      raw = await parseImportFile(file.buffer, file.filename);
    } catch (e) {
      if (e instanceof ImportFormatError)
        throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, e.message);
      throw e;
    }
    if (raw.length === 0)
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'The file has no data rows.');

    const { rows, newTags } = await this.validate(raw, generatePasswords);
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const ext = file.filename.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
    const storageKey = `imports/${sha256}.${ext}`;
    // The upload may contain plaintext passwords: stored only until the import finishes.
    await this.storage.put(storageKey, file.buffer);
    const media = await this.prisma.media.upsert({
      where: { sha256 },
      create: {
        sha256,
        mime: file.mimetype,
        bytes: file.buffer.length,
        storageKey,
        createdById: actor.auth.userId,
      },
      update: {},
    });

    const invalidRows = rows.filter((r) => r.preview.errors.length > 0).length;
    const report: StoredReport = {
      generatePasswords,
      filename: file.filename,
      storageKey,
      newTags,
      invalidRows,
      rows: rows.map((r) => r.preview),
      results: [],
    };
    const job = await this.prisma.importJob.create({
      data: {
        kind: 'USERS',
        fileMediaId: media.id,
        status: 'PREVIEW',
        total: rows.length,
        report: report as unknown as Prisma.InputJsonValue,
        createdById: actor.auth.userId,
      },
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'import.upload',
      entity: 'import_job',
      entityId: job.id,
      diff: { filename: file.filename, total: rows.length, invalidRows, generatePasswords },
      ip: actor.ip,
    });
    return this.toDto(job.id);
  }

  async confirm(jobId: string, actor: Actor): Promise<ImportJobDto> {
    const job = await this.prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Import not found.');
    const report = job.report as unknown as StoredReport;
    if (report.rows.length === report.invalidRows) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'There are no valid rows to import.',
      );
    }
    const updated = await this.prisma.importJob.updateMany({
      where: { id: jobId, status: 'PREVIEW' },
      data: { status: 'QUEUED' },
    });
    if (updated.count === 0) {
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'This import was already confirmed.',
      );
    }
    await this.queues.imports.add('import-users', { jobId }, { jobId });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'import.confirm',
      entity: 'import_job',
      entityId: jobId,
      ip: actor.ip,
    });
    return this.toDto(jobId);
  }

  async cancel(jobId: string, actor: Actor): Promise<ImportJobDto> {
    const job = await this.prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Import not found.');
    const updated = await this.prisma.importJob.updateMany({
      where: { id: jobId, status: 'PREVIEW' },
      data: { status: 'CANCELLED' },
    });
    if (updated.count === 1) {
      await this.storage.delete((job.report as unknown as StoredReport).storageKey);
      await this.audit.log({
        actorId: actor.auth.userId,
        action: 'import.cancel',
        entity: 'import_job',
        entityId: jobId,
        ip: actor.ip,
      });
    }
    return this.toDto(jobId);
  }

  // ───────────── worker ─────────────

  async run(jobId: string): Promise<void> {
    const claimed = await this.prisma.importJob.updateMany({
      where: { id: jobId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'RUNNING' },
    });
    if (claimed.count === 0) return;
    const job = await this.prisma.importJob.findUniqueOrThrow({ where: { id: jobId } });
    const report = job.report as unknown as StoredReport;
    try {
      const buf = await this.storage.get(report.storageKey);
      if (!buf) throw new Error('Uploaded file is no longer available.');
      // Re-validate at run time: usernames may have been taken since the preview.
      const { rows } = await this.validate(
        await parseImportFile(buf, report.filename),
        report.generatePasswords,
      );

      const tagIds = await this.ensureTags(
        rows.filter((r) => r.preview.errors.length === 0).flatMap((r) => r.preview.tags),
      );
      const results: ImportResultRow[] = [];
      const credentials: {
        firstName: string;
        lastName: string;
        username: string;
        password: string;
      }[] = [];

      for (const r of rows) {
        const p = r.preview;
        if (p.errors.length > 0) {
          results.push({
            row: p.row,
            username: p.username,
            ok: false,
            message: p.errors.map((e) => e.message).join(' '),
          });
          continue;
        }
        const generated = !r.password;
        const password = r.password || this.passwords.generate();
        try {
          await this.prisma.$transaction(async (tx) => {
            const u = await tx.user.create({
              data: {
                firstName: p.firstName,
                lastName: p.lastName,
                phoneE164: p.phone || null,
                telegramUsername: p.telegram || null,
                username: p.username,
                passwordHash: await this.passwords.hash(password),
                role: 'CANDIDATE',
                homeRegion: p.homeRegion,
                mustChangePassword: false,
                tags: { create: p.tags.map((t) => ({ tagId: tagIds.get(t.toLowerCase())! })) },
              },
            });
            await this.audit.log(
              {
                actorId: job.createdById,
                action: 'user.create',
                entity: 'user',
                entityId: u.id,
                diff: { username: p.username, via: 'import', importJobId: jobId },
              },
              tx,
            );
          });
          results.push({ row: p.row, username: p.username, ok: true });
          if (generated)
            credentials.push({
              firstName: p.firstName,
              lastName: p.lastName,
              username: p.username,
              password,
            });
        } catch (e) {
          const msg =
            e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
              ? 'Username already exists.'
              : 'Could not create user.';
          if (msg !== 'Username already exists.') this.log.error(e);
          results.push({ row: p.row, username: p.username, ok: false, message: msg });
        }
      }

      if (credentials.length > 0) {
        await this.storage.put(credStorageKey(jobId), await buildCredentialsXlsx(credentials));
        await this.redis.set(credKey(jobId), '1', 'EX', CREDENTIALS_TTL_SEC);
      }
      const ok = results.filter((r) => r.ok).length;
      await this.prisma.importJob.update({
        where: { id: jobId },
        data: {
          status: 'COMPLETED',
          ok,
          failed: results.length - ok,
          report: { ...report, results } as unknown as Prisma.InputJsonValue,
        },
      });
      await this.storage.delete(report.storageKey);
      await this.audit.log({
        actorId: job.createdById,
        action: 'import.complete',
        entity: 'import_job',
        entityId: jobId,
        diff: { ok, failed: results.length - ok, credentials: credentials.length },
      });
    } catch (e) {
      this.log.error(`Import ${jobId} failed: ${(e as Error).message}`);
      await this.prisma.importJob.update({ where: { id: jobId }, data: { status: 'FAILED' } });
      throw e;
    }
  }

  private async ensureTags(names: string[]): Promise<Map<string, string>> {
    const unique = [...new Map(names.map((n) => [n.toLowerCase(), n])).values()];
    const map = new Map<string, string>();
    for (const name of unique) {
      const tag = await this.prisma.tag.upsert({ where: { name }, create: { name }, update: {} });
      map.set(name.toLowerCase(), tag.id);
    }
    return map;
  }

  // ───────────── read ─────────────

  async toDto(jobId: string): Promise<ImportJobDto> {
    const job = await this.prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Import not found.');
    const report = job.report as unknown as StoredReport;
    return {
      id: job.id,
      status: job.status,
      total: job.total,
      ok: job.ok,
      failed: job.failed,
      generatePasswords: report.generatePasswords,
      invalidRows: report.invalidRows,
      newTags: report.newTags,
      rows: report.rows,
      results: report.results ?? [],
      credentialsAvailable: (await this.redis.exists(credKey(job.id))) === 1,
      createdAt: job.createdAt.toISOString(),
    };
  }

  /** One-time download: the key is consumed atomically and the file deleted. */
  async takeCredentials(jobId: string, actor: Actor): Promise<Buffer> {
    const had = await this.redis.getdel(credKey(jobId));
    if (!had) {
      throw apiError(
        HttpStatus.GONE,
        ErrorCodes.NOT_FOUND,
        'Credentials were already downloaded or have expired.',
      );
    }
    const buf = await this.storage.get(credStorageKey(jobId));
    await this.storage.delete(credStorageKey(jobId));
    if (!buf)
      throw apiError(
        HttpStatus.GONE,
        ErrorCodes.NOT_FOUND,
        'Credentials file is no longer available.',
      );
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'import.credentials_download',
      entity: 'import_job',
      entityId: jobId,
      ip: actor.ip,
    });
    return buf;
  }
}
