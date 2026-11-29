import { Body, Controller, Get, Param, Put, Query, Req } from '@nestjs/common';
import {
  putSiteContentSchema,
  putSiteSettingsSchema,
  SITE_LANGS,
  type SiteContact,
  type SiteContent,
  type SiteFlags,
  type SiteLang,
} from '@imat/shared';
import { z } from 'zod';
import { CurrentAuth, Public, Roles } from '../common/decorators';
import { AppRequest, AuthContext, clientIp } from '../common/http';
import { zod } from '../common/zod.pipe';
import { SiteService } from './site.service';

const langParam = z.enum(SITE_LANGS);
const langQuery = z.object({ lang: z.enum(SITE_LANGS).catch('en').default('en') });

@Controller('public')
@Public()
export class PublicSiteController {
  constructor(private readonly site: SiteService) {}

  /** Texts, contact links and switches for the public pages (no session). */
  @Get('site')
  get(@Query(zod(langQuery)) q: { lang: SiteLang }) {
    return this.site.publicSite(q.lang);
  }
}

@Controller('admin/site')
@Roles('SUPER_ADMIN')
export class SiteAdminController {
  constructor(private readonly site: SiteService) {}

  @Get(':lang')
  editor(@Param('lang', zod(langParam)) lang: SiteLang) {
    return this.site.editorData(lang);
  }

  @Put('content/:lang')
  putContent(
    @Param('lang', zod(langParam)) lang: SiteLang,
    @Body(zod(putSiteContentSchema)) b: { content: SiteContent },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.site.putContent(lang, b.content, auth, clientIp(req));
  }

  @Put('settings')
  putSettings(
    @Body(zod(putSiteSettingsSchema)) b: { contact: SiteContact; flags: SiteFlags },
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.site.putSettings(b, auth, clientIp(req));
  }
}
