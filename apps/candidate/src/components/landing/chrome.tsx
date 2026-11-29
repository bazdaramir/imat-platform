import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from 'framer-motion';
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ExamAbadLogo } from '@imat/ui';
import { ThemeToggle } from '@imat/ui';
import { externalLink } from './links';

export interface NavLink {
  label: string;
  href: string;
}

/** Thin progress bar at the very top of the page. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 24, mass: 0.3 });
  return (
    <motion.div
      aria-hidden
      className="fixed left-0 right-0 top-0 z-[60] h-[3px] origin-left bg-gradient-to-r from-accent via-accent-strong to-accent"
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
  const { scrollY } = useScroll();
  const [show, setShow] = useState(false);
  useMotionValueEvent(scrollY, 'change', (v) => setShow(v > window.innerHeight * 0.75));
  return (
    <AnimatePresence>
      {show && (
        <motion.nav
          aria-label="Sticky"
          // Centred with a full-width flex row, not translateX: framer-motion owns the transform (it animates y), so a
          // translateX class would be overwritten and the bar would sit half off the right edge, hiding Register.
          className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3"
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        >
          <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full border border-fg/10 bg-bg/75 py-1.5 pl-4 pr-1.5 shadow-2xl backdrop-blur-xl md:gap-7">
            <ExamAbadLogo />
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
            <ThemeToggle />
            <a
              href={loginHref}
              className="hidden whitespace-nowrap text-sm text-fg/80 no-underline hover:text-fg sm:inline"
            >
              Log in
            </a>
            <a
              href={ctaHref}
              {...externalLink(ctaHref)}
              className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold text-accent-fg no-underline"
              style={{ background: 'var(--ea-gold-grad)' }}
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </a>
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
