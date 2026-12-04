import { useEffect } from 'react';
import type { SiteLang } from '@imat/shared';
import { getLocale, switchLocale, t } from '../i18n';
import { useSite } from '../site';
import { cn } from '../cn';

const OPTIONS: { lang: SiteLang; label: string; name: string }[] = [
  { lang: 'en', label: 'EN', name: 'English' },
  { lang: 'fa', label: 'فا', name: 'فارسی' },
];

/** English | Persian, both always visible. The team can switch the Persian option off in the admin panel. */
export function LangSwitch({
  className,
  tone = 'auto',
}: {
  className?: string;
  /** "onDark" for the hero's always-dark navigation tab. */
  tone?: 'auto' | 'onDark';
}) {
  const enabled = useSite().flags.persianUi;
  const current = getLocale();
  // a visitor who chose Persian before it was switched off goes back to English
  useEffect(() => {
    if (!enabled && current === 'fa') switchLocale('en');
  }, [enabled, current]);
  if (!enabled) return null;
  const dark = tone === 'onDark';
  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      dir="ltr"
      data-testid="lang-switch"
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border p-0.5',
        dark ? 'border-white/20' : 'border-fg/15',
        className,
      )}
    >
      {OPTIONS.map((o) => {
        const on = o.lang === current;
        return (
          <button
            key={o.lang}
            type="button"
            lang={o.lang}
            aria-pressed={on}
            aria-label={`${o.label} (${o.name})`}
            title={o.name}
            onClick={() => {
              if (!on) switchLocale(o.lang);
            }}
            data-testid={`lang-${o.lang}`}
            className={cn(
              'h-7 min-w-[2rem] cursor-pointer rounded-full border-0 px-2 text-xs font-semibold leading-none transition-colors',
              on
                ? dark
                  ? 'bg-[#F5EDD8] text-[#14100A]'
                  : 'bg-fg text-bg'
                : cn(
                    'bg-transparent',
                    dark ? 'text-[#F5EDD8]/80 hover:bg-white/10' : 'text-fg/70 hover:bg-fg/5',
                  ),
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
