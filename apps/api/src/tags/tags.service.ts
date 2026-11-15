import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ErrorCodes, type TagDto } from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { apiError, AuthContext } from '../common/http';
import { toTagDto } from '../users/user.mapper';

interface Actor {
  auth: AuthContext;
  ip: string;
}

interface TagInput {
  name?: string;
  color?: string | null;
  description?: string | null;
}

const conflict = () =>
  apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, 'A tag with this name already exists.', {
    issues: [{ path: 'name', message: 'Already exists' }],
  });

@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<TagDto[]> {
    const tags = await this.prisma.tag.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { users: { where: { user: { deletedAt: null } } } } } },
    });
    return tags.map((t) => toTagDto(t, t._count.users));
  }

  async create(input: Required<Pick<TagInput, 'name'>> & TagInput, actor: Actor): Promise<TagDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const t = await tx.tag.create({
          data: {
            name: input.name.trim(),
            color: input.color ?? null,
            description: input.description ?? null,
          },
        });
        await this.audit.log(
          {
            actorId: actor.auth.userId,
            action: 'tag.create',
            entity: 'tag',
            entityId: t.id,
            diff: input,
            ip: actor.ip,
          },
          tx,
        );
        return toTagDto(t, 0);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict();
      throw e;
    }
  }

  async update(id: string, input: TagInput, actor: Actor): Promise<TagDto> {
    const before = await this.prisma.tag.findUnique({ where: { id } });
    if (!before) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Tag not found.');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const t = await tx.tag.update({
          where: { id },
          data: {
            ...(input.name !== undefined ? { name: input.name.trim() } : {}),
            ...(input.color !== undefined ? { color: input.color } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
          },
        });
        await this.audit.log(
          {
            actorId: actor.auth.userId,
            action: 'tag.update',
            entity: 'tag',
            entityId: id,
            diff: {
              from: { name: before.name, color: before.color, description: before.description },
              to: input,
            },
            ip: actor.ip,
          },
          tx,
        );
        return toTagDto(t);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict();
      throw e;
    }
  }

  async remove(id: string, actor: Actor): Promise<{ ok: true }> {
    const tag = await this.prisma.tag.findUnique({
      where: { id },
      include: { _count: { select: { accessRules: true, users: true } } },
    });
    if (!tag) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Tag not found.');
    if (tag._count.accessRules > 0) {
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'This tag is used in exam access rules. Remove it from those exams first.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.userTag.deleteMany({ where: { tagId: id } });
      await tx.tag.delete({ where: { id } });
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'tag.delete',
          entity: 'tag',
          entityId: id,
          diff: { name: tag.name, usersUntagged: tag._count.users },
          ip: actor.ip,
        },
        tx,
      );
    });
    return { ok: true };
  }
}
