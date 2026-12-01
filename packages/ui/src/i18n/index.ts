import en from './en.json';
import fa from './fa.json';
import type { SiteLang } from '@imat/shared';

export type MessageKey = keyof typeof en;
type Vars = Record<string, string | number>;

const dictionaries: Record<SiteLang, Record<string, string>> = { en, fa };
const STORE = 'ea-lang';
/** English unless the candidate app switched on the Persian option (the admin panel never does). */
let locale: SiteLang = 'en';

export const getLocale = (): SiteLang => locale;

/**
 * Called once by the candidate app before it renders: applies the language the visitor chose earlier. Only the site's
 * own words are translated; exam questions and answers always stay in English, left-to-right.
 */
export function initLocale(): SiteLang {
  try {
    locale = window.localStorage.getItem(STORE) === 'fa' ? 'fa' : 'en';
  } catch {
    locale = 'en';
  }
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr';
  return locale;
}

export const isPersian = () => locale === 'fa';

/** Remembers the choice and reloads, so every screen is rebuilt in the new language and direction. */
export function switchLocale(next: SiteLang): void {
  try {
    window.localStorage.setItem(STORE, next);
  } catch {
    /* the choice is just not remembered */
  }
  window.location.reload();
}

/** Minimal translator: t('users.selected', { count: 3 }) → "3 selected". Missing Persian strings fall back to English. */
export function t(key: MessageKey, vars?: Vars): string {
  const raw = dictionaries[locale][key] ?? en[key] ?? key;
  if (!vars) return raw;
  // A value dropped into a Persian sentence ("3 h 51 min", a date) keeps its own left-to-right order.
  const isolate = (v: string) => (locale === 'fa' && /[A-Za-z0-9]/.test(v) ? `⁦${v}⁩` : v);
  return raw.replace(/\{(\w+)\}/g, (_, k: string) =>
    k in vars ? isolate(String(vars[k])) : `{${k}}`,
  );
}
