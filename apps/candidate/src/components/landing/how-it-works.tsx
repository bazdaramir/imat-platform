import { motion, useScroll, useSpring } from 'framer-motion';
import { useRef } from 'react';
import { UserPlus, CreditCard, Timer, BarChart3 } from 'lucide-react';
import { Eyebrow, Reveal, SplitHeading } from './motion-kit';

const STEPS = [
  {
    icon: UserPlus,
    title: 'Create your account',
    text: 'Pick a username, choose your target university and a plan. Takes two minutes.',
  },
  {
    icon: CreditCard,
    title: 'Pay card-to-card',
    text: "We show the exact amount in Toman at today's EUR rate. Upload your receipt; we confirm it and your account opens.",
  },
  {
    icon: Timer,
    title: 'Sit a real-format mock',
    text: 'Same sections, timing and scoring as the official IMAT. Your answers save instantly — even if the internet drops.',
  },
  {
    icon: BarChart3,
    title: 'Get your report card',
    text: 'Score per subject, your rank among all candidates, and a full review with explanations.',
  },
];

export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 75%', 'end 55%'] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });

  return (
    <section
      id="how"
      className="relative mx-auto max-w-6xl scroll-mt-24 px-5 py-28 md:px-10 md:py-36"
    >
      <Reveal>
        <Eyebrow>How it works</Eyebrow>
      </Reveal>
      <SplitHeading
        text="From sign-up to your rank in four steps."
        accent={['rank']}
        className="max-w-3xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
      />

      <div ref={ref} className="relative mt-16 md:mt-20">
        {/* the line that draws itself as you scroll */}
        <svg
          className="absolute left-[27px] top-0 h-full w-[2px] md:left-1/2 md:-translate-x-1/2"
          preserveAspectRatio="none"
          viewBox="0 0 2 100"
          aria-hidden
        >
          <line
            x1="1"
            y1="0"
            x2="1"
            y2="100"
            stroke="currentColor"
            className="text-fg/15"
            strokeWidth="2"
          />
          <motion.line
            x1="1"
            y1="0"
            x2="1"
            y2="100"
            stroke="currentColor"
            className="text-accent"
            strokeWidth="2"
            style={{ pathLength: progress }}
          />
        </svg>

        <ol className="m-0 flex list-none flex-col gap-14 p-0 md:gap-20">
          {STEPS.map((s, i) => {
            const right = i % 2 === 1;
            return (
              <li
                key={s.title}
                className={`relative grid grid-cols-[56px_1fr] gap-5 md:grid-cols-2 md:gap-16`}
              >
                <motion.div
                  className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-accent/40 bg-surface md:absolute md:left-1/2 md:-translate-x-1/2"
                  initial={{ scale: 0.4, opacity: 0, rotate: -20 }}
                  whileInView={{ scale: 1, opacity: 1, rotate: 0 }}
                  viewport={{ once: true, margin: '-20% 0px' }}
                  transition={{ type: 'spring', stiffness: 220, damping: 16 }}
                >
                  <s.icon className="h-6 w-6 text-accent-strong" aria-hidden />
                </motion.div>
                <motion.div
                  className={`md:pt-1 ${right ? 'md:col-start-2 md:pl-14' : 'md:col-start-1 md:pr-14 md:text-right'}`}
                  initial={{ opacity: 0, x: right ? 40 : -40 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: '-15% 0px' }}
                  transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className="mb-2 text-sm font-semibold text-accent-strong">Step {i + 1}</div>
                  <h3 className="m-0 text-2xl font-medium tracking-[-0.03em] text-fg md:text-3xl">
                    {s.title}
                  </h3>
                  <p
                    className={`mb-0 mt-3 max-w-md text-base leading-relaxed text-fg/65 ${right ? '' : 'md:ml-auto'}`}
                  >
                    {s.text}
                  </p>
                </motion.div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
