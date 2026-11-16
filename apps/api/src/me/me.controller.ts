import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { CurrentAuth, Roles } from '../common/decorators';
import type { AuthContext } from '../common/http';
import { CandidateExamsService } from '../exams/candidate-exams.service';

/** Candidate-only area (/api/v1/me/*). Results & archive arrive in Stage 5. */
@Controller('me')
@Roles('CANDIDATE')
export class MeController {
  constructor(private readonly candidateExams: CandidateExamsService) {}

  /** "My Exams": only exams enabled for this candidate (C5), with times. */
  @Get('exams')
  exams(@CurrentAuth() auth: AuthContext) {
    return this.candidateExams.list(auth.userId);
  }

  @Get('exams/:id')
  exam(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.candidateExams.get(auth.userId, id);
  }

  @Get('results')
  results() {
    return { items: [] };
  }

  @Get('archive')
  archive() {
    return { items: [] };
  }
}
