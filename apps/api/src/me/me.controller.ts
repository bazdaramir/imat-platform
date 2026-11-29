import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { CurrentAuth, Roles } from '../common/decorators';
import type { AuthContext } from '../common/http';
import { CandidateExamsService } from '../exams/candidate-exams.service';
import { ResultsService } from '../results/results.service';

/** Candidate-only area (/api/v1/me/*). Results & archive arrive in Stage 5. */
@Controller('me')
@Roles('CANDIDATE')
export class MeController {
  constructor(
    private readonly candidateExams: CandidateExamsService,
    private readonly results: ResultsService,
  ) {}

  /** "My Exams": only exams enabled for this candidate (C5), with times. */
  @Get('exams')
  exams(@CurrentAuth() auth: AuthContext) {
    return this.candidateExams.list(auth.userId);
  }

  @Get('exams/:id')
  exam(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.candidateExams.get(auth.userId, id);
  }

  /** Released results (report-card summaries; feeds the trend chart). */
  @Get('results')
  resultList(@CurrentAuth() auth: AuthContext) {
    return this.results.list(auth.userId);
  }

  /** Report card. 403 RESULTS_NOT_RELEASED until the release rule allows it. */
  @Get('results/:examId')
  reportCard(@CurrentAuth() auth: AuthContext, @Param('examId', ParseUUIDPipe) examId: string) {
    return this.results.reportCard(auth.userId, examId);
  }

  /** Question-by-question review (needs results AND the answer key rule). */
  @Get('results/:examId/review')
  review(@CurrentAuth() auth: AuthContext, @Param('examId', ParseUUIDPipe) examId: string) {
    return this.results.review(auth.userId, examId);
  }

  /** The answer-sheet grid; correct answers only once the key is released. */
  @Get('results/:examId/sheet')
  sheet(@CurrentAuth() auth: AuthContext, @Param('examId', ParseUUIDPipe) examId: string) {
    return this.results.answerGrid(auth.userId, examId);
  }

  @Get('archive')
  archive(@CurrentAuth() auth: AuthContext) {
    return this.results.archive(auth.userId);
  }
}
