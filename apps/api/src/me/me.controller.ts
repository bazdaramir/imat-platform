import { Controller, Get } from '@nestjs/common';
import { CurrentAuth, Roles } from '../common/decorators';
import type { AuthContext } from '../common/http';

/**
 * Candidate-only area (/api/v1/me/*). Stage 3 adds "My Exams", Stage 5 results & archive.
 * Present now so role separation is enforced server-side from day one.
 */
@Controller('me')
@Roles('CANDIDATE')
export class MeController {
  @Get('exams')
  exams(@CurrentAuth() _auth: AuthContext) {
    return { items: [] };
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
