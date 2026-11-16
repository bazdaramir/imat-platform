import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import {
  examAccessSchema,
  examCreateSchema,
  examSettingsSchema,
  examStructureSchema,
  extraTimeSchema,
  regionOverrideSchema,
  listExamsQuerySchema,
  makeupCreateSchema,
  type ExamAccessInput,
  type ExamCreateInput,
  type ExamSettingsInput,
  type ExamStructureInput,
  type RegionOverrideInput,
  type ListExamsQuery,
} from '@imat/shared';
import { CurrentAuth, Roles } from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { ExamsService } from './exams.service';

const csv = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').filter(Boolean) : []));
const previewQuerySchema = z.object({
  mode: z.enum(['OPT_IN', 'OPT_OUT']),
  tagIds: csv,
  userIds: csv,
});

/**
 * Exam builder (A4, A6, A7). Designers build content and schedules; who may sit the exam
 * (access rules, A2) and the lifecycle (publish/archive/make-ups) are Super Admin decisions.
 */
@Controller('admin')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
export class ExamsController {
  constructor(private readonly exams: ExamsService) {}

  @Get('exam-templates')
  templates() {
    return this.exams.templates();
  }

  @Get('exams')
  list(@Query(zod(listExamsQuerySchema)) q: ListExamsQuery) {
    return this.exams.list(q);
  }

  @Post('exams')
  create(
    @Body(zod(examCreateSchema)) body: ExamCreateInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.create(body, { auth, ip: clientIp(req) });
  }

  @Get('exams/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.exams.get(id);
  }

  @Patch('exams/:id')
  settings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(examSettingsSchema)) body: ExamSettingsInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.updateSettings(id, body, { auth, ip: clientIp(req) });
  }

  @Put('exams/:id/structure')
  structure(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(examStructureSchema)) body: ExamStructureInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.updateStructure(id, body, { auth, ip: clientIp(req) });
  }

  @Get('exams/:id/access-preview')
  @Roles('SUPER_ADMIN')
  preview(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(zod(previewQuerySchema)) q: ExamAccessInput,
  ) {
    return this.exams.preview(id, q);
  }

  @Put('exams/:id/access')
  @Roles('SUPER_ADMIN')
  access(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(examAccessSchema)) body: ExamAccessInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.updateAccess(id, body, { auth, ip: clientIp(req) });
  }

  @Post('exams/:id/publish')
  @HttpCode(200)
  @Roles('SUPER_ADMIN')
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.publish(id, { auth, ip: clientIp(req) });
  }

  /** CR6: more time for one region after an outage (also moves the results release). */
  @Post('exams/:id/region-overrides')
  @HttpCode(200)
  @Roles('SUPER_ADMIN')
  setOverride(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(regionOverrideSchema)) body: RegionOverrideInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.setRegionOverride(id, body, { auth, ip: clientIp(req) });
  }

  @Delete('exams/:id/region-overrides/:region')
  @Roles('SUPER_ADMIN')
  clearOverride(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('region') region: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.clearRegionOverride(id, region === 'INTL' ? 'INTL' : 'IR', {
      auth,
      ip: clientIp(req),
    });
  }

  /** CR6: extra minutes for one candidate (audited). */
  @Post('attempts/:attemptId/extra-time')
  @HttpCode(200)
  @Roles('SUPER_ADMIN')
  extraTime(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body(zod(extraTimeSchema)) body: { minutes: number; reason: string },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.grantExtraTime(attemptId, body.minutes, body.reason, {
      auth,
      ip: clientIp(req),
    });
  }

  @Post('exams/:id/unpublish')
  @HttpCode(200)
  @Roles('SUPER_ADMIN')
  unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.unpublish(id, { auth, ip: clientIp(req) });
  }

  @Post('exams/:id/archive')
  @HttpCode(200)
  @Roles('SUPER_ADMIN')
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.archive(id, { auth, ip: clientIp(req) });
  }

  @Post('exams/:id/makeups')
  @Roles('SUPER_ADMIN')
  makeup(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(makeupCreateSchema)) body: z.infer<typeof makeupCreateSchema>,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.createManualMakeup(id, body, { auth, ip: clientIp(req) });
  }

  @Delete('exams/:id')
  @Roles('SUPER_ADMIN')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exams.remove(id, { auth, ip: clientIp(req) });
  }
}
