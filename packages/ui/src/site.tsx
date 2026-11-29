import { useQuery } from '@tanstack/react-query';
import {
  DEFAULT_CONTACT,
  DEFAULT_FLAGS,
  DEFAULT_SITE_CONTENT,
  type PublicSiteDto,
} from '@imat/shared';
import { api } from './api';
import { getLocale } from './i18n';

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
