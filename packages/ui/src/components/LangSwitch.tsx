import { Languages } from 'lucide-react';
import { getLocale, switchLocale } from '../i18n';
import { useSite } from '../site';
import { cn } from '../cn';

/** English ⇄ Persian, shown only while the team has switched the Persian option on. */
export function LangSwitch({ className }: { className?: string }) {
  const site = useSite();
  if (!site.flags.persianUi) return null;
  const next = getLocale() === 'fa' ? 'en' : 'fa';
  return (
    <button
      type="button"
      onClick={() => switchLocale(next)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm font-medium text-ink hover:bg-surface-sunken',
        className,
      )}
      lang={next}
      data-testid="lang-switch"
    >
      <Languages className="h-4 w-4" aria-hidden />
      {next === 'fa' ? 'فارسی' : 'English'}
    </button>
  );
}
