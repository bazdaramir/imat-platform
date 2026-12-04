import { motion } from 'framer-motion';
import { Trophy, TrendingUp } from 'lucide-react';
import { CountUp, Eyebrow, Reveal, SplitHeading } from './motion-kit';
import type { SiteContent } from '@imat/shared';
import { t } from '@imat/ui';

/* Sample data (clearly labelled as a sample in the UI). Totals are consistent: 45 correct, 9 wrong, 6 blank → 63.9 / 90. */
const SECTIONS = [
  { name: 'landing.subject.reading', c: 3, w: 0, total: 4 },
  { name: 'landing.subject.logic', c: 4, w: 1, total: 5 },
  { name: 'landing.subject.biology', c: 19, w: 2, total: 23 },
  { name: 'landing.subject.chemistry', c: 11, w: 3, total: 15 },
  { name: 'landing.subject.math', c: 8, w: 3, total: 13 },
] as const;
const TREND = [41.2, 48.6, 52.0, 57.4, 61.1, 63.9];
const SCORE = 63.9;

function Gauge() {
  const r = 70,
    C = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto h-[180px] w-[180px]">
      <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" aria-hidden>
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="currentColor"
          className="text-fg/10"
          strokeWidth="14"
        />
        <motion.circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="url(#ea-gauge)"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          whileInView={{ strokeDashoffset: C * (1 - SCORE / 90) }}
          viewport={{ once: true }}
          transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
        />
        <defs>
          <linearGradient id="ea-gauge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--ea-ok)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ea-accent)' }} />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <CountUp
          to={SCORE}
          decimals={1}
          className="text-5xl font-medium tracking-[-0.05em] text-fg"
        />
        <span className="text-sm text-fg/65">{t('landing.report.outOf')}</span>
      </div>
    </div>
  );
}

function Trend() {
  const W = 300,
    H = 110,
    pad = 10;
  const min = 35,
    max = 70;
  const pts = TREND.map(
    (v, i) =>
      [
        pad + (i * (W - 2 * pad)) / (TREND.length - 1),
        H - pad - ((v - min) / (max - min)) * (H - 2 * pad),
      ] as const,
  );
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${d} L${pts[pts.length - 1]![0]},${H} L${pts[0]![0]},${H} Z`;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label={t('landing.report.trendAlt', { values: TREND.join(', ') })}
    >
      <defs>
        <linearGradient id="ea-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--ea-ok)' }} stopOpacity="0.3" />
          <stop offset="1" style={{ stopColor: 'var(--ea-ok)' }} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path
        d={area}
        fill="url(#ea-area)"
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        transition={{ delay: 1, duration: 0.8 }}
      />
      <motion.path
        d={d}
        fill="none"
        stroke="currentColor"
        className="text-ok"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.6, ease: 'easeInOut' }}
      />
      {pts.map(([x, y], i) => (
        <motion.circle
          key={i}
          cx={x}
          cy={y}
          r={i === pts.length - 1 ? 5 : 3}
          fill="currentColor"
          className={i === pts.length - 1 ? 'text-accent' : 'text-ok'}
          initial={{ scale: 0 }}
          whileInView={{ scale: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.25 + i * 0.25, type: 'spring', stiffness: 300 }}
        />
      ))}
    </svg>
  );
}

export function ReportCardDemo({ content }: { content: SiteContent['results'] }) {
  return (
    <section id="results" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <Eyebrow>{content.eyebrow}</Eyebrow>
        </Reveal>
        <SplitHeading
          text={content.title}
          accent={content.accent ? content.accent.split(' ') : []}
          className="max-w-3xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
        />
        <Reveal delay={0.1}>
          <p className="mb-0 mt-5 max-w-xl text-fg/65">{content.body}</p>
        </Reveal>

        <div className="mt-14 grid gap-5 lg:grid-cols-[320px_1fr]">
          <Reveal className="flex flex-col gap-5">
            <div className="rounded-3xl border border-fg/10 bg-surface p-6">
              <div className="mb-4 flex items-center justify-between text-xs uppercase tracking-[0.14em] text-fg/65">
                <span>{t('landing.report.total')}</span>
                <span className="rounded-full bg-fg/10 px-2 py-0.5 normal-case tracking-normal">
                  {t('landing.report.sample')}
                </span>
              </div>
              <Gauge />
              <div className="mt-5 grid grid-cols-3 gap-2 text-center text-sm">
                {[
                  [t('landing.report.correct'), 45, 'var(--ea-ok)'],
                  [t('landing.report.wrong'), 9, 'var(--ea-bad)'],
                  [t('landing.report.blank'), 6, 'var(--ea-fg)'],
                ].map(([l, v, c]) => (
                  <div key={l as string} className="rounded-2xl bg-fg/5 py-2">
                    <CountUp to={v as number} className="block text-xl font-semibold" />
                    <span className="text-xs" style={{ color: c as string }}>
                      {l}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <motion.div
              className="flex items-center gap-4 rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/20 to-transparent p-5"
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.6, type: 'spring', stiffness: 200, damping: 16 }}
            >
              <motion.div
                animate={{ rotate: [0, -10, 10, 0] }}
                transition={{ repeat: Infinity, repeatDelay: 2.5, duration: 0.7 }}
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-fg"
              >
                <Trophy className="h-6 w-6" aria-hidden />
              </motion.div>
              <div>
                <div className="text-2xl font-semibold text-fg">
                  #<CountUp to={14} />{' '}
                  <span className="text-base font-normal text-fg/65">{t('landing.report.of')}</span>
                </div>
                <div className="text-sm text-fg/55">{t('landing.report.rank')}</div>
              </div>
            </motion.div>
          </Reveal>

          <Reveal delay={0.1} className="rounded-3xl border border-fg/10 bg-surface p-6 md:p-8">
            <div className="mb-6 text-xs uppercase tracking-[0.14em] text-fg/65">
              {t('landing.report.bySubject')}
            </div>
            <div className="flex flex-col gap-5">
              {SECTIONS.map((s, i) => {
                const pct = (s.c / s.total) * 100;
                const wp = (s.w / s.total) * 100;
                return (
                  <div key={s.name}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span className="text-fg/85">{t(s.name)}</span>
                      <span className="text-fg/65" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {s.c}/{s.total} · {Math.round(pct)}%
                      </span>
                    </div>
                    <div className="flex h-3 overflow-hidden rounded-full bg-fg/8">
                      <motion.div
                        className="h-full bg-ok"
                        initial={{ width: 0 }}
                        whileInView={{ width: `${pct}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1.1, delay: 0.15 * i, ease: [0.16, 1, 0.3, 1] }}
                      />
                      <motion.div
                        className="h-full bg-bad"
                        initial={{ width: 0 }}
                        whileInView={{ width: `${wp}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, delay: 0.15 * i + 0.8 }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-8 border-t border-fg/10 pt-6">
              <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-fg/65">
                <TrendingUp className="h-4 w-4" />
                {t('landing.report.trend')}
              </div>
              <Trend />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
