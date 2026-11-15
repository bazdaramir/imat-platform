import {
  Controller,
  Get,
  Headers,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { ErrorCodes } from '@imat/shared';
import { CurrentAuth, Roles, SkipRateLimit } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { MediaService } from './media.service';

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
 * Serving. Stage 2: staff only. Stage 4 adds short-lived signed URLs bound to the candidate's
 * session for images inside an active attempt (§3.4).
 */
@Controller('media')
@Roles('SUPER_ADMIN', 'QUESTION_DESIGNER')
@SkipRateLimit()
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Get(':id')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-none-match') inm: string | undefined,
    @Res() reply: FastifyReply,
  ) {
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
