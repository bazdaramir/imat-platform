import { AnimatePresence, motion, useMotionValueEvent } from 'framer-motion';
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ExamAbadLogo, LangSwitch, t, ThemeToggle } from '@imat/ui';
import { externalLink } from './links';
import { usePageProgress, useSmoothScroll, useWindowScrollY } from '../ui/lite';

export interface NavLink {
  label: string;
  href: string;
}

/** Thin progress bar at the very top of the page. */
export function ScrollProgress() {
  const scrollYProgress = usePageProgress();
  const scaleX = useSmoothScroll(scrollYProgress, { stiffness: 140, damping: 24, mass: 0.3 });
  return (
    <motion.div
      aria-hidden
      className="fixed left-0 right-0 top-0 z-[60] h-[3px] origin-left bg-gradient-to-r rtl:origin-right from-accent via-accent-strong to-accent"
      style={{ scaleX }}
    />
  );
}

/** Compact pill nav that drops in after the hero has scrolled away. */
export function StickyNav({
  links,
  ctaHref = '/register',
  loginHref = '/login',
  ctaLabel,
}: {
  links: NavLink[];
  ctaLabel: string;
  ctaHref?: string;
  loginHref?: string;
}) {
  const scrollY = useWindowScrollY();
  const [show, setShow] = useState(false);
  useMotionValueEvent(scrollY, 'change', (v) => setShow(v > window.innerHeight * 0.75));
  return (
    <AnimatePresence>
      {show && (
        <motion.nav
          aria-label={t('landing.nav.sticky')}
          // Centred with a full-width flex row, not translateX: framer-motion owns the transform (it animates y), so a
          // translateX class would be overwritten and the bar would sit half off the right edge, hiding Register.
          className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3"
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        >
          <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-fg/10 bg-bg/90 py-1.5 pe-1.5 ps-3 shadow-2xl sm:gap-3 sm:ps-4 md:bg-bg/75 md:backdrop-blur-xl xl:gap-6">
            <ExamAbadLogo className="max-[479px]:[&>span]:sr-only" />
            <ul className="m-0 hidden list-none gap-6 p-0 lg:flex">
              {links.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="whitespace-nowrap text-sm text-fg/70 no-underline transition-colors hover:text-fg"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
            <LangSwitch />
            <ThemeToggle className="max-[359px]:hidden" />
            <a
              href={loginHref}
              className="hidden whitespace-nowrap text-sm text-fg/80 no-underline hover:text-fg sm:inline"
            >
              {t('landing.nav.login')}
            </a>
            <a
              href={ctaHref}
              {...externalLink(ctaHref)}
              className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold sm:px-4 text-accent-fg no-underline"
              style={{ background: 'var(--ea-gold-grad)' }}
            >
              {ctaLabel}
              <ArrowRight className="hidden h-4 w-4 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 sm:block" />
            </a>
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
