import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  answerProblemReportSchema,
  createProblemReportSchema,
  problemReportQuerySchema,
  type AnswerProblemReport,
  type CreateProblemReport,
  type ReportStatus,
} from '@imat/shared';
import { CurrentAuth, Roles } from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { ReportsService } from './reports.service';

@Controller('me')
@Roles('CANDIDATE')
export class MyReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports')
  mine(@CurrentAuth() auth: AuthContext) {
    return this.reports.mine(auth.userId);
  }

  @Post('exams/:examId/reports')
  @HttpCode(201)
  create(
    @CurrentAuth() auth: AuthContext,
    @Param('examId', ParseUUIDPipe) examId: string,
    @Body(zod(createProblemReportSchema)) body: CreateProblemReport,
  ) {
    return this.reports.create(auth.userId, examId, body);
  }
}

/** Super Admin only: the reports carry candidate names. */
@Controller('admin/reports')
@Roles('SUPER_ADMIN')
export class ReportsAdminController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  list(@Query(zod(problemReportQuerySchema)) q: { status?: ReportStatus }) {
    return this.reports.list(q.status);
  }

  @Patch(':id')
  answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(answerProblemReportSchema)) body: AnswerProblemReport,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.reports.answer(id, body, auth, clientIp(req));
  }
}
