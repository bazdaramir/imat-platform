import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import { useRef, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { Eyebrow, Magnetic, Reveal, SplitHeading } from './motion-kit';
import { formatToman } from '@imat/shared';
import { PotatoMascot } from '@imat/ui';
import { ExamAbadLogo } from '@imat/ui';

/* ---------------- Pricing ---------------- */
const INCLUDED = [
  'Every mock exam in your plan, in the official format',
  'Report card, rank and class average after each mock',
  'Question-by-question review with explanations',
  'Access from Iran without a VPN, and from abroad',
];

export interface PricingPlan {
  id: string;
  title: string;
  description?: string | null;
  priceEur: number;
  priceIrr?: number | null;
}

export function Pricing({
  ctaHref = '/register',
  open = true,
  plans,
  otherRegionUrl,
}: {
  ctaHref?: string;
  open?: boolean;
  plans?: PricingPlan[];
  otherRegionUrl?: string | null;
}) {
  return (
    <section id="pricing" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
        <div>
          <Reveal>
            <Eyebrow>Pricing</Eyebrow>
          </Reveal>
          <SplitHeading
            text="Priced in euros. Paid in Toman."
            accent={['Toman.']}
            className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
          />
          <Reveal delay={0.1}>
            <p className="mb-0 mt-5 max-w-md text-fg/65">
              When you register we convert the plan price at today's free-market EUR rate and show
              you the exact amount to transfer card-to-card. Candidates abroad get another payment
              option.
            </p>
          </Reveal>
          <div className="mt-8 flex flex-col gap-3">
            {[
              'Choose a plan',
              'Transfer the exact amount',
              'Upload the receipt — we activate your account',
            ].map((t, i) => (
              <Reveal key={t} delay={0.15 + i * 0.1}>
                <div className="flex items-center gap-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-fg/20 text-sm font-semibold text-fg">
                    {i + 1}
                  </span>
                  <span className="text-fg/80">{t}</span>
                </div>
              </Reveal>
            ))}
          </div>
        </div>

        <Reveal delay={0.1}>
          <div
            className="relative rounded-[2rem] p-[1px]"
            style={{
              background:
                'linear-gradient(140deg, var(--ea-accent), color-mix(in srgb, var(--ea-accent) 25%, transparent) 40%, color-mix(in srgb, var(--ea-fg) 8%, transparent))',
            }}
          >
            <div className="relative overflow-hidden rounded-[calc(2rem-1px)] bg-surface p-8 md:p-10">
              <motion.div
                aria-hidden
                className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-accent/25 blur-3xl"
                animate={{ scale: [1, 1.2, 1], opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 6, repeat: Infinity }}
              />
              <div className="relative">
                <div className="text-sm font-semibold text-accent-strong">
                  {plans && plans.length > 1 ? 'Plans' : 'Mock exam plan'}
                </div>
                {plans && plans.length ? (
                  <ul
                    data-testid="landing-plans"
                    className="mb-0 mt-3 flex list-none flex-col gap-3 p-0"
                  >
                    {plans.slice(0, 4).map((p) => (
                      <li
                        key={p.id}
                        className="flex items-end justify-between gap-4 border-b border-fg/10 pb-3 last:border-0"
                      >
                        <span className="text-lg font-medium text-fg">{p.title}</span>
                        <span className="text-right">
                          <span className="block tabular-nums text-3xl font-medium tracking-[-0.04em] text-fg">
                            € {p.priceEur}
                          </span>
                          {p.priceIrr ? (
                            <span
                              data-testid="plan-toman"
                              className="block tabular-nums text-sm text-fg/70"
                            >
                              ≈ {formatToman(p.priceIrr)}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-3 flex items-end gap-2">
                    <span className="text-6xl font-medium tracking-[-0.05em] text-fg">€ —</span>
                    <span className="pb-2 text-sm text-fg/65">price set by the team</span>
                  </div>
                )}
                {!open && otherRegionUrl ? (
                  <p data-testid="landing-plans-note" className="mb-0 mt-4 text-sm text-fg/70">
                    Registration for your region is on{' '}
                    <a className="text-accent-strong" href={otherRegionUrl}>
                      {otherRegionUrl.replace('https://', '')}
                    </a>
                    .
                  </p>
                ) : null}
                <ul className="mb-0 mt-8 flex list-none flex-col gap-3 p-0">
                  {INCLUDED.map((t, i) => (
                    <motion.li
                      key={t}
                      className="flex gap-3 text-fg/80"
                      initial={{ opacity: 0, x: 16 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.3 + i * 0.1 }}
                    >
                      <Check className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden />
                      {t}
                    </motion.li>
                  ))}
                </ul>
                <Magnetic className="mt-10">
                  <a
                    href={ctaHref}
                    className="group inline-flex items-center gap-2 rounded-full py-1.5 pl-6 pr-1.5 font-semibold text-accent-fg no-underline"
                    style={{ background: 'var(--ea-gold-grad)' }}
                  >
                    Register now
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:rotate-[-45deg]">
                      <ArrowRight className="h-4 w-4 text-[#FFE066]" />
                    </span>
                  </a>
                </Magnetic>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */
const FAQ = [
  [
    'Is it really the IMAT format?',
    'Yes: 60 five-option questions in 100 minutes, +1.5 for a correct answer, −0.4 for a wrong one and 0 for a blank — with the official sections. Some exams may use other modes; each exam page tells you its rules.',
  ],
  [
    'Do I need a VPN in Iran?',
    'No. The main server is hosted in Iran on a .ir address, so it keeps working even during national-internet periods.',
  ],
  [
    'I live in Italy or Turkey. Can I take the mocks?',
    'Yes. Use the international address. Your account is set to the right server so your exams run there.',
  ],
  [
    'What happens if my internet drops mid-exam?',
    "Every answer is saved on the server as you click. If you lose connection, keep answering — changes sync when you're back. You can even close the browser and resume within your remaining time.",
  ],
  [
    'When do I see my results?',
    'For main exams, report cards and ranks are published for everyone at a set time after the exam window closes. Instant exams and make-up exams show your report card right after you submit.',
  ],
  [
    'How do I pay?',
    "Card-to-card in Toman at the day's EUR rate, shown to you before you pay. Upload the receipt and we activate your account. Candidates abroad get separate instructions.",
  ],
  [
    'I forgot my password.',
    'Ask the exam team: they can issue a temporary password, and you will be asked to choose your own the first time you sign in.',
  ],
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-4xl">
        <Reveal>
          <Eyebrow>FAQ</Eyebrow>
        </Reveal>
        <SplitHeading
          text="Questions, answered."
          className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
        />
        <div className="mt-12 divide-y divide-fg/10 border-y border-fg/10">
          {FAQ.map(([q, a], i) => {
            const isOpen = open === i;
            return (
              <Reveal key={q} delay={i * 0.05}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full cursor-pointer items-center justify-between gap-6 border-0 bg-transparent py-6 text-left text-lg font-medium text-fg md:text-xl"
                >
                  {q}
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0 }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-fg/20"
                  >
                    <Plus className="h-4 w-4" />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={`faq-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="m-0 max-w-2xl pb-6 leading-relaxed text-fg/65">{a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Final CTA + footer ---------------- */
export function FinalCta({ ctaHref = '/register' }: { ctaHref?: string }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });
  const potatoY = useTransform(scrollYProgress, [0.2, 0.9], ['100%', '8%']);
  const potatoRot = useTransform(scrollYProgress, [0.2, 0.9], [-18, 0]);
  const bigX = useTransform(scrollYProgress, [0, 1], ['8%', '-18%']);
  return (
    <section ref={ref} className="relative overflow-hidden px-5 pb-0 pt-28 md:px-10 md:pt-36">
      <motion.div
        aria-hidden
        className="pointer-events-none whitespace-nowrap text-[18vw] font-medium leading-none tracking-[-0.07em] text-fg/[0.05]"
        style={{ x: bigX }}
      >
        see you in Italy · see you in Italy
      </motion.div>
      <div className="relative mx-auto -mt-[8vw] max-w-6xl text-center">
        <SplitHeading
          text="Your next mock starts here."
          accent={['mock']}
          className="text-5xl font-medium leading-[1] tracking-[-0.05em] text-fg md:text-7xl"
        />
        <Reveal delay={0.2}>
          <p className="mx-auto mb-0 mt-5 max-w-lg text-fg/65">
            Practise under real conditions, see exactly where you lose points, and walk into the
            IMAT knowing the drill.
          </p>
        </Reveal>
        <Reveal delay={0.3}>
          <Magnetic className="mt-10">
            <a
              href={ctaHref}
              className="group inline-flex items-center gap-2 rounded-full py-2 pl-7 pr-2 text-lg font-medium text-accent-fg no-underline shadow-[0_20px_60px_-20px_rgba(217,146,26,0.7)]"
              style={{ background: 'var(--ea-gold-grad)' }}
            >
              Create my account
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:rotate-[-45deg]">
                <ArrowRight className="h-5 w-5 text-[#FFE066]" />
              </span>
            </a>
          </Magnetic>
        </Reveal>
        <div className="relative mx-auto mt-10 h-[180px] w-[220px] overflow-hidden md:h-[220px] md:w-[270px]">
          <motion.div
            className="absolute inset-x-0 bottom-0"
            style={{ y: potatoY, rotate: potatoRot }}
          >
            <PotatoMascot style={{ width: '100%', height: 'auto', display: 'block' }} />
          </motion.div>
        </div>
      </div>
    </section>
  );
}

export function Footer({ links }: { links: { label: string; href: string }[] }) {
  return (
    <footer className="border-t border-fg/10 px-5 py-10 md:px-10">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <ExamAbadLogo />
        <nav aria-label="Footer">
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
            {links.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="text-sm text-fg/70 no-underline hover:text-fg">
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <a href="/terms" className="text-sm text-fg/70 no-underline hover:text-fg">
                Terms
              </a>
            </li>
            <li>
              <a href="/privacy" className="text-sm text-fg/70 no-underline hover:text-fg">
                Privacy
              </a>
            </li>
          </ul>
        </nav>
        <div className="text-sm text-fg/65">© {new Date().getFullYear()} Exam Abad</div>
      </div>
    </footer>
  );
}
