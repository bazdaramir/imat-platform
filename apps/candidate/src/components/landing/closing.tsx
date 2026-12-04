import { AnimatePresence, motion, useTransform } from 'framer-motion';
import { useRef, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { Eyebrow, Magnetic, Reveal, SplitHeading, WhenVisible } from './motion-kit';
import { externalLink } from './links';
import { useSectionProgress } from '../ui/lite';
import { formatToman, type SiteContact, type SiteContent } from '@imat/shared';
import { ExamAbadLogo, PotatoMascot, t } from '@imat/ui';

/* ---------------- Pricing ---------------- */
export interface PricingPlan {
  id: string;
  title: string;
  description?: string | null;
  priceEur: number;
  priceIrr?: number | null;
}

export function Pricing({
  content,
  contactUrl,
  showPrices,
  plans,
}: {
  content: SiteContent['pricing'];
  /** Telegram (or e-mail) link to the admin; null until the team sets one. */
  contactUrl: string | null;
  showPrices: boolean;
  plans?: PricingPlan[];
}) {
  const priced = showPrices && plans && plans.length > 0;
  return (
    <section id="pricing" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
        <div>
          <Reveal>
            <Eyebrow>{content.eyebrow}</Eyebrow>
          </Reveal>
          <SplitHeading
            text={content.title}
            accent={content.accent ? content.accent.split(' ') : []}
            className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
          />
          <Reveal delay={0.1}>
            <p className="mb-0 mt-5 max-w-md text-fg/70">{content.body}</p>
          </Reveal>
          <Reveal delay={0.15}>
            {content.payNote ? (
              <p className="mb-0 mt-5 max-w-md font-medium text-fg" data-testid="pay-note">
                {content.payNote}
              </p>
            ) : null}
          </Reveal>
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
              <div
                aria-hidden
                className="absolute -right-24 -top-24 h-64 w-64 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, color-mix(in srgb, var(--ea-accent) 28%, transparent), transparent 68%)',
                }}
              />
              <div className="relative">
                <div className="text-sm font-semibold text-accent-strong">{content.planName}</div>
                {priced ? (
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
                        <span className="text-end" dir="ltr">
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
                  <div
                    className="mt-3 text-4xl font-medium tracking-[-0.045em] text-fg md:text-5xl"
                    data-testid="price-varies"
                  >
                    {content.headline}
                  </div>
                )}
                <ul className="mb-0 mt-8 flex list-none flex-col gap-3 p-0">
                  {content.includes.map((item, i) => (
                    <motion.li
                      key={item}
                      className="flex gap-3 text-fg/80"
                      initial={{ opacity: 0, x: 16 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.3 + i * 0.1 }}
                    >
                      <Check className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden />
                      {item}
                    </motion.li>
                  ))}
                </ul>
                <p className="mb-0 mt-8 text-sm text-fg/70">{content.contactText}</p>
                {contactUrl ? (
                  <Magnetic className="mt-4">
                    <a
                      href={contactUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="pricing-contact"
                      className="group inline-flex items-center gap-2 rounded-full py-1.5 pe-1.5 ps-6 font-semibold text-accent-fg no-underline"
                      style={{ background: 'var(--ea-gold-grad)' }}
                    >
                      {content.contactCta}
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:rotate-[-45deg]">
                        <ArrowRight className="h-4 w-4 text-[#FFE066] rtl:rotate-180" />
                      </span>
                    </a>
                  </Magnetic>
                ) : null}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */
export function Faq({ content }: { content: SiteContent['faq'] }) {
  const { items } = content;
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="relative scroll-mt-24 px-5 py-28 md:px-10 md:py-36">
      <div className="mx-auto max-w-4xl">
        <Reveal>
          <Eyebrow>{content.eyebrow}</Eyebrow>
        </Reveal>
        <SplitHeading
          text={content.title}
          className="text-4xl font-medium leading-[1.02] tracking-[-0.045em] text-fg md:text-6xl"
        />
        <div className="mt-12 divide-y divide-fg/10 border-y border-fg/10">
          {items.map(({ q, a }, i) => {
            const isOpen = open === i;
            return (
              <Reveal key={q} delay={i * 0.05}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex w-full cursor-pointer items-center justify-between gap-6 border-0 bg-transparent py-6 text-start text-lg font-medium text-fg md:text-xl"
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
export function FinalCta({
  content,
  ctaHref,
}: {
  content: SiteContent['finalCta'];
  ctaHref: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const scrollYProgress = useSectionProgress(ref, 1, 1);
  const potatoY = useTransform(scrollYProgress, [0.2, 0.85], ['100%', '0%']);
  const potatoRot = useTransform(scrollYProgress, [0.2, 0.9], [-18, 0]);
  const bigX = useTransform(scrollYProgress, [0, 1], ['8%', '-18%']);
  return (
    <section ref={ref} className="relative overflow-hidden px-5 pb-0 pt-28 md:px-10 md:pt-36">
      <motion.div
        aria-hidden
        dir="ltr"
        className="pointer-events-none whitespace-nowrap text-[18vw] font-medium leading-none tracking-[-0.07em] text-fg/[0.05]"
        style={{ x: bigX }}
      >
        {content.bigText}
      </motion.div>
      <div className="relative mx-auto -mt-[8vw] max-w-6xl text-center">
        <SplitHeading
          text={content.title}
          accent={content.accent ? content.accent.split(' ') : []}
          className="text-5xl font-medium leading-[1] tracking-[-0.05em] text-fg md:text-7xl"
        />
        <Reveal delay={0.2}>
          <p className="mx-auto mb-0 mt-5 max-w-lg text-fg/65">{content.body}</p>
        </Reveal>
        <Reveal delay={0.3}>
          <Magnetic className="mt-10">
            <a
              href={ctaHref}
              {...externalLink(ctaHref)}
              data-testid="final-cta"
              className="group inline-flex items-center gap-2 rounded-full py-2 pe-2 ps-7 text-lg font-medium text-accent-fg no-underline shadow-[0_20px_60px_-20px_rgba(217,146,26,0.7)]"
              style={{ background: 'var(--ea-gold-grad)' }}
            >
              {content.button}
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:rotate-[-45deg]">
                <ArrowRight className="h-5 w-5 text-[#FFE066] rtl:rotate-180" />
              </span>
            </a>
          </Magnetic>
        </Reveal>
        {/* the box takes the potato's own height (plus room for the tilt), so nothing is cut at the line below */}
        <div className="mx-auto mt-10 w-[220px] overflow-hidden pb-4 pt-2 md:w-[270px]">
          <motion.div style={{ y: potatoY, rotate: potatoRot }}>
            {/* the mascot photo (about 40 KB) is fetched only when the visitor gets near the end of the page */}
            <WhenVisible className="aspect-square" ahead={500} once>
              <PotatoMascot style={{ width: '100%', height: 'auto', display: 'block' }} />
            </WhenVisible>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

export function Footer({
  links,
  note,
  contact,
}: {
  links: { label: string; href: string }[];
  note: string;
  contact: SiteContact;
}) {
  const social = [
    { label: t('landing.footer.telegram'), href: contact.telegramUrl },
    { label: t('landing.footer.channel'), href: contact.telegramChannelUrl },
    { label: t('landing.footer.instagram'), href: contact.instagramUrl },
    { label: t('landing.footer.email'), href: contact.email ? `mailto:${contact.email}` : '' },
  ].filter((x) => x.href);
  return (
    <footer className="border-t border-fg/10 px-5 py-10 md:px-10">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
        <div>
          <ExamAbadLogo />
          {note ? <p className="mb-0 mt-2 text-sm text-fg/65">{note}</p> : null}
          {social.length ? (
            <ul
              className="m-0 mt-2 flex list-none flex-wrap gap-4 p-0"
              data-testid="footer-contact"
            >
              {social.map((x) => (
                <li key={x.label}>
                  <a
                    href={x.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-accent-strong"
                  >
                    {x.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <nav aria-label={t('landing.footer.label')}>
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
                {t('landing.footer.terms')}
              </a>
            </li>
            <li>
              <a href="/privacy" className="text-sm text-fg/70 no-underline hover:text-fg">
                {t('landing.footer.privacy')}
              </a>
            </li>
          </ul>
        </nav>
        <div className="text-sm text-fg/65" dir="ltr">
          © {new Date().getFullYear()} Exam Abad
        </div>
      </div>
    </footer>
  );
}
