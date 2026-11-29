import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  adminResultsQuerySchema,
  exportCreateSchema,
  type AdminResultsQuery,
  type ExportCreateInput,
} from '@imat/shared';
import { CurrentAuth, Roles } from '../common/decorators';
import { clientIp, type AppRequest, type AuthContext } from '../common/http';
import { zod } from '../common/zod.pipe';
import { ExportsService } from '../exports/exports.service';
import { ResultsService } from './results.service';
import { RecalculateService } from './recalculate.service';

/** Results table, release, and exports — Super Admin only (A8: admin only; designers never see candidate data). */
@Controller('admin')
@Roles('SUPER_ADMIN')
export class ResultsAdminController {
  constructor(
    private readonly results: ResultsService,
    private readonly exports: ExportsService,
    private readonly recalc: RecalculateService,
  ) {}

  @Get('exams/:id/results')
  list(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(zod(adminResultsQuerySchema)) q: AdminResultsQuery,
  ) {
    return this.results.adminResults(id, q);
  }

  /** All results of one candidate, released or not. */
  @Get('users/:id/results')
  userResults(@Param('id', ParseUUIDPipe) id: string) {
    return this.results.adminUserResults(id);
  }

  /** One candidate's report card for an exam (no release gating). */
  @Get('users/:id/results/:examId')
  userReportCard(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('examId', ParseUUIDPipe) examId: string,
  ) {
    return this.results.adminUserReportCard(id, examId);
  }

  /** Every question, the candidate's choice and the right answer. */
  @Get('users/:id/results/:examId/answers')
  userAnswers(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('examId', ParseUUIDPipe) examId: string,
  ) {
    return this.results.adminUserAnswers(id, examId);
  }

  /** After correcting an answer key: score, percentage, percentile and rank for the whole exam again. */
  @Post('exams/:id/recalculate')
  @HttpCode(202)
  recalculate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.recalc.start({ examId: id, userId: auth.userId, ip: clientIp(req) });
  }

  /** Progress of the running (or last) recalculation. */
  @Get('exams/:id/recalculate')
  recalculation(@Param('id', ParseUUIDPipe) id: string) {
    return this.recalc.status(id);
  }

  /** Manual release, or recompute ranking and statistics. */
  @Post('exams/:id/results/publish')
  @HttpCode(200)
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { force?: boolean } | undefined,
  ) {
    // force = "treat the ranking as final now" (WAIT_FOR_ALL_REGIONS, §7)
    await this.results.adminPublish(id, body?.force === true);
    return this.results.adminResults(id, { page: 1, pageSize: 50, sort: 'score' });
  }

  @Post('exams/:id/exports')
  @HttpCode(202)
  createExport(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(exportCreateSchema)) body: ExportCreateInput,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.exports.create(id, body, auth, clientIp(req));
  }

  @Get('exports/:jobId')
  exportStatus(@Param('jobId', ParseUUIDPipe) jobId: string) {
    return this.exports.get(jobId);
  }

  @Get('exports/:jobId/download')
  async download(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Res() reply: FastifyReply,
  ) {
    const f = await this.exports.download(jobId, auth, clientIp(req));
    return reply
      .header('Content-Type', f.mime)
      .header('Content-Disposition', `attachment; filename="${f.name}"`)
      .header('Cache-Control', 'private, no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .send(f.data);
  }
}
