import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
  type RefObject,
} from 'react';
import './reveal.css';

/* Small, reusable motion helpers for the landing page. All respect <MotionConfig reducedMotion="user">. */

export const EASE = [0.16, 1, 0.3, 1] as const;

/* One observer for every reveal on the page; each element is shown once and then forgotten. */
let revealer: IntersectionObserver | null = null;
function useRevealOnce(ref: RefObject<Element | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      el.classList.add('ea-in');
      return;
    }
    revealer ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('ea-in');
          revealer!.unobserve(e.target);
        }
      },
      { rootMargin: '-10% 0px' },
    );
    revealer.observe(el);
    return () => revealer?.unobserve(el);
  }, [ref]);
}

/** Fade + rise when scrolled into view (a CSS transition: no JavaScript per frame). */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  x = 0,
  className = '',
  as = 'div',
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  /** sideways start offset (px), for slide-in from a side */
  x?: number;
  className?: string;
  as?: 'div' | 'li' | 'section';
}) {
  const ref = useRef<HTMLElement>(null);
  useRevealOnce(ref);
  const C = as as 'div';
  return (
    <C
      ref={ref as RefObject<HTMLDivElement>}
      className={`ea-reveal ${className}`}
      style={{
        ['--ea-y' as string]: `${y}px`,
        ['--ea-x' as string]: `${x}px`,
        ['--ea-d' as string]: `${delay}s`,
      }}
    >
      {children}
    </C>
  );
}

/** Heading whose words slide up out of a mask, one after another (CSS transitions, one observer per heading). */
export function SplitHeading({
  text,
  className = '',
  accent = [] as string[],
}: {
  text: string;
  className?: string;
  accent?: string[];
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useRevealOnce(ref);
  const words = text.split(' ');
  return (
    <h2 ref={ref} className={`m-0 ${className}`} aria-label={text}>
      {words.map((w, i) => (
        <span
          key={i}
          aria-hidden
          className="inline-block overflow-hidden pb-[0.08em] align-bottom"
          style={{ marginInlineEnd: '0.25em' }}
        >
          <span
            className="ea-split-w"
            style={{
              ['--ea-d' as string]: `${i * 0.06}s`,
              ...(accent.includes(w) ? { color: 'var(--ea-accent-strong)' } : {}),
            }}
          >
            {w}
          </span>
        </span>
      ))}
    </h2>
  );
}

/** Number that counts up once it is visible. */
export function CountUp({
  to,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 1.6,
  className = '',
}: {
  to: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-10% 0px' });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, to, { duration, ease: EASE, onUpdate: setV });
    return () => c.stop();
  }, [inView, to, duration]);
  const sign = to < 0 ? '−' : '';
  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {prefix}
      {sign}
      {Math.abs(v).toFixed(decimals)}
      {suffix}
    </span>
  );
}

/** Button/link that leans toward the pointer. */
export function Magnetic({
  children,
  strength = 0.35,
  className = '',
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 220, damping: 18 });
  const y = useSpring(useMotionValue(0), { stiffness: 220, damping: 18 });
  return (
    <motion.div
      ref={ref}
      className={`inline-block ${className}`}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

/** Card with a soft spotlight that follows the pointer and a gentle 3D tilt. */
export function SpotlightCard({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(50);
  const my = useMotionValue(50);
  const rx = useSpring(useTransform(my, [0, 100], [5, -5]), { stiffness: 160, damping: 20 });
  const ry = useSpring(useTransform(mx, [0, 100], [-6, 6]), { stiffness: 160, damping: 20 });
  const bg = useTransform(
    [mx, my] as MotionValue<number>[],
    ([a, b]: number[]) =>
      `radial-gradient(420px circle at ${a}% ${b}%, color-mix(in srgb, var(--ea-accent) 20%, transparent), transparent 60%)`,
  );
  return (
    <motion.div
      ref={ref}
      className={`relative overflow-hidden rounded-3xl border border-fg/10 bg-surface ${className}`}
      style={{ ...style, rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        mx.set(((e.clientX - r.left) / r.width) * 100);
        my.set(((e.clientY - r.top) / r.height) * 100);
      }}
      onPointerLeave={() => {
        mx.set(50);
        my.set(50);
      }}
    >
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: bg }}
      />
      <div className="relative">{children}</div>
    </motion.div>
  );
}

/** Mounts looping drawings only while they are near the screen, so they cost nothing elsewhere. */
export function WhenVisible({
  children,
  className = '',
  ahead = 80,
  once = false,
}: {
  children: ReactNode;
  className?: string;
  /** start this many pixels before it scrolls into view */
  ahead?: number;
  /** keep it once shown (for pictures: download once, no re-mount) */
  once?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useInView(ref, { margin: `${ahead}px 0px`, once });
  return (
    <div ref={ref} className={className}>
      {near ? children : null}
    </div>
  );
}

/** Small section label. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-fg/15 px-3 py-1 text-xs font-medium uppercase tracking-[0.14em] text-fg/70">
      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
      {children}
    </div>
  );
}
