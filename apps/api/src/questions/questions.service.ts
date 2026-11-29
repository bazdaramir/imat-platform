import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  docHasImage,
  docsEqual,
  isEmptyDoc,
  mediaIds,
  MAX_OPTIONS,
  MIN_OPTIONS,
  plainText,
  sanitizeDoc,
  type ContentDoc,
} from '@imat/content';
import {
  ErrorCodes,
  type ListQuestionsQuery,
  type Paginated,
  type BulkQuestionsInput,
  type QuestionCountsDto,
  type QuestionDetailDto,
  type QuestionInput,
  type QuestionListItemDto,
  type QuestionVersionDto,
  type QuestionStatus,
  type TopicRefDto,
} from '@imat/shared';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MediaService } from '../media/media.service';
import { TopicsService } from './topics.service';
import { apiError, AuthContext } from '../common/http';
import { uuidv7 } from '../common/uuid';

interface Actor {
  auth: AuthContext;
  ip: string;
}

interface CleanContent {
  stem: ContentDoc;
  options: { id: string; body: ContentDoc }[];
  correctOptionId: string;
  explanation: ContentDoc | null;
}

const staffSelect = {
  select: { id: true, username: true, firstName: true, lastName: true },
} as const;

const listInclude = {
  sourceExam: true,
  tags: true,
  createdBy: staffSelect,
  currentVersion: { include: { createdBy: staffSelect } },
} satisfies Prisma.QuestionInclude;

type QuestionRow = Prisma.QuestionGetPayload<{ include: typeof listInclude }>;
type VersionRow = NonNullable<QuestionRow['currentVersion']>;

const notFound = () => apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Question not found.');

/** Turns free text into a safe prefix tsquery ("newt law" → "newt:* & law:*"). */
export function toTsQuery(q: string): string | null {
  const tokens = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .slice(0, 10);
  return tokens.length ? tokens.map((t) => `${t}:*`).join(' & ') : null;
}

@Injectable()
export class QuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly topics: TopicsService,
  ) {}

  // ───────────── content validation ─────────────

  private async cleanContent(input: QuestionInput): Promise<CleanContent> {
    const issues: { path: string; message: string }[] = [];
    const stem = sanitizeDoc(input.stem);
    if (isEmptyDoc(stem)) issues.push({ path: 'stem', message: 'The question text is empty.' });

    if (input.options.length < MIN_OPTIONS || input.options.length > MAX_OPTIONS)
      issues.push({
        path: 'options',
        message: `A question needs ${MIN_OPTIONS} to ${MAX_OPTIONS} options.`,
      });
    const ids = input.options.map((o) => o.id).filter((x): x is string => !!x);
    if (new Set(ids).size !== ids.length)
      issues.push({ path: 'options', message: 'Option ids must be unique.' });
    const options = input.options.map((o, i) => {
      const body = sanitizeDoc(o.body);
      if (isEmptyDoc(body))
        issues.push({
          path: `options.${i}`,
          message: `Option ${String.fromCharCode(65 + i)} is empty.`,
        });
      return { id: o.id ?? uuidv7(), body };
    });
    let correctOptionId = input.correctOptionId;
    if (!correctOptionId && input.correctIndex !== undefined)
      correctOptionId = options[input.correctIndex]?.id;
    if (!correctOptionId || !options.some((o) => o.id === correctOptionId))
      issues.push({ path: 'correctOptionId', message: 'Mark exactly one option as correct.' });

    let explanation: ContentDoc | null = null;
    if (input.explanation !== undefined && input.explanation !== null) {
      const e = sanitizeDoc(input.explanation);
      explanation = isEmptyDoc(e) ? null : e;
    }
    if (issues.length) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, issues[0]!.message, { issues });
    }
    await this.media.assertImagesExist([
      ...mediaIds(stem),
      ...options.flatMap((o) => mediaIds(o.body)),
      ...mediaIds(explanation),
    ]);
    return { stem, options, correctOptionId: correctOptionId!, explanation };
  }

  private async assertRefs(
    topicId: string,
    sourceExamId: string | null | undefined,
    currentTopicId?: string,
  ): Promise<void> {
    // A question may stay in a topic that was archived later; new assignments need a live topic.
    await this.topics.assertUsable(topicId, { allowArchived: topicId === currentTopicId });
    if (
      sourceExamId &&
      !(await this.prisma.sourceExam.findUnique({ where: { id: sourceExamId } }))
    ) {
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Unknown source exam.', {
        issues: [{ path: 'sourceExamId', message: 'Unknown source exam' }],
      });
    }
  }

  /** Inserts an immutable version (raw SQL so the tsvector is written in the same INSERT). */
  private async insertVersion(
    tx: Tx,
    questionId: string,
    version: number,
    c: CleanContent,
    userId: string,
  ): Promise<string> {
    const id = uuidv7();
    const text = [
      plainText(c.stem),
      ...c.options.map((o) => plainText(o.body)),
      plainText(c.explanation),
    ].join('\n');
    const hasImage =
      docHasImage(c.stem) ||
      c.options.some((o) => docHasImage(o.body)) ||
      docHasImage(c.explanation);
    await tx.$executeRaw`
      INSERT INTO "question_versions"
        ("id", "question_id", "version", "stem", "options", "correct_option_id", "explanation",
         "plain_text", "has_image", "has_explanation", "created_by", "created_at", "updated_at")
      VALUES
        (${id}::uuid, ${questionId}::uuid, ${version}, ${JSON.stringify(c.stem)}::jsonb, ${JSON.stringify(c.options)}::jsonb,
         ${c.correctOptionId}::uuid, ${c.explanation ? JSON.stringify(c.explanation) : null}::jsonb,
         to_tsvector('simple', ${text}), ${hasImage}, ${c.explanation !== null}, ${userId}::uuid, now(), now())`;
    return id;
  }

  private async setTags(tx: Tx, questionId: string, tags: string[]): Promise<void> {
    const wanted = [...new Map(tags.map((t) => [t.trim().toLowerCase(), t.trim()])).values()];
    await tx.questionTag.deleteMany({
      where: {
        questionId,
        ...(wanted.length ? { NOT: { tag: { in: wanted, mode: 'insensitive' } } } : {}),
      },
    });
    if (wanted.length) {
      await tx.questionTag.createMany({
        data: wanted.map((tag) => ({ questionId, tag })),
        skipDuplicates: true,
      });
    }
  }

  // ───────────── mutations ─────────────

  async create(input: QuestionInput, actor: Actor): Promise<QuestionDetailDto> {
    await this.assertRefs(input.topicId, input.sourceExamId);
    const c = await this.cleanContent(input);
    const id = await this.prisma.$transaction(async (tx) => {
      const q = await tx.question.create({
        data: {
          topicId: input.topicId,
          sourceExamId: input.sourceExamId ?? null,
          status: input.status,
          difficulty: input.difficulty ?? null,
          createdById: actor.auth.userId,
        },
      });
      const versionId = await this.insertVersion(tx, q.id, 1, c, actor.auth.userId);
      await tx.question.update({ where: { id: q.id }, data: { currentVersionId: versionId } });
      await this.setTags(tx, q.id, input.tags);
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'question.create',
          entity: 'question',
          entityId: q.id,
          diff: { version: 1, topicId: input.topicId },
          ip: actor.ip,
        },
        tx,
      );
      return q.id;
    });
    return this.get(id);
  }

  async update(id: string, input: QuestionInput, actor: Actor): Promise<QuestionDetailDto> {
    const current = await this.prisma.question.findFirst({
      where: { id, deletedAt: null },
      include: { currentVersion: true, tags: true },
    });
    if (!current?.currentVersion) throw notFound();
    const cv = current.currentVersion;
    if (input.baseVersion !== undefined && input.baseVersion !== cv.version) {
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        `This question was changed by someone else (now version ${cv.version}). Reload to see the latest version.`,
        { currentVersion: cv.version },
      );
    }
    await this.assertRefs(input.topicId, input.sourceExamId, current.topicId);
    const c = await this.cleanContent(input);

    const contentChanged =
      !docsEqual(c.stem, cv.stem) ||
      !docsEqual(c.options, cv.options) ||
      c.correctOptionId !== cv.correctOptionId ||
      !docsEqual(c.explanation, cv.explanation);
    const meta = {
      topicId: input.topicId,
      sourceExamId: input.sourceExamId ?? null,
      status: input.status,
      difficulty: input.difficulty ?? null,
    };
    const metaDiff = Object.fromEntries(
      Object.entries(meta).filter(
        ([k, v]) => (current as unknown as Record<string, unknown>)[k] !== v,
      ),
    );
    const oldTags = current.tags.map((t) => t.tag.toLowerCase()).sort();
    const newTags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()))].sort();
    const tagsChanged = JSON.stringify(oldTags) !== JSON.stringify(newTags);

    if (!contentChanged && Object.keys(metaDiff).length === 0 && !tagsChanged) return this.get(id);

    let touched: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      let newVersion: number | null = null;
      if (contentChanged) {
        newVersion = cv.version + 1;
        const versionId = await this.insertVersion(tx, id, newVersion, c, actor.auth.userId);
        await tx.question.update({ where: { id }, data: { ...meta, currentVersionId: versionId } });
        if (input.applyToExams)
          touched = await this.pointExamsAt(
            tx,
            id,
            versionId,
            c.options.map((o) => o.id),
          );
      } else {
        // Metadata is not versioned (topic, source, status, difficulty, tags).
        await tx.question.update({ where: { id }, data: meta });
      }
      if (tagsChanged) await this.setTags(tx, id, input.tags);
      await this.audit.log(
        {
          actorId: actor.auth.userId,
          action: 'question.update',
          entity: 'question',
          entityId: id,
          diff: {
            newVersion,
            ...(touched.length ? { appliedToExams: touched } : {}),
            meta: metaDiff,
            ...(tagsChanged ? { tags: { from: oldTags, to: newTags } } : {}),
          },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Puts a new version of a question into every exam that uses an older one (archived exams keep theirs). Option ids
   * are kept by the editor, so answers already given stay attached to the same option. Each exam's content revision
   * is bumped; the exam room and the caches pick it up from that number.
   */
  private async pointExamsAt(
    tx: Tx,
    questionId: string,
    versionId: string,
    optionIds: string[],
  ): Promise<string[]> {
    const rows = await tx.examQuestion.findMany({
      where: {
        questionVersion: { questionId },
        questionVersionId: { not: versionId },
        exam: { deletedAt: null, status: { not: 'ARCHIVED' } },
      },
      select: { id: true, examId: true },
    });
    if (!rows.length) return [];
    await tx.examQuestion.updateMany({
      where: { id: { in: rows.map((x) => x.id) } },
      data: { questionVersionId: versionId },
    });
    // A chosen option that no longer exists is cleared: the candidate sees the question as unanswered again.
    await tx.attemptAnswer.updateMany({
      where: {
        examQuestionId: { in: rows.map((x) => x.id) },
        optionId: { not: null, notIn: optionIds },
      },
      data: { optionId: null, answeredAt: null },
    });
    const exams = [...new Set(rows.map((x) => x.examId))];
    await tx.exam.updateMany({
      where: { id: { in: exams } },
      data: { contentRev: { increment: 1 } },
    });
    return exams;
  }

  /** Soft delete: past exams keep their (immutable) versions. */
  async remove(id: string, actor: Actor): Promise<{ ok: true }> {
    const r = await this.prisma.question.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (r.count === 0) throw notFound();
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'question.delete',
      entity: 'question',
      entityId: id,
      ip: actor.ip,
    });
    return { ok: true };
  }

  /** Archive, restore or switch draft/ready without a new version (the status is not part of the content). */
  async setStatus(id: string, status: QuestionStatus, actor: Actor): Promise<QuestionDetailDto> {
    const r = await this.prisma.question.updateMany({
      where: { id, deletedAt: null },
      data: { status },
    });
    if (r.count === 0) throw notFound();
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'question.status',
      entity: 'question',
      entityId: id,
      diff: { status },
      ip: actor.ip,
    });
    return this.get(id);
  }

  /** Several questions at once (bank selection). Deleting is the same soft delete as one by one. */
  async bulk(input: BulkQuestionsInput, actor: Actor): Promise<{ updated: number }> {
    const ids = [...new Set(input.ids)];
    const where = { id: { in: ids }, deletedAt: null };
    let updated: number;
    if (input.action === 'delete') {
      updated = (await this.prisma.question.updateMany({ where, data: { deletedAt: new Date() } }))
        .count;
    } else {
      const status: QuestionStatus =
        input.action === 'archive' ? 'ARCHIVED' : input.action === 'draft' ? 'DRAFT' : 'READY';
      updated = (await this.prisma.question.updateMany({ where, data: { status } })).count;
    }
    await this.audit.log({
      actorId: actor.auth.userId,
      action: `question.bulk_${input.action}`,
      entity: 'question',
      diff: { requested: ids.length, updated, ids },
      ip: actor.ip,
    });
    return { updated };
  }

  async counts(): Promise<QuestionCountsDto> {
    const rows = await this.prisma.question.groupBy({
      by: ['status'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const n = (s: QuestionStatus) => rows.find((r) => r.status === s)?._count._all ?? 0;
    return { draft: n('DRAFT'), ready: n('READY'), archived: n('ARCHIVED') };
  }

  // ───────────── queries ─────────────

  async list(q: ListQuestionsQuery): Promise<Paginated<QuestionListItemDto>> {
    const where: Prisma.Sql[] = [Prisma.sql`q."deleted_at" IS NULL`];
    // A topic filter covers the whole subtree (CR-01 §4).
    if (q.topicId) {
      where.push(
        Prisma.sql`q."topic_id" IN (SELECT d."id" FROM "topics" t JOIN "topics" d ON d."path" = t."path" OR d."path" LIKE t."path" || '/%' WHERE t."id" = ${q.topicId}::uuid)`,
      );
    }
    if (q.sourceExamId) where.push(Prisma.sql`q."source_exam_id" = ${q.sourceExamId}::uuid`);
    // The archive is kept out of the way: it only shows when asked for (ARCHIVED) or with ALL.
    if (q.status === 'ALL') {
      /* everything */
    } else if (q.status) where.push(Prisma.sql`q."status" = ${q.status}::"QuestionStatus"`);
    else where.push(Prisma.sql`q."status" <> 'ARCHIVED'`);
    if (q.hasImage !== undefined) where.push(Prisma.sql`v."has_image" = ${q.hasImage}`);
    if (q.hasExplanation !== undefined)
      where.push(Prisma.sql`v."has_explanation" = ${q.hasExplanation}`);
    if (q.from) where.push(Prisma.sql`q."updated_at" >= ${q.from}`);
    if (q.to) where.push(Prisma.sql`q."updated_at" <= ${q.to}`);
    if (q.tag) {
      where.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "question_tags" t WHERE t."question_id" = q."id" AND t."tag" = ${q.tag}::citext)`,
      );
    }
    const tsq = q.q ? toTsQuery(q.q) : null;
    if (q.q && tsq) where.push(Prisma.sql`v."plain_text" @@ to_tsquery('simple', ${tsq})`);
    else if (q.q) return { items: [], total: 0, page: q.page, pageSize: q.pageSize };

    const col = q.sort === 'createdAt' ? Prisma.sql`q."created_at"` : Prisma.sql`q."updated_at"`;
    const dir = q.order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const rows = await this.prisma.$queryRaw<{ id: string; total: bigint }[]>`
      SELECT q."id"::text AS id, count(*) OVER () AS total
      FROM "questions" q
      JOIN "question_versions" v ON v."id" = q."current_version_id"
      WHERE ${Prisma.join(where, ' AND ')}
      ORDER BY ${col} ${dir}, q."id" ${dir}
      LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
    const ids = rows.map((r) => r.id);
    const total = rows.length ? Number(rows[0]!.total) : 0;
    const found = await this.prisma.question.findMany({
      where: { id: { in: ids } },
      include: listInclude,
    });
    const byId = new Map(found.map((f) => [f.id, f]));
    const refs = await this.topics.refs(found.map((f) => f.topicId));
    return {
      items: ids.map((id) => this.toListItem(byId.get(id)!, refs)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async get(id: string): Promise<QuestionDetailDto> {
    const q = await this.prisma.question.findFirst({
      where: { id, deletedAt: null },
      include: listInclude,
    });
    if (!q?.currentVersion) throw notFound();
    const versions = await this.prisma.questionVersion.findMany({
      where: { questionId: id },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, createdAt: true, createdBy: staffSelect },
    });
    return {
      ...this.toListItem(q, await this.topics.refs([q.topicId])),
      currentVersion: this.toVersion(q.currentVersion),
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        createdAt: v.createdAt.toISOString(),
        createdBy: v.createdBy,
      })),
    };
  }

  async getVersion(id: string, version: number): Promise<QuestionVersionDto> {
    const v = await this.prisma.questionVersion.findFirst({
      where: { questionId: id, version, question: { deletedAt: null } },
      include: { createdBy: staffSelect },
    });
    if (!v) throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Version not found.');
    return this.toVersion(v);
  }

  async tags(): Promise<{ tag: string; count: number }[]> {
    const rows = await this.prisma.$queryRaw<{ tag: string; count: bigint }[]>`
      SELECT t."tag"::text AS tag, count(*) AS count
      FROM "question_tags" t JOIN "questions" q ON q."id" = t."question_id"
      WHERE q."deleted_at" IS NULL
      GROUP BY t."tag" ORDER BY count(*) DESC, t."tag" ASC LIMIT 500`;
    return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
  }

  private toVersion(v: VersionRow): QuestionVersionDto {
    return {
      id: v.id,
      version: v.version,
      createdAt: v.createdAt.toISOString(),
      createdBy: v.createdBy,
      stem: v.stem,
      options: v.options as { id: string; body: unknown }[],
      correctOptionId: v.correctOptionId,
      explanation: v.explanation ?? null,
    };
  }

  private toListItem(q: QuestionRow, refs: Map<string, TopicRefDto>): QuestionListItemDto {
    const v = q.currentVersion!;
    return {
      id: q.id,
      topic: refs.get(q.topicId) ?? {
        id: q.topicId,
        name: '?',
        color: null,
        breadcrumb: ['?'],
        rootId: q.topicId,
      },
      sourceExam: q.sourceExam
        ? { id: q.sourceExam.id, name: q.sourceExam.name, year: q.sourceExam.year }
        : null,
      status: q.status,
      difficulty: q.difficulty,
      tags: q.tags.map((t) => t.tag).sort((a, b) => a.localeCompare(b, 'en')),
      version: v.version,
      currentVersionId: v.id,
      stem: v.stem,
      hasImage: v.hasImage,
      hasExplanation: v.hasExplanation,
      createdBy: q.createdBy,
      createdAt: q.createdAt.toISOString(),
      updatedAt: q.updatedAt.toISOString(),
    };
  }
}
