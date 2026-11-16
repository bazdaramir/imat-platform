import { Injectable, Logger } from '@nestjs/common';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ATTEMPT_TABLES, MASTER_TABLES } from './sync.config';

export interface OutboxItem {
  id: number | string;
  entity: string;
  entityId: string;
  op: 'UPSERT' | 'DELETE';
  payload: Record<string, unknown>;
}

interface TableInfo {
  columns: string[];
  pk: string[];
  hasUpdatedAt: boolean;
}

const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

/**
 * Applies replicated rows. Every payload is a full-row upsert keyed by the table's primary key, so
 * replays are harmless, and a stale row (older `updated_at`) never overwrites a newer one.
 * Writes run with `app.sync_ingest = on`, so the capture triggers do not echo them back.
 */
@Injectable()
export class SyncIngestService {
  private readonly log = new Logger(SyncIngestService.name);
  private readonly info = new Map<string, TableInfo>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async tableInfo(table: string): Promise<TableInfo> {
    const hit = this.info.get(table);
    if (hit) return hit;
    const cols = await this.prisma.$queryRawUnsafe<{ column_name: string }[]>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
      table,
    );
    const pk = await this.prisma.$queryRawUnsafe<{ attname: string }[]>(
      `SELECT a.attname FROM pg_index i
       JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
       WHERE i.indrelid = ('public.' || quote_ident($1))::regclass AND i.indisprimary`,
      table,
    );
    const t: TableInfo = {
      columns: cols.map((c) => c.column_name),
      pk: pk.map((p) => p.attname),
      hasUpdatedAt: cols.some((c) => c.column_name === 'updated_at'),
    };
    if (!t.columns.length || !t.pk.length) throw new Error(`Unknown table ${table}`);
    this.info.set(table, t);
    return t;
  }

  /** `direction`: which tables this side may accept (IR accepts attempts, INTL accepts master data). */
  async apply(
    items: OutboxItem[],
    files: { key: string; base64: string }[],
    accept: 'master' | 'attempts',
  ): Promise<number> {
    const allowed = (e: string) =>
      accept === 'master'
        ? MASTER_TABLES.has(e)
        : (ATTEMPT_TABLES as readonly string[]).includes(e);
    for (const f of files) await this.storage.put(f.key, Buffer.from(f.base64, 'base64'));
    let n = 0;
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL app.sync_ingest = 'on'`);
        for (const it of items) {
          if (!allowed(it.entity)) throw new Error(`Entity ${it.entity} is not accepted here`);
          await this.applyOne(tx, it);
          n += 1;
        }
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
    return n;
  }

  private async applyOne(tx: Tx, it: OutboxItem): Promise<void> {
    const t = await this.tableInfo(it.entity);
    const tbl = quote(it.entity);
    if (it.op === 'DELETE') {
      const where = t.pk.map(
        (c) => `${quote(c)} = (jsonb_populate_record(NULL::${tbl}, $1::jsonb)).${quote(c)}`,
      );
      await tx.$executeRawUnsafe(`SAVEPOINT sync_del`);
      try {
        await tx.$executeRawUnsafe(
          `DELETE FROM ${tbl} WHERE ${where.join(' AND ')}`,
          JSON.stringify(it.payload),
        );
        await tx.$executeRawUnsafe(`RELEASE SAVEPOINT sync_del`);
      } catch (e) {
        // A parent that still has children: keep it (soft-deletes are the norm); never wedge the stream.
        await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sync_del`);
        this.log.warn(`Delete skipped for ${it.entity}: ${String(e)}`);
      }
      return;
    }
    const cols = t.columns.map(quote).join(', ');
    const set = t.columns
      .filter((c) => !t.pk.includes(c))
      .map((c) => `${quote(c)} = EXCLUDED.${quote(c)}`)
      .join(', ');
    let guard = t.hasUpdatedAt ? ` WHERE ${tbl}."updated_at" <= EXCLUDED."updated_at"` : '';
    if (it.entity === 'attempt_answers')
      guard = ` WHERE ${tbl}."client_seq" <= EXCLUDED."client_seq"`;
    if (it.entity === 'attempts')
      // A finished attempt never becomes "unfinished"; the newest copy wins otherwise.
      guard = ` WHERE ${tbl}."updated_at" <= EXCLUDED."updated_at" AND (${tbl}."submitted_at" IS NULL OR EXCLUDED."submitted_at" IS NOT NULL)`;
    const sql = `INSERT INTO ${tbl} (${cols})
      SELECT ${cols} FROM jsonb_populate_record(NULL::${tbl}, $1::jsonb)
      ON CONFLICT (${t.pk.map(quote).join(', ')}) ${set ? `DO UPDATE SET ${set}${guard}` : 'DO NOTHING'}`;
    await tx.$executeRawUnsafe(sql, JSON.stringify(it.payload));
  }
}
