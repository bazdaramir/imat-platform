import {
  Controller,
  Get,
  HttpCode,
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
import { CurrentAuth, Roles } from '../common/decorators';
import { apiError, AppRequest, AuthContext, clientIp } from '../common/http';
import { buildTemplateXlsx } from './import-parser';
import { ImportsService } from './imports.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Controller('admin/imports')
@Roles('SUPER_ADMIN')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get('users/template')
  async template(@Res() reply: FastifyReply) {
    const buf = await buildTemplateXlsx();
    reply
      .header('Content-Type', XLSX)
      .header('Content-Disposition', 'attachment; filename="users-import-template.xlsx"')
      .send(buf);
  }

  /** multipart/form-data with a single `file` field (.xlsx or .csv). */
  @Post('users')
  async upload(
    @Req() req: AppRequest,
    @Query('generatePasswords') generatePasswords: string | undefined,
    @CurrentAuth() auth: AuthContext,
  ) {
    if (!req.isMultipart()) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'Expected a multipart file upload.',
      );
    }
    const part = await req.file();
    if (!part) throw apiError(HttpStatus.BAD_REQUEST, ErrorCodes.VALIDATION, 'No file uploaded.');
    const name = part.filename || 'upload.xlsx';
    if (!/\.(xlsx|csv)$/i.test(name)) {
      throw apiError(
        HttpStatus.BAD_REQUEST,
        ErrorCodes.VALIDATION,
        'Only .xlsx and .csv files are supported.',
      );
    }
    const buffer = await part.toBuffer();
    return this.imports.upload(
      { buffer, filename: name, mimetype: part.mimetype },
      generatePasswords === 'true' || generatePasswords === '1',
      { auth, ip: clientIp(req) },
    );
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.imports.toDto(id);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.imports.confirm(id, { auth, ip: clientIp(req) });
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.imports.cancel(id, { auth, ip: clientIp(req) });
  }

  /** One-time download of auto-generated credentials. */
  @Get(':id/credentials')
  async credentials(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Res() reply: FastifyReply,
  ) {
    const buf = await this.imports.takeCredentials(id, { auth, ip: clientIp(req) });
    reply
      .header('Content-Type', XLSX)
      .header('Cache-Control', 'no-store')
      .header('Content-Disposition', `attachment; filename="credentials-${id.slice(0, 8)}.xlsx"`)
      .send(buf);
  }
}
