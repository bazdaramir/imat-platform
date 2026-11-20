import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Timer } from 'lucide-react';
import { Button, Reveal, t } from '@imat/ui';

const pad = (n: number) => String(n).padStart(2, '0');

/** Little live clock in the mock exam room: it really counts down. */
function useCountdown(startSeconds: number) {
  const [s, setS] = useState(startSeconds);
  useEffect(() => {
    const id = setInterval(() => setS((v) => (v > 0 ? v - 1 : startSeconds)), 1000);
    return () => clearInterval(id);
  }, [startSeconds]);
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

const OPTIONS = [
  'landing.preview.o1',
  'landing.preview.o2',
  'landing.preview.o3',
  'landing.preview.o4',
] as const;
const BARS = [
  { key: 'landing.preview.bio', value: 82, avg: 64, color: 'bg-success' },
  { key: 'landing.preview.chem', value: 71, avg: 58, color: 'bg-brand-600' },
  { key: 'landing.preview.logic', value: 64, avg: 61, color: 'bg-accent-500' },
  { key: 'landing.preview.math', value: 55, avg: 52, color: 'bg-brand-500' },
] as const;

/** A picture of the product, drawn with the same components: the exam room next to the report card. */
export function LandingPreview() {
  const left = useCountdown(38 * 60 + 12);
  return (
    <section id="preview" className="scroll-mt-20 py-14">
      <div className="mx-auto max-w-6xl px-4">
        <Reveal as="h2" className="text-2xl font-bold tracking-tight">
          {t('landing.preview.title')}
        </Reveal>
        <Reveal as="p" delay={80} className="mt-1 text-ink-muted">
          {t('landing.preview.lead')}
        </Reveal>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.25fr_1fr]" aria-hidden>
          {/* exam room */}
          <Reveal variant="left" className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-surface-muted px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-danger/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
              </div>
              <span className="tabular flex items-center gap-1.5 rounded-full bg-brand-600/10 px-3 py-1 text-sm font-semibold text-brand-ink">
                <Timer className="h-4 w-4" /> {t('landing.preview.timeLeft')} {left}
              </span>
            </div>
            <div className="p-5">
              <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                <div
                  className="bar-grow h-full rounded-full bg-brand-600"
                  style={{ ['--w' as string]: '52%' }}
                />
              </div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-faint">
                {t('landing.preview.progress')}
              </p>
              <p className="mb-4 text-lg font-semibold text-ink">{t('landing.preview.q')}</p>
              <ul className="space-y-2">
                {OPTIONS.map((k, i) => (
                  <li
                    key={k}
                    className={
                      i === 1
                        ? 'flex items-center gap-3 rounded-xl border-2 border-brand-600 bg-brand-50 px-4 py-3 text-sm font-medium text-ink'
                        : 'flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm text-ink-muted'
                    }
                  >
                    <span
                      className={
                        i === 1
                          ? 'flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-on-brand'
                          : 'flex h-7 w-7 items-center justify-center rounded-full border border-line text-xs font-semibold'
                      }
                    >
                      {i === 1 ? <Check className="h-4 w-4" /> : 'ABCD'[i]}
                    </span>
                    {t(k)}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          {/* report card */}
          <Reveal variant="right" delay={120} className="card p-5">
            <div className="flex items-center gap-5">
              <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  strokeWidth="9"
                  className="stroke-surface-sunken"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  strokeWidth="9"
                  strokeLinecap="round"
                  className="ring stroke-brand-600"
                  strokeDasharray="264"
                  style={{ ['--off' as string]: '66' }}
                />
              </svg>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">
                  {t('landing.preview.score')}
                </p>
                <p className="tabular text-3xl font-bold text-ink">
                  58.5 <span className="text-base font-medium text-ink-faint">/ 90</span>
                </p>
                <p className="mt-1 inline-flex items-center rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">
                  {t('landing.preview.rank')}
                </p>
              </div>
            </div>
            <ul className="mt-6 space-y-3">
              {BARS.map((b, i) => (
                <li key={b.key}>
                  <div className="mb-1 flex justify-between text-xs text-ink-muted">
                    <span>{t(b.key)}</span>
                    <span className="tabular">{b.value}%</span>
                  </div>
                  <div className="relative h-2.5 overflow-hidden rounded-full bg-surface-sunken">
                    <div
                      className={`bar-grow h-full rounded-full ${b.color}`}
                      style={{
                        ['--w' as string]: `${b.value}%`,
                        transitionDelay: `${300 + i * 120}ms`,
                      }}
                    />
                    <span
                      className="absolute top-0 h-full w-0.5 bg-accent-500"
                      style={{ left: `${b.avg}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** Closing call to action before the footer. */
export function LandingCta({ open }: { open: boolean }) {
  return (
    <section className="px-4 pb-16">
      <Reveal
        variant="scale"
        className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-hero-from to-hero-to px-8 py-12 text-center text-white shadow-pop"
      >
        <div
          aria-hidden
          className="blob-a pointer-events-none absolute -left-10 -top-10 h-48 w-48 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden
          className="blob-b pointer-events-none absolute -bottom-12 right-0 h-56 w-56 rounded-full bg-accent-500/30 blur-3xl"
        />
        <h2 className="relative text-2xl font-bold sm:text-3xl">{t('landing.cta.title')}</h2>
        <p className="relative mx-auto mt-3 max-w-xl text-white/80">{t('landing.cta.lead')}</p>
        <div className="relative mt-7 flex flex-wrap justify-center gap-3">
          {open ? (
            <Link to="/register" data-testid="landing-cta-register">
              <Button
                size="lg"
                className="!bg-white !text-brand-deep hover:!bg-brand-50"
                icon={<ArrowRight className="h-4 w-4" />}
              >
                {t('landing.cta.register')}
              </Button>
            </Link>
          ) : null}
          <Link to="/login">
            <Button size="lg" variant="ghost" className="!text-white hover:!bg-white/10">
              {t('auth.signIn')}
            </Button>
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
