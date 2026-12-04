import { motion } from 'framer-motion';
import { useRef } from 'react';
import { Eye, MessageCircle, Timer, BarChart3 } from 'lucide-react';
import type { SiteContent } from '@imat/shared';
import { t } from '@imat/ui';
import { Eyebrow, Reveal, SplitHeading } from './motion-kit';
import { useSectionProgress, useSmoothScroll } from '../ui/lite';

const ICONS = [Eye, MessageCircle, Timer, BarChart3];

export function HowItWorks({ content }: { content: SiteContent['howItWorks'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollYProgress = useSectionProgress(ref, 0.75, 0.55);
  const progress = useSmoothScroll(scrollYProgress, { stiffness: 120, damping: 24 });

  return (
    <section
      id="how"
      className="relative mx-auto max-w-6xl scroll-mt-24 px-5 py-28 md:px-10 md:py-36"
    >
      <Reveal>
        <Eyebrow>{content.eyebrow}</Eyebrow>
      </Reveal>
      <SplitHeading
        text={content.title}
        accent={content.accent ? content.accent.split(' ') : []}
        className="max-w-3xl text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
      />

      <div ref={ref} className="relative mt-16 md:mt-20">
        {/* the line that draws itself as you scroll */}
        <svg
          className="absolute top-0 h-full w-[2px] ltr:left-[27px] rtl:right-[27px] md:ltr:left-1/2 md:rtl:left-1/2 md:rtl:right-auto md:-translate-x-1/2"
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

        <ol className="m-0 flex list-none flex-col gap-14 overflow-x-clip p-0 md:gap-20">
          {content.steps.map((s, i) => {
            const Icon = ICONS[i % ICONS.length]!;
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
                  <Icon className="h-6 w-6 text-accent-strong" aria-hidden />
                </motion.div>
                <Reveal
                  className={`md:pt-1 ${right ? 'md:col-start-2 md:ps-14' : 'md:col-start-1 md:pe-14 md:text-end'}`}
                  x={right ? 40 : -40}
                  y={0}
                >
                  <div className="mb-2 text-sm font-semibold text-accent-strong">
                    {t('landing.step', { n: i + 1 })}
                  </div>
                  <h3 className="m-0 text-2xl font-medium tracking-[-0.03em] text-fg md:text-3xl">
                    {s.title}
                  </h3>
                  <p
                    className={`mb-0 mt-3 max-w-md text-base leading-relaxed text-fg/65 ${right ? '' : 'md:ms-auto'}`}
                  >
                    {s.text}
                  </p>
                </Reveal>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
