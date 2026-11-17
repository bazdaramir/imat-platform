import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  createTopicSchema,
  ErrorCodes,
  MAX_TOPIC_DEPTH,
  moveTopicSchema,
  updateTopicSchema,
  type CreateTopicInput,
  type MoveTopicInput,
  type TopicDto,
  type TopicRefDto,
  type UpdateTopicInput,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentAuth, Roles } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';

type Actor = { auth: AuthContext; ip: string };
type Db = Prisma.TransactionClient | PrismaService;

const notFound = () => apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Topic not found.');
const conflict = (m: string) => apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, m);
const invalid = (m: string, path = 'parentId') =>
  apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, m, { issues: [{ path, message: m }] });

interface Row {
  id: string;
  parentId: string | null;
  name: string;
  path: string;
  sortOrder: number;
  color: string | null;
  archivedAt: Date | null;
}

/** Topic tree (CR-01 §4): adjacency list `parent_id` + materialised `path` of ids. */
@Injectable()
export class TopicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async all(db: Db = this.prisma): Promise<Row[]> {
    return db.topic.findMany({
      select: {
        id: true,
        parentId: true,
        name: true,
        path: true,
        sortOrder: true,
        color: true,
        archivedAt: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  /** Whole tree with question counts (own and including all descendants). */
  async list(): Promise<TopicDto[]> {
    const rows = await this.all();
    const grouped = await this.prisma.question.groupBy({
      by: ['topicId'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const own = new Map(grouped.map((g) => [g.topicId, g._count._all]));
    const total = new Map<string, number>();
    for (const r of rows) {
      const n = own.get(r.id) ?? 0;
      if (!n) continue;
      for (const id of r.path.split('/')) total.set(id, (total.get(id) ?? 0) + n);
    }
    return rows.map((r) => ({
      id: r.id,
      parentId: r.parentId,
      name: r.name,
      path: r.path,
      sortOrder: r.sortOrder,
      color: r.color,
      archived: r.archivedAt !== null,
      ownQuestions: own.get(r.id) ?? 0,
      questionCount: total.get(r.id) ?? 0,
    }));
  }

  /** Breadcrumb references for the given topics (one small query for the whole tree). */
  async refs(ids: (string | null | undefined)[]): Promise<Map<string, TopicRefDto>> {
    const wanted = new Set(ids.filter((i): i is string => !!i));
    const out = new Map<string, TopicRefDto>();
    if (!wanted.size) return out;
    const rows = await this.all();
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of wanted) {
      const r = byId.get(id);
      if (!r) continue;
      const chain = r.path.split('/');
      out.set(id, {
        id: r.id,
        name: r.name,
        color: r.color ?? byId.get(chain[0]!)?.color ?? null,
        breadcrumb: chain.map((c) => byId.get(c)?.name ?? '?'),
        rootId: chain[0]!,
      });
    }
    return out;
  }

  /** Throws unless the topic exists (and, for new assignments, is not archived). */
  async assertUsable(id: string, opts: { allowArchived?: boolean } = {}): Promise<void> {
    const t = await this.prisma.topic.findUnique({ where: { id }, select: { archivedAt: true } });
    if (!t || (t.archivedAt && !opts.allowArchived))
      throw invalid(t ? 'This topic is archived.' : 'Unknown topic.', 'topicId');
  }

  async create(input: CreateTopicInput, actor: Actor): Promise<TopicDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      let parentPath = '';
      if (input.parentId) {
        const p = await tx.topic.findUnique({ where: { id: input.parentId } });
        if (!p) throw invalid('Unknown parent topic.');
        if (p.archivedAt) throw invalid('The parent topic is archived.');
        parentPath = p.path;
        if (parentPath.split('/').length >= MAX_TOPIC_DEPTH)
          throw invalid(`Topics can be nested at most ${MAX_TOPIC_DEPTH} levels deep.`);
      }
      await this.assertNameFree(tx, input.parentId, input.name);
      const last = await tx.topic.aggregate({
        where: { parentId: input.parentId },
        _max: { sortOrder: true },
      });
      // The path ends with the topic's own id (checked by a constraint), so the id is made up front.
      const newId = crypto.randomUUID();
      await tx.topic.create({
        data: {
          id: newId,
          parentId: input.parentId,
          name: input.name,
          color: input.color ?? null,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
          path: parentPath ? `${parentPath}/${newId}` : newId,
        },
      });
      return newId;
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'topic.create',
      entity: 'topic',
      entityId: id,
      diff: input,
      ip: actor.ip,
    });
    return this.one(id);
  }

  async update(id: string, input: UpdateTopicInput, actor: Actor): Promise<TopicDto> {
    const t = await this.prisma.topic.findUnique({ where: { id } });
    if (!t) throw notFound();
    if (input.name && input.name !== t.name)
      await this.assertNameFree(this.prisma, t.parentId, input.name, id);
    await this.prisma.topic.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      },
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'topic.update',
      entity: 'topic',
      entityId: id,
      diff: input,
      ip: actor.ip,
    });
    return this.one(id);
  }

  /** Move under another topic (or to the top level) and/or reorder among the new siblings. */
  async move(id: string, input: MoveTopicInput, actor: Actor): Promise<TopicDto> {
    await this.prisma.$transaction(async (tx) => {
      const t = await tx.topic.findUnique({ where: { id } });
      if (!t) throw notFound();
      let parentPath = '';
      if (input.parentId) {
        const p = await tx.topic.findUnique({ where: { id: input.parentId } });
        if (!p) throw invalid('Unknown parent topic.');
        if (p.path === t.path || p.path.startsWith(`${t.path}/`))
          throw invalid('A topic cannot be moved into itself or one of its own sub-topics.');
        if (p.archivedAt && input.parentId !== t.parentId)
          throw invalid('The target topic is archived.');
        parentPath = p.path;
      }
      const newPath = parentPath ? `${parentPath}/${t.id}` : t.id;
      const like = `${t.path}/%`;
      const deepest = await tx.$queryRaw<{ d: number }[]>`
        SELECT COALESCE(MAX(array_length(string_to_array("path", '/'), 1)), 1)
             - array_length(string_to_array(${t.path}::text, '/'), 1) AS d
        FROM "topics" WHERE "path" = ${t.path}::text OR "path" LIKE ${like}::text`;
      if (newPath.split('/').length + Number(deepest[0]?.d ?? 0) > MAX_TOPIC_DEPTH)
        throw invalid(`Topics can be nested at most ${MAX_TOPIC_DEPTH} levels deep.`);
      if (input.parentId !== t.parentId) await this.assertNameFree(tx, input.parentId, t.name, id);

      if (newPath !== t.path) {
        await tx.$executeRaw`
          UPDATE "topics" SET "path" = ${newPath}::text || substr("path", ${t.path.length + 1}::int), "updated_at" = now()
          WHERE "path" = ${t.path}::text OR "path" LIKE ${like}::text`;
      }
      await tx.topic.update({ where: { id }, data: { parentId: input.parentId } });

      // Renumber the new siblings with the topic at the requested position.
      const siblings = await tx.topic.findMany({
        where: { parentId: input.parentId, id: { not: id } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true },
      });
      const at = Math.min(input.index ?? siblings.length, siblings.length);
      const order = siblings.map((s) => s.id);
      order.splice(at, 0, id);
      for (const [i, sid] of order.entries()) {
        await tx.topic.updateMany({
          where: { id: sid, NOT: { sortOrder: i } },
          data: { sortOrder: i },
        });
      }
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'topic.move',
      entity: 'topic',
      entityId: id,
      diff: input,
      ip: actor.ip,
    });
    return this.one(id);
  }

  /** Archive hides the topic and everything below it from pickers; questions and history stay. */
  async setArchived(id: string, archived: boolean, actor: Actor): Promise<TopicDto> {
    const t = await this.prisma.topic.findUnique({ where: { id } });
    if (!t) throw notFound();
    const like = `${t.path}/%`;
    if (archived) {
      await this.prisma.$executeRaw`
        UPDATE "topics" SET "archived_at" = now(), "updated_at" = now()
        WHERE ("path" = ${t.path} OR "path" LIKE ${like}) AND "archived_at" IS NULL`;
    } else {
      // Showing the topic again means its ancestors must be visible as well.
      const ancestors = t.path.split('/');
      await this.prisma.$executeRaw`
        UPDATE "topics" SET "archived_at" = NULL, "updated_at" = now()
        WHERE "path" = ${t.path} OR "path" LIKE ${like} OR "id"::text = ANY(${ancestors})`;
    }
    await this.audit.log({
      actorId: actor.auth.userId,
      action: archived ? 'topic.archive' : 'topic.unarchive',
      entity: 'topic',
      entityId: id,
      ip: actor.ip,
    });
    return this.one(id);
  }

  /** Only a topic without questions, sub-topics and exam sections can be deleted. */
  async remove(id: string, actor: Actor) {
    const t = await this.prisma.topic.findUnique({
      where: { id },
      include: { _count: { select: { children: true, questions: true, sections: true } } },
    });
    if (!t) throw notFound();
    const { children, questions, sections } = t._count;
    if (children || questions || sections) {
      const parts = [
        children && `${children} sub-topic(s)`,
        questions && `${questions} question(s)`,
        sections && `${sections} exam section(s)`,
      ].filter(Boolean);
      throw conflict(
        `This topic has ${parts.join(', ')}. Archive it instead — archived topics are hidden from pickers but history is kept.`,
      );
    }
    await this.prisma.topic.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'topic.delete',
      entity: 'topic',
      entityId: id,
      ip: actor.ip,
    });
    return { ok: true };
  }

  private async one(id: string): Promise<TopicDto> {
    const t = (await this.list()).find((x) => x.id === id);
    if (!t) throw notFound();
    return t;
  }

  private async assertNameFree(db: Db, parentId: string | null, name: string, exceptId?: string) {
    const dup = await db.topic.findFirst({
      where: {
        parentId,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (dup) throw conflict('A topic with this name already exists here.');
  }
}

@Controller('admin/topics')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
export class TopicsController {
  constructor(private readonly topics: TopicsService) {}

  @Get()
  list() {
    return this.topics.list();
  }

  @Post()
  @Roles('SUPER_ADMIN')
  create(
    @Body(zod(createTopicSchema)) body: CreateTopicInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.topics.create(body, { auth, ip: clientIp(req) });
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updateTopicSchema)) body: UpdateTopicInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.topics.update(id, body, { auth, ip: clientIp(req) });
  }

  @Post(':id/move')
  @Roles('SUPER_ADMIN')
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(moveTopicSchema)) body: MoveTopicInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.topics.move(id, body, { auth, ip: clientIp(req) });
  }

  @Post(':id/archive')
  @Roles('SUPER_ADMIN')
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.topics.setArchived(id, true, { auth, ip: clientIp(req) });
  }

  @Post(':id/unarchive')
  @Roles('SUPER_ADMIN')
  unarchive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.topics.setArchived(id, false, { auth, ip: clientIp(req) });
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.topics.remove(id, { auth, ip: clientIp(req) });
  }
}
