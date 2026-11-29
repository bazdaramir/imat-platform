import { useQuery } from '@tanstack/react-query';
import {
  siteContentSchema,
  DEFAULT_CONTACT,
  DEFAULT_FLAGS,
  DEFAULT_SITE_CONTENT,
  type PublicSiteDto,
} from '@imat/shared';
import { api } from './api';
import { getLocale } from './i18n';

/** Where the admin editor leaves unsaved texts for the preview page (this browser only). */
export const SITE_PREVIEW_KEY = 'ea-site-preview';
export const SITE_PREVIEW_PATH = '/preview/site';

function previewDraft(): PublicSiteDto | null {
  try {
    if (window.location.pathname !== SITE_PREVIEW_PATH) return null;
    const draft = JSON.parse(localStorage.getItem(SITE_PREVIEW_KEY) ?? 'null') as PublicSiteDto;
    return draft && siteContentSchema.safeParse(draft.content).success ? draft : null;
  } catch {
    return null;
  }
}

/**
 * The public texts, contact links and switches the team edits in the admin panel. Until the server answers (or if it
 * cannot be reached) the built-in defaults are used, so the pages never render empty.
 */
export function useSite(): PublicSiteDto {
  const lang = getLocale();
  const q = useQuery({
    queryKey: ['public-site', lang],
    queryFn: () => api<PublicSiteDto>(`/public/site?lang=${lang}`),
    staleTime: 60_000,
    retry: 1,
  });
  return (
    previewDraft() ??
    q.data ?? {
      lang,
      content: DEFAULT_SITE_CONTENT[lang],
      contact: DEFAULT_CONTACT,
      flags: DEFAULT_FLAGS,
    }
  );
}

/** Where "contact the admin" buttons lead: Telegram, else e-mail, else nowhere (the button is then hidden). */
export function contactHref(contact: PublicSiteDto['contact']): string | null {
  if (contact.telegramUrl) return contact.telegramUrl;
  if (contact.email) return `mailto:${contact.email}`;
  return null;
}
