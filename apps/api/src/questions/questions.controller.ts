import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  listQuestionsQuerySchema,
  questionInputSchema,
  type ListQuestionsQuery,
  type QuestionInput,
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

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.questions.remove(id, { auth, ip: clientIp(req) });
  }
}
