import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  bulkQuestionsSchema,
  listQuestionsQuerySchema,
  questionInputSchema,
  questionStatusSchema,
  type BulkQuestionsInput,
  type ListQuestionsQuery,
  type QuestionInput,
  type QuestionStatusInput,
} from '@imat/shared';
import { CurrentAuth, Roles } from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { QuestionsService } from './questions.service';

/** Question bank (A3) — staff only; candidates never reach these routes. */
@Controller('admin/questions')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Get()
  list(@Query(zod(listQuestionsQuerySchema)) q: ListQuestionsQuery) {
    return this.questions.list(q);
  }

  /** Numbers for the bank tabs: drafts, ready, archived. */
  @Get('counts')
  counts() {
    return this.questions.counts();
  }

  @Get('tags')
  tags() {
    return this.questions.tags();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.questions.get(id);
  }

  @Get(':id/versions/:version')
  version(@Param('id', ParseUUIDPipe) id: string, @Param('version', ParseIntPipe) version: number) {
    return this.questions.getVersion(id, version);
  }

  @Post()
  create(
    @Body(zod(questionInputSchema)) body: QuestionInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.questions.create(body, { auth, ip: clientIp(req) });
  }

  /** Content changes create a new immutable version; metadata changes do not. */
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(questionInputSchema)) body: QuestionInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.questions.update(id, body, { auth, ip: clientIp(req) });
  }

  /** Archive / restore / draft ↔ ready for many questions at once. */
  @Post('bulk')
  @HttpCode(200)
  bulk(
    @Body(zod(bulkQuestionsSchema)) body: BulkQuestionsInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.questions.bulk(body, { auth, ip: clientIp(req) });
  }

  @Patch(':id/status')
  status(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(questionStatusSchema)) body: QuestionStatusInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.questions.setStatus(id, body.status, { auth, ip: clientIp(req) });
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.questions.remove(id, { auth, ip: clientIp(req) });
  }
}
