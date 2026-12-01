import { motion } from 'framer-motion';
import type { SiteContent } from '@imat/shared';
import { Smartphone, ShieldCheck, Globe2, Clock, ListChecks } from 'lucide-react';
import { t } from '@imat/ui';
import { CountUp, Eyebrow, Reveal, SplitHeading, SpotlightCard, WhenVisible } from './motion-kit';

/* ---------------- The IMAT format, in numbers ---------------- */
const PARTS = [
  { name: 'landing.subject.readingShort', n: 4, c: 'var(--ea-fg)' },
  { name: 'landing.subject.logicShort', n: 5, c: 'var(--ea-chart-3)' },
  { name: 'landing.subject.biology', n: 23, c: 'var(--ea-ok)' },
  { name: 'landing.subject.chemistry', n: 15, c: 'var(--ea-accent)' },
  { name: 'landing.subject.mathShort', n: 13, c: 'var(--ea-bad)' },
] as const;

export function FormatStats() {
  const stats = [
    { v: 60, label: t('landing.format.questions') },
    { v: 100, label: t('landing.format.minutes') },
    { v: 1.5, d: 1, p: '+', label: t('landing.format.correct') },
    { v: -0.4, d: 1, label: t('landing.format.wrong') },
  ];
  return (
    <section className="relative px-5 py-24 md:px-10" aria-labelledby="format-h">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <Eyebrow>{t('landing.format.eyebrow')}</Eyebrow>
        </Reveal>
        <h2 id="format-h" className="sr-only">
          {t('landing.format.title')}
        </h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.08}>
              <div className="text-6xl font-medium tracking-[-0.06em] text-fg md:text-8xl">
                <CountUp to={s.v} decimals={s.d ?? 0} prefix={s.p ?? ''} />
              </div>
              <div className="mt-2 text-sm text-fg/55">{s.label}</div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.2} className="mt-14">
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-fg/5">
            {PARTS.map((p, i) => (
              <motion.div
                key={p.name}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ background: p.c }}
                initial={{ width: 0 }}
                whileInView={{ width: `${(p.n / 60) * 100}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.9, delay: 0.2 + i * 0.12, ease: [0.16, 1, 0.3, 1] }}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg/65">
            {PARTS.map((p) => (
              <span key={p.name} className="inline-flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: p.c }} />
                {t(p.name)} <b className="font-semibold text-fg">{p.n}</b>
              </span>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- Feature bento with tiny live illustrations ---------------- */
function SyncDots() {
  return (
    <div className="relative flex h-24 items-center justify-between rounded-2xl bg-fg/5 px-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-fg/20 text-xs text-fg/70">
        {t('landing.art.you')}
      </div>
      <div className="relative mx-3 h-px flex-1 bg-fg/15">
        {[0, 0.6, 1.2].map((d) => (
          <motion.span
            key={d}
            className="absolute -top-1 h-2 w-2 rounded-full bg-ok"
            animate={{ left: ['0%', '100%'], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, delay: d, ease: 'easeInOut' }}
          />
        ))}
      </div>
      <motion.div
        className="flex h-12 w-12 items-center justify-center rounded-xl bg-ok/15 text-xs text-ok"
        animate={{ scale: [1, 1.08, 1] }}
        transition={{ duration: 1.8, repeat: Infinity }}
      >
        {t('landing.art.server')}
      </motion.div>
    </div>
  );
}

function TwoServers() {
  return (
    <div className="relative flex h-24 items-center justify-around rounded-2xl bg-fg/5">
      {['IR', 'EU'].map((t, i) => (
        <div key={t} className="relative flex h-12 w-12 items-center justify-center">
          <motion.span
            className="absolute inset-0 rounded-full border border-accent"
            animate={{ scale: [1, 1.9], opacity: [0.7, 0] }}
            transition={{ duration: 2, repeat: Infinity, delay: i }}
          />
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-fg">
            {t}
          </span>
        </div>
      ))}
    </div>
  );
}

function ClockRing() {
  return (
    <div className="flex h-24 items-center justify-center rounded-2xl bg-fg/5">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke="currentColor"
          className="text-fg/15"
          strokeWidth="5"
        />
        <motion.circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke="currentColor"
          className="text-ok"
          strokeWidth="5"
          strokeLinecap="round"
          style={{ rotate: -90, transformOrigin: '32px 32px' }}
          animate={{ pathLength: [1, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        />
        <motion.line
          x1="32"
          y1="32"
          x2="32"
          y2="14"
          stroke="currentColor"
          className="text-fg"
          strokeWidth="3"
          strokeLinecap="round"
          style={{ transformOrigin: '32px 32px' }}
          animate={{ rotate: 360 }}
          transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        />
      </svg>
    </div>
  );
}

function ReviewList() {
  return (
    <div className="flex h-24 flex-col justify-center gap-1.5 rounded-2xl bg-fg/5 px-5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-2">
          <motion.span
            className="flex h-4 w-4 items-center justify-center rounded-full text-[9px] text-bg"
            style={{ background: i === 1 ? 'var(--ea-bad)' : 'var(--ea-ok)' }}
            animate={{ scale: [0, 1, 1, 0] }}
            transition={{
              duration: 3.6,
              times: [0, 0.15, 0.85, 1],
              repeat: Infinity,
              delay: i * 0.35,
            }}
          >
            {i === 1 ? '×' : '✓'}
          </motion.span>
          <motion.span
            className="h-2 rounded-full bg-fg/20"
            animate={{ width: ['0%', `${70 - i * 15}%`, `${70 - i * 15}%`, '0%'] }}
            transition={{
              duration: 3.6,
              times: [0, 0.2, 0.85, 1],
              repeat: Infinity,
              delay: i * 0.35,
            }}
          />
        </div>
      ))}
    </div>
  );
}

function PhoneBob() {
  return (
    <div className="flex h-24 items-center justify-center rounded-2xl bg-fg/5">
      <motion.div
        className="flex h-16 w-9 flex-col gap-1 rounded-lg border-2 border-fg/50 p-1"
        animate={{ y: [0, -5, 0], rotate: [-4, 4, -4] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="h-1 w-full rounded bg-ok/70" />
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-full rounded bg-fg/25" />
        ))}
      </motion.div>
    </div>
  );
}

const LOOKS = [
  {
    icon: ShieldCheck,
    art: SyncDots,
    span: 'md:col-span-2',
  },
  { icon: Globe2, art: TwoServers, span: '' },
  { icon: Clock, art: ClockRing, span: '' },
  { icon: ListChecks, art: ReviewList, span: 'md:col-span-2' },
  { icon: Smartphone, art: PhoneBob, span: 'md:col-span-2' },
];

export function Features({ content }: { content: SiteContent['features'] }) {
  if (!content.cards.length) return null;
  return (
    <section id="features" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <Eyebrow>{content.eyebrow}</Eyebrow>
        </Reveal>
        <SplitHeading
          text={content.title}
          accent={content.accent ? content.accent.split(' ') : []}
          className="max-w-4xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
        />
        <div className="mt-14 grid gap-4 md:grid-cols-4">
          {content.cards.map((card, i) => {
            // the drawings and the grid shape repeat in a fixed order; the words come from the admin panel
            const f = LOOKS[i % LOOKS.length]!;
            return (
              <Reveal key={card.title} delay={(i % 3) * 0.08} className={f.span}>
                <SpotlightCard className="h-full p-5">
                  <WhenVisible className="h-24">
                    <f.art />
                  </WhenVisible>
                  <div className="mt-5 flex items-center gap-2">
                    <f.icon className="h-4 w-4 text-accent-strong" aria-hidden />
                    <h3 className="m-0 text-lg font-medium tracking-[-0.02em] text-fg">
                      {card.title}
                    </h3>
                  </div>
                  <p className="mb-0 mt-2 text-sm leading-relaxed text-fg/70">{card.text}</p>
                </SpotlightCard>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
