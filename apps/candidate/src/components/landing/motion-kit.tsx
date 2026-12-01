import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';

/* Small, reusable motion helpers for the landing page. All respect <MotionConfig reducedMotion="user">. */

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Fade + rise when scrolled into view. */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  className = '',
  as = 'div',
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: 'div' | 'li' | 'section';
}) {
  const C = motion[as];
  return (
    <C
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-12% 0px' }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </C>
  );
}

/** Heading whose words slide up out of a mask, one after another. */
export function SplitHeading({
  text,
  className = '',
  accent = [] as string[],
}: {
  text: string;
  className?: string;
  accent?: string[];
}) {
  const words = text.split(' ');
  return (
    <h2 className={`m-0 ${className}`} aria-label={text}>
      {words.map((w, i) => (
        <span
          key={i}
          aria-hidden
          className="inline-block overflow-hidden pb-[0.08em] align-bottom"
          style={{ marginInlineEnd: '0.25em' }}
        >
          <motion.span
            className="inline-block"
            style={accent.includes(w) ? { color: 'var(--ea-accent-strong)' } : undefined}
            initial={{ y: '105%' }}
            whileInView={{ y: 0 }}
            viewport={{ once: true, margin: '-10% 0px' }}
            transition={{ duration: 0.85, delay: i * 0.06, ease: EASE }}
          >
            {w}
          </motion.span>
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
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useInView(ref, { margin: '80px 0px' });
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
