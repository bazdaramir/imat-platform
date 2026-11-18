import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuditEntryDto } from '@imat/shared';
import { PrismaService, Tx } from '../prisma/prisma.service';

export interface AuditInput {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  diff?: unknown;
  ip?: string | null;
}

const SECRET_KEYS =
  /password|passphrase|token|secret|hash|signature|authorization|cookie|api[-_]?key|national[-_]?id|card[-_]?number|iban|cvv|otp|private/i;

/** Never persist secrets in the audit log (§3.7). */
function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEYS.test(k) ? '[redacted]' : scrub(v);
    }
    return out;
  }
  return value;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditInput, tx?: Tx): Promise<void> {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorId: input.actorId,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        diff:
          input.diff === undefined ? Prisma.JsonNull : (scrub(input.diff) as Prisma.InputJsonValue),
        ip: input.ip ?? null,
      },
    });
  }

  async list(q: {
    page: number;
    pageSize: number;
    actorId?: string;
    entity?: string;
    action?: string;
    from?: Date;
    to?: Date;
  }): Promise<{ items: AuditEntryDto[]; total: number; page: number; pageSize: number }> {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.action ? { action: { contains: q.action, mode: 'insensitive' } } : {}),
      ...(q.from || q.to
        ? { at: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          actor: { select: { id: true, username: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id.toString(),
        actor: r.actor,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        diff: r.diff,
        ip: r.ip,
        at: r.at.toISOString(),
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async entities(): Promise<string[]> {
    const rows = await this.prisma.auditLog.findMany({
      distinct: ['entity'],
      select: { entity: true },
    });
    return rows.map((r) => r.entity).sort();
  }
}
