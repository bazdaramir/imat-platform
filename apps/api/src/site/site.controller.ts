import { Body, Controller, Get, Param, Put, Query, Req, Res } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import {
  putSiteContentSchema,
  putSiteSettingsSchema,
  resultsRulesSchema,
  type ResultsRules,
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
import { ResultsRulesService } from '../results/rules.service';

const langParam = z.enum(SITE_LANGS);
const langQuery = z.object({ lang: z.enum(SITE_LANGS).catch('en').default('en') });

@Controller('public')
@Public()
export class PublicSiteController {
  constructor(private readonly site: SiteService) {}

  /** Texts, contact links and switches for the public pages (no session). */
  @Get('site')
  async get(
    @Query(zod(langQuery)) q: { lang: SiteLang },
    @Req() req: AppRequest,
    @Res() reply: FastifyReply,
  ) {
    const body = JSON.stringify(await this.site.publicSite(q.lang));
    const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    // revalidated on every load, but an unchanged document is not sent again
    reply.header('ETag', etag).header('Cache-Control', 'no-cache');
    if (req.headers['if-none-match']?.replace(/^W\//, '') === etag) return reply.status(304).send();
    return reply.header('Content-Type', 'application/json; charset=utf-8').send(body);
  }
}

@Controller('admin/site')
@Roles('SUPER_ADMIN')
export class SiteAdminController {
  constructor(
    private readonly site: SiteService,
    private readonly rules: ResultsRulesService,
  ) {}

  /** How report cards are computed (negative ratio, status limits). */
  @Get('results-rules')
  resultsRules() {
    return this.rules.get();
  }

  @Put('results-rules')
  putResultsRules(
    @Body(zod(resultsRulesSchema)) b: ResultsRules,
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
  ) {
    return this.rules.put(b, auth, clientIp(req));
  }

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
