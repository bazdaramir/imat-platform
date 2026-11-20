import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Smartphone, ShieldCheck, Globe2, Clock, ListChecks, Sigma } from 'lucide-react';
import { CountUp, Eyebrow, Reveal, SplitHeading, SpotlightCard } from './motion-kit';

/* ---------------- The IMAT format, in numbers ---------------- */
const PARTS = [
  { name: 'Reading & GK', n: 4, c: 'var(--ea-fg)' },
  { name: 'Logic', n: 5, c: 'var(--ea-chart-3)' },
  { name: 'Biology', n: 23, c: 'var(--ea-ok)' },
  { name: 'Chemistry', n: 15, c: 'var(--ea-accent)' },
  { name: 'Math & Physics', n: 13, c: 'var(--ea-bad)' },
];

export function FormatStats() {
  const stats = [
    { v: 60, label: 'questions' },
    { v: 100, label: 'minutes' },
    { v: 1.5, d: 1, p: '+', label: 'per correct answer' },
    { v: -0.4, d: 1, label: 'per wrong answer' },
  ];
  return (
    <section className="relative px-5 py-24 md:px-10" aria-labelledby="format-h">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <Eyebrow>The official format</Eyebrow>
        </Reveal>
        <h2 id="format-h" className="sr-only">
          The IMAT format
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
                {p.name} <b className="font-semibold text-fg">{p.n}</b>
              </span>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- Feature bento with tiny live illustrations ---------------- */
function FormulaCycler() {
  const F = [
    <span key="a">
      <i>f</i>(<i>x</i>) = <i>x</i>
      <sup>2</sup> + 5<i>x</i>
    </span>,
    <span key="b">
      2H<sub>2</sub> + O<sub>2</sub> → 2H<sub>2</sub>O
    </span>,
    <span key="c">
      Δ<i>G</i> = Δ<i>H</i> − <i>T</i>Δ<i>S</i>
    </span>,
    <span key="d">
      <i>v</i> = <i>λ</i>
      <i>f</i>
    </span>,
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % F.length), 2200);
    return () => clearInterval(t);
  }, [F.length]);
  return (
    <div
      className="flex h-24 items-center justify-center rounded-2xl bg-fg/5 font-serif text-2xl text-fg"
      dir="ltr"
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -14, filter: 'blur(6px)' }}
          transition={{ duration: 0.5 }}
        >
          {F[i]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function SyncDots() {
  return (
    <div className="relative flex h-24 items-center justify-between rounded-2xl bg-fg/5 px-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-fg/20 text-xs text-fg/70">
        You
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
        Server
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

const FEATURES = [
  {
    icon: Sigma,
    title: 'Formulas that look right',
    text: 'Math, physics and chemistry render crisp and left-to-right — no broken punctuation, no Persian digits.',
    art: FormulaCycler,
    span: 'md:col-span-2',
  },
  {
    icon: ShieldCheck,
    title: 'Never lose an answer',
    text: 'Instant server saves with an offline queue. Close the tab, come back, continue.',
    art: SyncDots,
    span: '',
  },
  {
    icon: Globe2,
    title: 'No VPN needed',
    text: 'Main server in Iran on a .ir address, plus an international address for candidates abroad.',
    art: TwoServers,
    span: '',
  },
  {
    icon: Clock,
    title: 'Fair, synced timing',
    text: 'The server is the clock. Everyone gets the same window and the same minutes.',
    art: ClockRing,
    span: '',
  },
  {
    icon: ListChecks,
    title: 'Review every question',
    text: 'Your answer, the correct one and the explanation — once results are out.',
    art: ReviewList,
    span: '',
  },
  {
    icon: Smartphone,
    title: 'Phone, tablet, laptop',
    text: 'Responsive from 375 px up, so you can check results anywhere.',
    art: PhoneBob,
    span: 'md:col-span-2',
  },
];

export function Features() {
  return (
    <section id="features" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <Eyebrow>Why Exam Abad</Eyebrow>
        </Reveal>
        <SplitHeading
          text="Built for IMAT candidates. Not a generic quiz site."
          accent={['IMAT']}
          className="max-w-4xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
        />
        <div className="mt-14 grid gap-4 md:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.08} className={f.span}>
              <SpotlightCard className="h-full p-5">
                <f.art />
                <div className="mt-5 flex items-center gap-2">
                  <f.icon className="h-4 w-4 text-accent-strong" aria-hidden />
                  <h3 className="m-0 text-lg font-medium tracking-[-0.02em] text-fg">{f.title}</h3>
                </div>
                <p className="mb-0 mt-2 text-sm leading-relaxed text-fg/60">{f.text}</p>
              </SpotlightCard>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
