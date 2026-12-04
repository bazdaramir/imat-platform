import { externalLink } from '../landing/links';
import { AnimatePresence, motion, useInView, useScroll, useTransform } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { lazy, Suspense, useRef, type CSSProperties } from 'react';
import { HeroIsland, type IslandLayers } from './hero-island';
import { LITE, useWindowScrollY } from './lite';
import { ExamAbadLogo, LangSwitch, t, ThemeToggle, useTheme } from '@imat/ui';

/* Adapted from the "Prisma hero" (21st.dev, @rahil1202) for Exam Abad.
 * Changes: brand colors, layered "study island" scene (or canvas/video) background (no remote video / CDN), noise as inline SVG,
 * logo with easter eggs, configurable props, a11y (real links/buttons, reduced motion via framer). */

const HeroBackground = lazy(() =>
  import('./hero-background').then((m) => ({ default: m.HeroBackground })),
);
const HeroScene = lazy(() => import('./hero-scene').then((m) => ({ default: m.HeroScene })));

/** Desktop: the title block drifts up and fades as the hero scrolls away. Phones keep it still (no per-frame work). */
function useLiveDrift() {
  const scrollY = useWindowScrollY();
  return {
    y: useTransform(scrollY, [0, 700], [0, -120]),
    opacity: useTransform(scrollY, [0, 500], [1, 0.2]),
  };
}
const useDrift = LITE ? () => undefined : useLiveDrift;

const TAB_FG = '#F5EDD8'; // the nav tab is always ink, in both themes
const EASE = [0.16, 1, 0.3, 1] as const;

/* ---------------- WordsPullUp ---------------- */
interface WordsPullUpProps {
  text: string;
  className?: string;
  asterisk?: React.ReactNode;
  style?: CSSProperties;
}

export const WordsPullUp = ({ text, className = '', asterisk, style }: WordsPullUpProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true });
  const words = text.split(' ');
  return (
    <div ref={ref} className={`inline-flex flex-wrap ${className}`} style={style}>
      {words.map((word, i) => {
        const isLast = i === words.length - 1;
        return (
          <motion.span
            key={i}
            initial={{ y: 20, opacity: 0 }}
            animate={isInView ? { y: 0, opacity: 1 } : {}}
            transition={{ duration: 0.6, delay: i * 0.08, ease: EASE }}
            className="relative inline-block"
            style={{ marginRight: isLast ? 0 : '0.22em' }}
          >
            {word}
            {isLast && asterisk}
          </motion.span>
        );
      })}
    </div>
  );
};

/* ---------------- Noise (inline SVG, no external file) ---------------- */
const NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

/* ---------------- Cinematic still (Ken Burns + scroll parallax + cross-fade between themes) ---------------- */
function HeroPhoto({ src, alt = '' }: { src: string; alt?: string }) {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 800], [0, 220]);
  return (
    <motion.div className="absolute inset-0 overflow-hidden" style={{ y }}>
      <AnimatePresence initial={false}>
        <motion.img
          key={src}
          src={src}
          alt={alt}
          className="absolute inset-0 h-full w-full object-cover object-[45%_center]"
          initial={{ opacity: 0, scale: 1.08 }}
          animate={{ opacity: 1, scale: [1.08, 1.16, 1.08], x: ['0%', '-1.5%', '0%'] }}
          exit={{ opacity: 0 }}
          transition={{
            opacity: { duration: 0.9 },
            scale: { duration: 40, repeat: Infinity, ease: 'easeInOut' },
            x: { duration: 40, repeat: Infinity, ease: 'easeInOut' },
          }}
        />
      </AnimatePresence>
      <Motes />
    </motion.div>
  );
}

/** Floating light motes over the still (fireflies at dusk, sun dust by day). */
const MOTES = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37) % 100,
  top: 25 + ((i * 53) % 55),
  size: 3 + (i % 4),
  dur: 6 + (i % 5),
  delay: (i % 7) * 0.8,
}));
function Motes() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {MOTES.map((m, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{
            left: `${m.left}%`,
            top: `${m.top}%`,
            width: m.size,
            height: m.size,
            background:
              'radial-gradient(circle, #FFF2B8 0%, rgba(255,210,110,0.6) 40%, transparent 70%)',
            boxShadow: '0 0 10px 2px rgba(255,214,120,0.45)',
            opacity: 'var(--ff-op)',
          }}
          animate={{ y: [0, -40, -10, 0], x: [0, 12, -8, 0], scale: [0.6, 1.1, 0.8, 0.6] }}
          transition={{ duration: m.dur, delay: m.delay, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}
    </div>
  );
}

/* ---------------- Hero ---------------- */
export interface NavItem {
  label: string;
  href: string;
}

export interface ExamAbadHeroProps {
  title?: string;
  /** Optional short line under the title. */
  description?: string;
  ctaLabel?: string;
  ctaHref?: string;
  loginHref?: string;
  logoHref?: string;
  navItems?: NavItem[];
  /** "scene" = illustrated study island (default), "glyphs" = drifting exam glyphs canvas */
  background?: 'scene' | 'glyphs';
  /** optional self-hosted cinematic stills per theme (e.g. AI-generated, see CR-02 §4.1). Shown with a slow Ken Burns move + parallax. */
  photo?: { light: string; dark: string; alt?: string };
  /** 2.5D depth hero (island cut-out + clouds behind and in front) — highest priority after video */
  island?: { light: IslandLayers; dark: IslandLayers; alt?: string };
  /** optional self-hosted video (e.g. /assets/hero/hero.mp4). If omitted, the canvas background is used. */
  videoSrc?: string;
  videoPoster?: string;
}

const DEFAULT_NAV: NavItem[] = [
  { label: 'How it works', href: '#how' },
  { label: 'Exam room', href: '#exam-room' },
  { label: 'Results', href: '#results' },
  { label: 'Pricing', href: '#pricing' },
];

export function ExamAbadHero({
  title = 'Exam Abad',
  description,
  ctaLabel = 'Get an account',
  ctaHref = '#pricing',
  loginHref = '/login',
  logoHref = '/',
  navItems = DEFAULT_NAV,
  background = 'scene',
  photo,
  island,
  videoSrc,
  videoPoster,
}: ExamAbadHeroProps) {
  const { theme } = useTheme();
  const drift = useDrift();

  return (
    <section
      className="h-[100svh] min-h-[560px] w-full p-2 md:p-3"
      style={{ background: 'var(--ea-bg)' }}
    >
      <div className="relative h-full w-full overflow-hidden rounded-2xl md:rounded-[2rem]">
        {island && !videoSrc ? (
          <HeroIsland layers={theme === 'dark' ? island.dark : island.light} alt={island.alt} />
        ) : photo && !videoSrc ? (
          <HeroPhoto src={theme === 'dark' ? photo.dark : photo.light} alt={photo.alt} />
        ) : (
          <Suspense fallback={null}>
            {!videoSrc && background === 'scene' ? (
              <HeroScene />
            ) : (
              <HeroBackground videoSrc={videoSrc} poster={videoPoster} />
            )}
          </Suspense>
        )}

        {/* Noise overlay */}
        <div
          className="ea-noise pointer-events-none absolute inset-0 mix-blend-overlay max-md:hidden [@media(pointer:coarse)]:hidden"
          style={{ backgroundImage: NOISE, opacity: 'var(--noise-op)' }}
        />
        {/* Gradient overlay */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, var(--hero-top), transparent 40%, var(--hero-bottom))',
          }}
        />

        {/* Navbar */}
        <nav
          aria-label={t('landing.nav.main')}
          className="absolute left-1/2 top-0 z-20 w-max max-w-[calc(100%-1rem)] -translate-x-1/2"
        >
          <div
            style={{ ['--ea-fg' as string]: TAB_FG, ['--c-fg' as string]: '245 237 216' }}
            className="flex items-center gap-2 rounded-b-2xl bg-[#14100A] px-3 py-2 sm:gap-5 sm:px-4 sm:py-2.5 md:rounded-b-3xl md:px-6 xl:gap-10 xl:px-7"
          >
            {/* the narrowest phones keep the mascot and drop the word, so everything fits */}
            <ExamAbadLogo href={logoHref} className="max-[379px]:[&>span]:sr-only" />
            <ul className="m-0 hidden list-none items-center gap-5 p-0 lg:flex xl:gap-8">
              {navItems.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="whitespace-nowrap text-sm text-[#F3EAD8]/75 no-underline transition-colors hover:text-[#F3EAD8]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
            <LangSwitch tone="onDark" />
            <ThemeToggle tone="onDark" />
            <a
              href={loginHref}
              className="whitespace-nowrap rounded-full border border-[#F3EAD8]/25 px-3 py-1 text-xs text-[#F3EAD8] no-underline transition-colors hover:bg-[#F3EAD8] hover:text-black sm:text-sm"
            >
              {t('landing.nav.login')}
            </a>
          </div>
        </nav>

        {/* Hero content */}
        <motion.div
          className="absolute bottom-0 left-0 right-0 px-4 pb-2 sm:px-6 md:px-10"
          style={drift}
        >
          {description ? (
            <p className="mb-3 max-w-xl text-sm sm:text-lg" style={{ color: 'var(--ea-fg)' }}>
              {description}
            </p>
          ) : null}
          <div className="flex flex-col items-start justify-between gap-5 pb-6 sm:flex-row sm:items-end md:pb-8">
            <h1
              aria-label={title}
              dir="auto"
              className="m-0 font-medium leading-[0.9] tracking-[-0.06em] text-[22vw] sm:text-[13vw] lg:text-[9.5vw]"
              style={{ color: 'var(--ea-fg)' }}
            >
              <WordsPullUp text={title} />
            </h1>
            <motion.a
              href={ctaHref}
              {...externalLink(ctaHref)}
              data-testid="hero-cta"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.8, delay: 0.6, ease: EASE }}
              className="group inline-flex shrink-0 items-center gap-2 rounded-full py-1 pl-5 pr-1 text-sm font-medium text-accent-fg no-underline shadow-[0_18px_50px_-18px_rgba(217,146,26,0.75)] transition-all hover:gap-3 sm:mb-3 sm:text-base"
              style={{ background: 'var(--ea-gold-grad)' }}
            >
              {ctaLabel}
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#241C0B] transition-transform group-hover:scale-110 sm:h-10 sm:w-10">
                <ArrowRight className="h-4 w-4 text-[#FFE066] rtl:rotate-180" />
              </span>
            </motion.a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
