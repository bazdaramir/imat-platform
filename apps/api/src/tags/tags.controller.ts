import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { createTagSchema, updateTagSchema } from '@imat/shared';
import { CurrentAuth, Roles } from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { TagsService } from './tags.service';

type TagBody = { name: string; color?: string | null; description?: string | null };

@Controller('admin/tags')
@Roles('SUPER_ADMIN')
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  list() {
    return this.tags.list();
  }

  @Post()
  create(
    @Body(zod(createTagSchema)) body: TagBody,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.tags.create(body, { auth, ip: clientIp(req) });
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updateTagSchema)) body: Partial<TagBody>,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.tags.update(id, body, { auth, ip: clientIp(req) });
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.tags.remove(id, { auth, ip: clientIp(req) });
  }
}
