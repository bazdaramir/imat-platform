import { t } from '@imat/ui';
import './marquee.css';

/**
 * Endless ticker of subjects (client feedback, Nov 2026): ONE direction, a constant speed, no reaction to scrolling,
 * and crisp text. A plain CSS animation over two identical halves does it without any per-frame JavaScript; the track
 * moves exactly one half, so the loop has no jump. The ticker stays left-to-right in the Persian interface too.
 */
export function Marquee({ items }: { items: string[] }) {
  if (!items.length) return null;
  // Each half is long enough to cover very wide screens even with a short list.
  const half = Array.from(
    { length: Math.max(2, Math.ceil(20 / items.length)) },
    () => items,
  ).flat();
  return (
    <div
      dir="ltr"
      className="ea-marquee relative overflow-hidden border-y border-fg/10 bg-bg-2 py-5"
      aria-label={t('landing.subjects')}
      data-testid="marquee"
    >
      <div
        className="ea-marquee-track flex w-max whitespace-nowrap"
        style={{ animationDuration: `${half.length * 4}s` }}
      >
        {[0, 1].map((k) => (
          <div key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
            {half.map((word, i) => (
              <span
                key={`${k}-${i}`}
                className="flex items-center text-2xl font-medium tracking-[-0.03em] text-fg/85 md:text-4xl"
              >
                <span className="px-6 md:px-10">{word}</span>
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden className="shrink-0">
                  <circle
                    cx="11"
                    cy="11"
                    r="9"
                    fill="none"
                    stroke="currentColor"
                    className="text-accent"
                    strokeWidth="2"
                  />
                  <circle
                    cx="11"
                    cy="11"
                    r="4.5"
                    fill={i % 3 === 0 ? 'currentColor' : 'none'}
                    className="text-accent"
                  />
                </svg>
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-bg-2 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-bg-2 to-transparent" />
    </div>
  );
}
