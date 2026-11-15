import en from './en.json';

export type MessageKey = keyof typeof en;
type Vars = Record<string, string | number>;

const dictionaries: Record<string, Record<string, string>> = { en };
const locale = 'en'; // Only English ships in phase 1; the dictionary makes other languages possible later.

/** Minimal translator: t('users.selected', { count: 3 }) → "3 selected". */
export function t(key: MessageKey, vars?: Vars): string {
  const raw = dictionaries[locale]?.[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}
