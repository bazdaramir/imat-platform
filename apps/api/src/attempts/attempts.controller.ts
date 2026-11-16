import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { answerInputSchema, type AnswerInput } from '@imat/shared';
import { CurrentAuth, Roles, SkipRateLimit } from '../common/decorators';
import type { AuthContext } from '../common/http';
import { zod } from '../common/zod.pipe';
import { AttemptsService } from './attempts.service';

/**
 * Exam room API (candidates only). Rate limiting is skipped on purpose: these calls are
 * session-bound, idempotent and bounded by the attempt itself (1,000 candidates × debounced saves).
 */
@Controller()
@Roles('CANDIDATE')
@SkipRateLimit()
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  /** Start or resume: whole exam + answers + clock in one response. */
  @Post('me/exams/:examId/attempt')
  @HttpCode(200)
  start(@CurrentAuth() auth: AuthContext, @Param('examId', ParseUUIDPipe) examId: string) {
    return this.attempts.start(auth.userId, examId);
  }

  /** Heartbeat (every 30 s) and resume-after-reconnect. */
  @Get('attempts/:attemptId')
  state(@CurrentAuth() auth: AuthContext, @Param('attemptId', ParseUUIDPipe) id: string) {
    return this.attempts.state(auth.userId, id);
  }

  @Put('attempts/:attemptId/answers/:examQuestionId')
  save(
    @CurrentAuth() auth: AuthContext,
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Param('examQuestionId', ParseUUIDPipe) examQuestionId: string,
    @Body(zod(answerInputSchema)) body: AnswerInput,
  ) {
    return this.attempts.saveAnswer(auth.userId, attemptId, examQuestionId, body);
  }

  @Post('attempts/:attemptId/submit')
  @HttpCode(200)
  submit(@CurrentAuth() auth: AuthContext, @Param('attemptId', ParseUUIDPipe) id: string) {
    return this.attempts.submit(auth.userId, id);
  }
}
