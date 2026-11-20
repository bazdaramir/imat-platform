import {
  motion,
  useScroll,
  useTransform,
  useVelocity,
  useSpring,
  useAnimationFrame,
  useMotionValue,
} from 'framer-motion';
import { useRef } from 'react';

const ITEMS = [
  'Biology',
  'Chemistry',
  'Physics',
  'Mathematics',
  'Logical reasoning',
  'Reading skills',
  'General knowledge',
  '60 questions',
  '100 minutes',
  '+1.5 / −0.4',
];

/** Endless ticker whose speed and direction follow your scroll velocity. */
export function Marquee({
  items = ITEMS,
  baseVelocity = -3.2,
}: {
  items?: string[];
  baseVelocity?: number;
}) {
  const x = useMotionValue(0);
  const { scrollY } = useScroll();
  const vel = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 300 });
  const factor = useTransform(vel, [-1500, 0, 1500], [-4, 0, 4], { clamp: false });
  const dir = useRef(1);
  useAnimationFrame((_, delta) => {
    let move = dir.current * baseVelocity * (delta / 1000);
    const f = factor.get();
    if (f < 0) dir.current = -1;
    else if (f > 0) dir.current = 1;
    move += dir.current * move * Math.abs(f);
    let next = x.get() + move;
    if (next < -50) next += 50;
    if (next > 0) next -= 50;
    x.set(next);
  });
  const xPct = useTransform(x, (v) => `${v}%`);
  const row = [...items, ...items];
  return (
    <div
      className="relative overflow-hidden border-y border-fg/10 bg-bg-2 py-5"
      aria-label="Exam subjects"
    >
      <motion.div className="flex w-max whitespace-nowrap" style={{ x: xPct }}>
        {[0, 1].map((k) => (
          <div key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
            {row.map((t, i) => (
              <span
                key={`${k}-${i}`}
                className="flex items-center text-2xl font-medium tracking-[-0.03em] text-fg/85 md:text-4xl"
              >
                <span className="px-6 md:px-10">{t}</span>
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden className="shrink-0">
                  <circle
                    cx="11"
                    cy="11"
                    r="9"
                    fill="none"
                    stroke="currentColor"
                    className="text-accent"
                    strokeWidth="2"
                  />
                  <circle
                    cx="11"
                    cy="11"
                    r="4.5"
                    fill={i % 3 === 0 ? 'currentColor' : 'none'}
                    className="text-accent"
                  />
                </svg>
              </span>
            ))}
          </div>
        ))}
      </motion.div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-bg-2 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-bg-2 to-transparent" />
    </div>
  );
}
