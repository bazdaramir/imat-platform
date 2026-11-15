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
import { z } from 'zod';
import {
  ErrorCodes,
  sourceExamInputSchema,
  subjectInputSchema,
  type SourceExamDto,
  type SubjectDto,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentAuth, Roles } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';

type SubjectInput = z.infer<typeof subjectInputSchema>;
type SourceInput = z.infer<typeof sourceExamInputSchema>;

const conflict = (what: string) =>
  apiError(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, `${what} already exists.`);
const isDup = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Subjects (configurable table, A3) and source exams ("origin exam" labels). */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async subjects(): Promise<SubjectDto[]> {
    const rows = await this.prisma.subject.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { questions: { where: { deletedAt: null } } } } },
    });
    return rows.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      sortOrder: s.sortOrder,
      color: s.color,
      questionCount: s._count.questions,
    }));
  }

  async upsertSubject(
    id: string | null,
    input: Partial<SubjectInput>,
    actor: { auth: AuthContext; ip: string },
  ) {
    try {
      const s = id
        ? await this.prisma.subject.update({ where: { id }, data: input })
        : await this.prisma.subject.create({ data: input as SubjectInput });
      await this.audit.log({
        actorId: actor.auth.userId,
        action: id ? 'subject.update' : 'subject.create',
        entity: 'subject',
        entityId: s.id,
        diff: input,
        ip: actor.ip,
      });
      return s;
    } catch (e) {
      if (isDup(e)) throw conflict('A subject with this code');
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Subject not found.');
      }
      throw e;
    }
  }

  async sources(): Promise<SourceExamDto[]> {
    const rows = await this.prisma.sourceExam.findMany({
      orderBy: [{ year: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }],
      include: { _count: { select: { questions: { where: { deletedAt: null } } } } },
    });
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      year: s.year,
      notes: s.notes,
      questionCount: s._count.questions,
    }));
  }

  async upsertSource(
    id: string | null,
    input: Partial<SourceInput>,
    actor: { auth: AuthContext; ip: string },
  ) {
    const name = input.name?.trim();
    if (name) {
      const dup = await this.prisma.sourceExam.findFirst({
        where: {
          name: { equals: name, mode: 'insensitive' },
          year: input.year ?? null,
          ...(id ? { id: { not: id } } : {}),
        },
      });
      if (dup) throw conflict('A source exam with this name and year');
    }
    const s = id
      ? await this.prisma.sourceExam.update({ where: { id }, data: input }).catch((e) => {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
            throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Source exam not found.');
          }
          throw e;
        })
      : await this.prisma.sourceExam.create({
          data: { name: name!, year: input.year ?? null, notes: input.notes ?? null },
        });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: id ? 'source_exam.update' : 'source_exam.create',
      entity: 'source_exam',
      entityId: s.id,
      diff: input,
      ip: actor.ip,
    });
    return { id: s.id, name: s.name, year: s.year, notes: s.notes };
  }

  async deleteSource(id: string, actor: { auth: AuthContext; ip: string }) {
    const n = await this.prisma.question.count({ where: { sourceExamId: id } });
    if (n > 0)
      throw apiError(
        HttpStatus.CONFLICT,
        ErrorCodes.CONFLICT,
        'This source exam is used by questions.',
      );
    await this.prisma.sourceExam.delete({ where: { id } }).catch(() => {
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Source exam not found.');
    });
    await this.audit.log({
      actorId: actor.auth.userId,
      action: 'source_exam.delete',
      entity: 'source_exam',
      entityId: id,
      ip: actor.ip,
    });
    return { ok: true };
  }
}

@Controller('admin')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('subjects')
  subjects() {
    return this.catalog.subjects();
  }

  @Post('subjects')
  @Roles('SUPER_ADMIN')
  createSubject(
    @Body(zod(subjectInputSchema)) body: SubjectInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.catalog.upsertSubject(null, body, { auth, ip: clientIp(req) });
  }

  @Patch('subjects/:id')
  @Roles('SUPER_ADMIN')
  updateSubject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(subjectInputSchema.partial())) body: Partial<SubjectInput>,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.catalog.upsertSubject(id, body, { auth, ip: clientIp(req) });
  }

  @Get('source-exams')
  sources() {
    return this.catalog.sources();
  }

  @Post('source-exams')
  createSource(
    @Body(zod(sourceExamInputSchema)) body: SourceInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.catalog.upsertSource(null, body, { auth, ip: clientIp(req) });
  }

  @Patch('source-exams/:id')
  updateSource(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(sourceExamInputSchema.partial())) body: Partial<SourceInput>,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.catalog.upsertSource(id, body, { auth, ip: clientIp(req) });
  }

  @Delete('source-exams/:id')
  @Roles('SUPER_ADMIN')
  deleteSource(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.catalog.deleteSource(id, { auth, ip: clientIp(req) });
  }
}
