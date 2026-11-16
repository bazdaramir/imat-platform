import {
  Controller,
  Get,
  Headers,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { ErrorCodes } from '@imat/shared';
import { CurrentAuth, Roles, SkipRateLimit } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { MediaService } from './media.service';
import { AttemptsService } from '../attempts/attempts.service';
import { ResultsService } from '../results/results.service';

/** Upload: staff (question authors). */
@Controller('admin/media')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
export class MediaAdminController {
  constructor(private readonly media: MediaService) {}

  @Post()
  async upload(@Req() req: AppRequest, @CurrentAuth() auth: AuthContext) {
    if (!req.isMultipart())
      throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'Expected a multipart upload.');
    const part = await req.file();
    if (!part) throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'No file uploaded.');
    const buf = await part.toBuffer();
    return this.media.uploadImage(buf, { auth, ip: clientIp(req) });
  }
}

/**
 * Serving. Staff may read any image. A candidate may read only the images of an exam they are
 * taking, through a signed link bound to their user + attempt (§3.4); anything else is a 404.
 */
@Controller('media')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER', 'CANDIDATE')
@SkipRateLimit()
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly attempts: AttemptsService,
    private readonly results: ResultsService,
  ) {}

  /** In-exam links (exam images) or review links (after release, incl. explanation images). */
  private async candidateMayRead(
    userId: string,
    mediaId: string,
    q: { a?: string; e?: string; s?: string },
  ) {
    if (await this.attempts.authorizeMedia(userId, mediaId, q)) return true;
    const attemptId = this.attempts.signatureValid(userId, q);
    return attemptId ? this.results.reviewMediaAllowed(userId, attemptId, mediaId) : false;
  }

  @Get(':id')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: { a?: string; e?: string; s?: string },
    @CurrentAuth() auth: AuthContext,
    @Headers('if-none-match') inm: string | undefined,
    @Res() reply: FastifyReply,
  ) {
    if (auth.role === 'CANDIDATE' && !(await this.candidateMayRead(auth.userId, id, q))) {
      throw apiError(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, 'Not found.');
    }
    const m = await this.media.read(id);
    const etag = `"${m.sha256.slice(0, 32)}"`;
    reply
      .header('Cache-Control', 'private, max-age=86400')
      .header('ETag', etag)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; sandbox");
    if (inm === etag) return reply.status(304).send();
    return reply.type(m.mime).send(m.data);
  }
}
