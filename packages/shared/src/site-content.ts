import { z } from 'zod';
import './zod-config';
import { DEFAULT_SITE_CONTENT, type SiteLang } from './site-defaults';

/**
 * Every piece of public text the client may want to change without a developer (CR-02, client feedback Nov 2026):
 * one document per language, stored in the `settings` table ("site.content.<lang>") and edited in the admin panel.
 * The front end never hard-codes these strings: it uses what the server sends, and falls back to these defaults.
 */
const line = z.string().trim().max(300);
const para = z.string().trim().max(2000);
const list = (max: number) => z.array(line.min(1)).max(max);
const heading = {
  eyebrow: line,
  title: line.min(1),
  /** Words of the title drawn in gold. */ accent: line,
};
const cards = (max: number) =>
  z.array(z.object({ title: line.min(1), text: para.min(1) })).max(max);

export const siteContentSchema = z.object({
  hero: z.object({ title: line.min(1), description: line, ctaLabel: line.min(1) }),
  marquee: z.object({ items: list(30) }),
  howItWorks: z.object({ ...heading, steps: cards(6) }),
  examRoom: z.object(heading),
  results: z.object({ ...heading, body: para }),
  features: z.object({ ...heading, cards: cards(8) }),
  pricing: z.object({
    eyebrow: line,
    title: line.min(1),
    /** Words of the title drawn in gold. */
    accent: line,
    body: para,
    planName: line,
    headline: line,
    payNote: para,
    contactText: para,
    contactCta: line.min(1),
    includes: list(15),
  }),
  faq: z.object({
    eyebrow: line,
    title: line.min(1),
    items: z.array(z.object({ q: line.min(1), a: para.min(1) })).max(30),
  }),
  finalCta: z.object({
    title: line.min(1),
    accent: line,
    body: para,
    button: line.min(1),
    bigText: line,
  }),
  footer: z.object({ note: line }),
  potato: z.object({ greeting: line.min(1), tips: list(40) }),
  messages: z.object({ loginHelp: para, accountPending: para }),
});
export type SiteContent = z.infer<typeof siteContentSchema>;
export type SiteSection = keyof SiteContent;

const contactUrl = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) => v === '' || /^https:\/\/[^\s]+$/i.test(v),
    'Use a full link that starts with https:// (or leave it empty)',
  );
/** The Telegram address may be typed as a bare username ("examabadsupport", "@examabadsupport"). */
const telegramUrl = z
  .string()
  .trim()
  .transform((v) =>
    /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/.test(v) ? `https://t.me/${v.replace(/^@/, '')}` : v,
  )
  .pipe(contactUrl);

export const siteContactSchema = z.object({
  /** e.g. https://t.me/the_admin_id (or just the username) */
  telegramUrl,
  email: z.union([z.literal(''), z.string().trim().email().max(200)]),
  instagramUrl: contactUrl,
  telegramChannelUrl: contactUrl,
});
export type SiteContact = z.infer<typeof siteContactSchema>;

export const siteFlagsSchema = z.object({
  /** Show the Persian / English switch to visitors and candidates (the exam text always stays English). */
  persianUi: z.boolean(),
  /** Show plan prices on the public page. Off: "prices vary, contact the admin". */
  showPrices: z.boolean(),
});
export type SiteFlags = z.infer<typeof siteFlagsSchema>;

/**
 * Stored overrides merged over the defaults, section by section. A stored section that no longer matches the schema
 * (older shape) is ignored, so a bad row can never break the public page.
 */
export function mergeSiteContent(lang: SiteLang, stored: unknown): SiteContent {
  const base = DEFAULT_SITE_CONTENT[lang];
  const out = { ...base } as Record<string, unknown>;
  if (stored && typeof stored === 'object') {
    for (const key of Object.keys(siteContentSchema.shape) as SiteSection[]) {
      const value = (stored as Record<string, unknown>)[key];
      if (value === undefined) continue;
      const merged = { ...(base[key] as object), ...(value as object) };
      const parsed = siteContentSchema.shape[key].safeParse(merged);
      if (parsed.success) out[key] = parsed.data;
    }
  }
  return out as SiteContent;
}

export const putSiteContentSchema = z.object({ content: siteContentSchema });
export const putSiteSettingsSchema = z.object({
  contact: siteContactSchema,
  flags: siteFlagsSchema,
});
