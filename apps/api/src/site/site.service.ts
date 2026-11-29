import { Injectable } from '@nestjs/common';
import {
  DEFAULT_CONTACT,
  DEFAULT_FLAGS,
  DEFAULT_SITE_CONTENT,
  mergeSiteContent,
  siteContactSchema,
  siteContentSchema,
  siteFlagsSchema,
  type PublicSiteDto,
  type SiteContact,
  type SiteContent,
  type SiteFlags,
  type SiteLang,
} from '@imat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/http';

const contentKey = (lang: SiteLang) => `site.content.${lang}`;
const SETTINGS_KEY = 'site.settings';
/** Public reads are cached this long per process, so a change shows everywhere within a few seconds. */
const TTL_MS = 10_000;

/** The public texts, contact links and switches the client edits from the admin panel. */
@Injectable()
export class SiteService {
  private cache = new Map<SiteLang, { at: number; value: PublicSiteDto }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async settings(): Promise<{ contact: SiteContact; flags: SiteFlags }> {
    const row = await this.prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
    const v = (row?.value ?? {}) as { contact?: unknown; flags?: unknown };
    const contact = siteContactSchema.safeParse({ ...DEFAULT_CONTACT, ...(v.contact as object) });
    const flags = siteFlagsSchema.safeParse({ ...DEFAULT_FLAGS, ...(v.flags as object) });
    return {
      contact: contact.success ? contact.data : DEFAULT_CONTACT,
      flags: flags.success ? flags.data : DEFAULT_FLAGS,
    };
  }

  async content(lang: SiteLang): Promise<SiteContent> {
    const row = await this.prisma.setting.findUnique({ where: { key: contentKey(lang) } });
    return mergeSiteContent(lang, row?.value);
  }

  async publicSite(requested: SiteLang): Promise<PublicSiteDto> {
    const hit = this.cache.get(requested);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
    const s = await this.settings();
    // Persian is served only while the switch is on.
    const lang: SiteLang = requested === 'fa' && s.flags.persianUi ? 'fa' : 'en';
    const value = { lang, content: await this.content(lang), ...s };
    this.cache.set(requested, { at: Date.now(), value });
    return value;
  }

  async editorData(lang: SiteLang) {
    return {
      lang,
      content: await this.content(lang),
      defaults: DEFAULT_SITE_CONTENT[lang],
      ...(await this.settings()),
    };
  }

  async putContent(lang: SiteLang, input: SiteContent, actor: AuthContext, ip: string) {
    const next = siteContentSchema.parse(input);
    const before = await this.content(lang);
    await this.prisma.setting.upsert({
      where: { key: contentKey(lang) },
      create: { key: contentKey(lang), value: next as object },
      update: { value: next as object },
    });
    const changed = (Object.keys(next) as (keyof SiteContent)[]).filter(
      (k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]),
    );
    await this.audit.log({
      actorId: actor.userId,
      action: 'site.content_update',
      entity: 'settings',
      entityId: contentKey(lang),
      diff: {
        sections: changed,
        before: Object.fromEntries(changed.map((k) => [k, before[k]])),
      },
      ip,
    });
    this.cache.clear();
    return this.editorData(lang);
  }

  async putSettings(
    input: { contact: SiteContact; flags: SiteFlags },
    actor: AuthContext,
    ip: string,
  ) {
    const before = await this.settings();
    await this.prisma.setting.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, value: input as object },
      update: { value: input as object },
    });
    await this.audit.log({
      actorId: actor.userId,
      action: 'site.settings_update',
      entity: 'settings',
      entityId: SETTINGS_KEY,
      diff: { before, after: input },
      ip,
    });
    this.cache.clear();
    return this.settings();
  }
}
