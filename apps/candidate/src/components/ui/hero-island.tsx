import {
  AnimatePresence,
  motion,
  useInView,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import './hero-island.css';
import { CloudStack, lightningAt, type CloudLook } from './cloud-shader';
import { useRef } from 'react';
import { LITE, useWindowScrollY } from './lite';

/**
 * "2.5D" island hero (Prisma-style close-up camera).
 * The client's still is split into depth layers:
 *   sky plate  →  far clouds  →  mid clouds  →  ISLAND (cut-out)  →  glows/steam  →  near clouds (blurred, in front)
 * Each layer moves at its own speed with the pointer and with scroll, the island slowly floats,
 * and clouds really pass BEHIND the island and IN FRONT of it. Positions are % of the still.
 */

export interface IslandSprite {
  src: string;
  aspect: number;
}
export interface IslandLayers {
  sky: string;
  island: string;
  /** 1200 px copies for phones (same picture, about a third of the bytes) */
  skySmall?: string;
  islandSmall?: string;
  aspect: number; // width / height of the still
  mood: 'day' | 'dusk';
  focusX: number; // % — horizontal point kept in view when the still is cropped
  far: IslandSprite[]; // small clouds in the upper sky (behind poles & trees)
  mid: IslandSprite[]; // big clouds behind the island
  near: IslandSprite[]; // big clouds in front (blurred)
  sun?: { x: number; y: number };
  laptop: { x: number; y: number };
  mug: { x: number; y: number };
  windows: { x: number; y: number }[];
  /** look of the procedural volumetric clouds + where the horizon is (uv, y up) */
  clouds: CloudLook & { horizon: number };
}

const pct = (v: number) => `${v}%`;

/**
 * Phones take the 1200 px copies (340 css px × up to 3.5 device pixels ≤ 1200), everything wider the full still.
 * theme-init.js preloads with the same srcset/sizes, so the browser fetches the same file once.
 */
export const HERO_SIZES = '(max-width: 767px) 340px, 2103px';
const srcSetOf = (small: string | undefined, big: string) =>
  small ? `${small} 1200w, ${big} 2103w` : undefined;
/** React 18 passes the lowercase attribute through to the <img>. */
const HIGH = { fetchpriority: 'high' } as Record<string, string>;

type Depth = {
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  scrollY: MotionValue<number>;
} | null;

/** Desktop: the layers follow the pointer and the scroll at their own depth. */
function useLiveDepth(): Depth {
  const px = useMotionValue(0),
    py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 40, damping: 16 }),
    sy = useSpring(py, { stiffness: 40, damping: 16 });
  useEffect(() => {
    const on = (e: PointerEvent) => {
      px.set(e.clientX / window.innerWidth - 0.5);
      py.set(e.clientY / window.innerHeight - 0.5);
    };
    window.addEventListener('pointermove', on, { passive: true });
    return () => window.removeEventListener('pointermove', on);
  }, [px, py]);
  const scrollY = useWindowScrollY();
  return { sx, sy, scrollY };
}
/** Phones: no parallax, so nothing listens to the scroll or the pointer at all. */
const useNoDepth = (): Depth => null;
const useDepth = LITE ? useNoDepth : useLiveDepth;

/**
 * Whatever the device claims about itself, measure it: if the animated hero keeps the page below about 40 frames a
 * second (no graphics acceleration, an old laptop, battery saver), the scene stands still and the page stays smooth.
 */
function useSlowDevice(active: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active || slow) return;
    let raf = 0;
    let frames = 0;
    let start = 0;
    let poor = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!start || document.hidden) {
        start = now;
        frames = 0;
        return;
      }
      frames += 1;
      if (now - start < 1000) return;
      // two bad seconds in a row, so one busy moment while loading does not count
      poor = (frames * 1000) / (now - start) < 40 ? poor + 1 : 0;
      if (poor >= 2) setSlow(true);
      start = now;
      frames = 0;
    };
    // let the page finish loading first
    const timer = window.setTimeout(() => (raf = requestAnimationFrame(tick)), 1500);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [active, slow]);
  return slow;
}

interface LayerProps {
  children: ReactNode;
  d: Depth;
  depth: number;
  scrollK: number;
  className?: string;
}
function MovingLayer({ children, d, depth, scrollK, className = '' }: LayerProps) {
  const x = useTransform(d!.sx, (v) => -v * depth);
  const y = useTransform(
    [d!.sy, d!.scrollY] as MotionValue<number>[],
    ([p, s]: number[]) => -(p ?? 0) * depth * 0.6 + (s ?? 0) * scrollK,
  );
  return (
    <motion.div className={`absolute inset-0 ${className}`} style={{ x, y }}>
      {children}
    </motion.div>
  );
}
const StillLayer = ({ children, className = '' }: LayerProps) => (
  <div className={`absolute inset-0 ${className}`}>{children}</div>
);
const Layer = LITE ? StillLayer : MovingLayer;

function Sail({
  s,
  top,
  width,
  dur,
  delay,
  opacity = 1,
  blur = 0,
  flip = false,
}: {
  s: IslandSprite;
  top: number;
  width: number;
  dur: number;
  delay: number;
  opacity?: number;
  blur?: number;
  flip?: boolean;
}) {
  return (
    <img
      src={s.src}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
      className="ea-isail absolute select-none"
      style={{
        top: pct(top),
        width: pct(width),
        aspectRatio: String(s.aspect),
        opacity,
        filter: blur ? `blur(${blur}px)` : undefined,
        scale: flip ? '-1 1' : undefined,
        animationDuration: `${dur}s`,
        animationDelay: `-${delay}s`,
      }}
    />
  );
}

function Glow({
  x,
  y,
  size,
  color,
  dur,
  delay = 0,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  dur: number;
  delay?: number;
}) {
  return (
    <div
      aria-hidden
      className="ea-glow absolute rounded-full"
      style={{
        left: pct(x),
        top: pct(y),
        width: pct(size),
        aspectRatio: '1',
        translate: '-50% -50%',
        background: `radial-gradient(circle, ${color} 0%, transparent 65%)`,
        mixBlendMode: 'screen',
        animationDuration: `${dur}s`,
        animationDelay: `${delay}s`,
      }}
    />
  );
}

function Steam({ x, y }: { x: number; y: number }) {
  return (
    <div
      aria-hidden
      className="absolute"
      style={{
        left: pct(x),
        top: pct(y),
        width: '1.5%',
        aspectRatio: '0.45',
        transform: 'translate(-50%, -100%)',
      }}
    >
      <svg viewBox="0 0 20 44" className="h-full w-full overflow-visible">
        {[0, 1, 2].map((i) => (
          <motion.path
            key={i}
            d={
              i % 2
                ? 'M10,44 C4,36 16,28 10,20 C4,12 14,6 10,0'
                : 'M10,44 C16,36 4,28 10,20 C16,12 6,6 10,0'
            }
            fill="none"
            stroke="rgba(255,250,240,0.75)"
            strokeWidth={2.2}
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0, y: 6 }}
            animate={{ pathLength: [0, 1, 1], opacity: [0, 0.85, 0], y: [6, -4, -16] }}
            transition={{ duration: 3.4, delay: i * 1.1, repeat: Infinity, ease: 'easeOut' }}
          />
        ))}
      </svg>
    </div>
  );
}

const STARS = Array.from({ length: 50 }, (_, i) => ({
  x: (i * 41.3) % 100,
  y: (i * 13.7) % 34,
  s: i % 6 === 0 ? 2.4 : 1.3,
  d: (i % 9) * 0.4,
  dur: 2.6 + (i % 4) * 0.5,
}));
/** Pure-CSS stars & shooting stars (compositor-only, no JS per frame). */
function Stars() {
  return (
    <>
      {(LITE ? STARS.slice(0, 20) : STARS).map((s, i) => (
        <span
          key={i}
          aria-hidden
          className="ea-star absolute rounded-full bg-[#F4F1FF]"
          style={{
            left: pct(s.x),
            top: pct(s.y),
            width: s.s,
            height: s.s,
            boxShadow: s.s > 2 ? '0 0 6px 1px rgba(200,210,255,0.7)' : undefined,
            animationDuration: `${s.dur}s`,
            animationDelay: `${s.d}s`,
          }}
        />
      ))}
      {[0, 1].map((k) => (
        <span
          key={k}
          aria-hidden
          className="ea-shoot absolute h-[2px] w-[7%] rounded-full"
          style={{
            top: k ? '4%' : '10%',
            left: k ? '40%' : '80%',
            background: 'linear-gradient(90deg, transparent, #F4F1FF)',
            animationDuration: `${8 + k * 5}s`,
            animationDelay: `${k * 4}s`,
          }}
        />
      ))}
    </>
  );
}

function SunRays({ x, y, moving }: { x: number; y: number; moving: boolean }) {
  return (
    <motion.div
      key={moving ? 'moving' : 'still'}
      aria-hidden
      className="absolute"
      style={{
        left: pct(x),
        top: pct(y),
        width: '55%',
        aspectRatio: '1',
        translateX: '-50%',
        translateY: '-50%',
        background:
          'repeating-conic-gradient(from 0deg, rgba(255,240,190,0.18) 0deg 4deg, transparent 4deg 13deg)',
        maskImage: 'radial-gradient(circle, black 0%, transparent 62%)',
        WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 62%)',
        mixBlendMode: 'screen',
      }}
      animate={moving ? { rotate: 360 } : undefined}
      transition={{ duration: 150, repeat: Infinity, ease: 'linear' }}
    />
  );
}

function Birds({ mood }: { mood: 'day' | 'dusk' }) {
  if (mood === 'dusk') return null;
  return (
    <motion.div
      aria-hidden
      className="absolute"
      style={{ top: '9%', left: 0, width: '6%' }}
      initial={{ x: '-150%' }}
      animate={{ x: ['-150%', '1800%'], y: ['0%', '-40%', '15%'] }}
      transition={{ duration: 40, repeat: Infinity, ease: 'linear', repeatDelay: 5 }}
    >
      <svg viewBox="0 0 120 50" className="w-full overflow-visible">
        {(
          [
            [10, 30, 1],
            [40, 18, 0.85],
            [62, 34, 0.7],
            [88, 22, 0.75],
            [104, 40, 0.6],
          ] as [number, number, number][]
        ).map(([x, y, s], i) => (
          <motion.path
            key={i}
            d={`M${x - 9 * s},${y} Q${x - 4 * s},${y - 6 * s} ${x},${y} Q${x + 4 * s},${y - 6 * s} ${x + 9 * s},${y}`}
            stroke="#4A4030"
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            style={{ originX: `${x}px`, originY: `${y}px` }}
            animate={{ scaleY: [1, 0.25, 1] }}
            transition={{ duration: 0.7 + i * 0.08, repeat: Infinity }}
          />
        ))}
      </svg>
    </motion.div>
  );
}

const MOTES = Array.from({ length: 26 }, (_, i) => ({
  left: 20 + ((i * 37) % 60),
  top: 25 + ((i * 53) % 45),
  size: 3 + (i % 4),
  dur: 5 + (i % 5),
  delay: (i % 7) * 0.7,
}));
function Motes({ mood }: { mood: 'day' | 'dusk' }) {
  const bg =
    mood === 'dusk'
      ? 'radial-gradient(circle, #FFF6C8 0%, rgba(255,220,120,0.7) 40%, transparent 70%)'
      : 'radial-gradient(circle, #FFFFFF 0%, rgba(255,240,200,0.6) 40%, transparent 70%)';
  const glow =
    mood === 'dusk' ? '0 0 12px 3px rgba(255,214,120,0.55)' : '0 0 8px 2px rgba(255,240,200,0.4)';
  return (
    <>
      {(LITE ? MOTES.slice(0, 8) : MOTES).map((m, i) => (
        <span
          key={i}
          aria-hidden
          className={`ea-mote absolute rounded-full ${mood === 'dusk' ? '' : 'ea-mote-day'}`}
          style={{
            left: pct(m.left),
            top: pct(m.top),
            width: m.size,
            height: m.size,
            background: bg,
            boxShadow: glow,
            animationDuration: `${m.dur}s`,
            animationDelay: `-${m.delay}s`,
          }}
        />
      ))}
    </>
  );
}

/** Long soft beams of light falling from the sun (day) or the moon (night), slowly breathing. */
function LightShafts({
  from,
  mood,
  moving,
}: {
  from: { x: number; y: number };
  mood: 'day' | 'dusk';
  moving: boolean;
}) {
  const beams =
    mood === 'day'
      ? [
          { a: 196, w: 5, o: 0.32 },
          { a: 205, w: 3, o: 0.24 },
          { a: 214, w: 6, o: 0.2 },
          { a: 188, w: 4, o: 0.22 },
          { a: 224, w: 3, o: 0.16 },
        ]
      : [
          { a: 118, w: 4, o: 0.12 },
          { a: 128, w: 6, o: 0.1 },
          { a: 138, w: 3, o: 0.09 },
          { a: 147, w: 5, o: 0.07 },
        ];
  const color = mood === 'day' ? '255,236,190' : '170,190,255';
  return (
    <div aria-hidden className="absolute inset-0" style={{ mixBlendMode: 'screen' }}>
      {beams.map((b, i) => (
        <motion.div
          key={`${i}-${moving}`}
          className="absolute origin-left"
          style={{
            left: pct(from.x),
            top: pct(from.y),
            width: '130%',
            height: `${b.w}%`,
            rotate: b.a,
            translateY: '-50%',
            background: `linear-gradient(90deg, rgba(${color},${b.o}) 0%, rgba(${color},${b.o * 0.5}) 35%, transparent 80%)`,
            maskImage: 'linear-gradient(to bottom, transparent, black 40%, black 60%, transparent)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent, black 40%, black 60%, transparent)',
          }}
          animate={
            moving
              ? { opacity: [0.5, 1, 0.6, 0.9, 0.5], rotate: [b.a - 1.2, b.a + 1.2, b.a - 1.2] }
              : undefined
          }
          transition={{ duration: 10 + i * 2.3, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}
    </div>
  );
}

/** Whole-sky flash synced with the lightning inside the cloud shaders. */
function SkyFlash() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const f = lightningAt(performance.now());
      if (ref.current) {
        ref.current.style.opacity = String(Math.min(0.55, f.i * 0.45));
        ref.current.style.background = `radial-gradient(60% 60% at ${f.x * 100}% ${(1 - f.y) * 100}%, rgba(200,215,255,0.9), rgba(120,140,255,0.15) 55%, transparent 80%)`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{ opacity: 0, mixBlendMode: 'screen' }}
    />
  );
}

export function HeroIsland({
  layers,
  alt = '',
  zoom = 0.74,
}: {
  layers: IslandLayers;
  alt?: string;
  zoom?: number;
}) {
  const d = useDepth();
  // Nothing animates once the hero has scrolled away, and phones keep the lights still.
  const root = useRef<HTMLDivElement>(null);
  const visible = useInView(root);
  const slow = useSlowDevice(visible);
  const moving = visible && !LITE && !slow;
  const L = layers;
  // The sky and the island come first; the drifting cloud pictures are fetched once the island is in, so on a slow
  // phone connection they never compete with the main picture.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 4000);
    return () => window.clearTimeout(t);
  }, []);
  // phones: fewer cloud pictures (each one is a large moving layer for the graphics chip)
  const far = LITE ? L.far.slice(0, 2) : L.far;
  const mid = LITE ? L.mid.slice(0, 3) : L.mid;
  const near = L.near.slice(0, LITE ? 1 : 2);
  const dusk = L.mood === 'dusk';
  // +112px overscan: the deepest layer moves ±40px with the pointer, so no plate or canvas edge is ever revealed
  // cover on landscape; on tall phones cap the zoom (≤ 2.5× width) and let the sky gradient fill above/below
  // `zoom` < 1 shows more of the still than a plain cover crop; the gaps above/below are filled
  // with a gradient sampled from the still's own top/bottom edges (and the edges are feathered).
  const box = `max(calc(100cqw + 112px), min(calc(100cqh * ${L.aspect} * ${zoom}), 250cqw))`;
  const skyFill =
    L.mood === 'dusk'
      ? 'linear-gradient(to bottom, #00133A 0%, #0B2560 30%, #22458E 60%, #203E82 100%)'
      : 'linear-gradient(to bottom, #76A3CB 0%, #A9B9CF 30%, #DABEB7 60%, #BAA5AB 100%)';
  return (
    <div
      ref={root}
      className={`ea-hi absolute inset-0 overflow-hidden [container-type:size] ${visible ? '' : 'ea-paused'} ${slow ? 'ea-still' : ''}`}
      style={{ background: skyFill, ['--ea-box' as string]: box }}
      aria-hidden={!alt}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={L.island}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.9 }}
        >
          {/* slow camera push-in */}
          <div className="ea-push absolute inset-0">
            <div
              className="absolute"
              style={{
                left: pct(L.focusX),
                top: '44%',
                transform: `translate(-${L.focusX}%, -44%)`,
                width: box,
                aspectRatio: String(L.aspect),
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)',
              }}
            >
              {/* 1 · sky plate */}
              <Layer d={d} depth={10} scrollK={0.45}>
                <img
                  src={L.sky}
                  srcSet={srcSetOf(L.skySmall, L.sky)}
                  sizes={HERO_SIZES}
                  {...HIGH}
                  alt=""
                  className="absolute inset-0 h-full w-full select-none"
                  draggable={false}
                />
                {L.mood === 'dusk' && <Stars />}
                {L.sun && <SunRays x={L.sun.x} y={L.sun.y} moving={moving} />}
                <LightShafts from={L.sun ?? { x: 8, y: -8 }} mood={L.mood} moving={moving} />
                {L.sun && (
                  <Glow x={L.sun.x} y={L.sun.y} size={16} color="rgba(255,244,200,0.8)" dur={6} />
                )}
                {moving && <Birds mood={L.mood} />}
              </Layer>
              {/* 1b · procedural clouds BEHIND the island: cloud sea → horizon cumulus → high wisps (one WebGL pass) */}
              <Layer d={d} depth={14} scrollK={0.42}>
                <CloudStack
                  look={L.clouds}
                  horizon={L.clouds.horizon}
                  aspect={L.aspect}
                  lightning={dusk}
                  layers={[
                    {
                      bottom: 0,
                      top: L.clouds.horizon + 0.02,
                      soft: 0.06,
                      coverage: 0.42,
                      scale: 1.6,
                      speed: 0.012,
                      alpha: 0.85,
                      seed: 3.1,
                      puff: 0.55,
                      perspective: 1,
                    },
                    {
                      bottom: L.clouds.horizon - 0.08,
                      top: L.clouds.horizon + 0.24,
                      soft: 0.1,
                      coverage: 0.5,
                      scale: 2.4,
                      stretch: 1.2,
                      speed: 0.006,
                      alpha: 0.85,
                      seed: 4.2,
                      puff: 1,
                    },
                    {
                      bottom: L.clouds.horizon + 0.08,
                      top: 1,
                      soft: 0.12,
                      coverage: 0.6,
                      scale: 2.2,
                      stretch: 3.2,
                      speed: 0.01,
                      alpha: 0.35,
                      seed: 11.7,
                    },
                  ]}
                />
              </Layer>
              {/* 2 · far clouds (upper sky) */}
              <Layer d={d} depth={18} scrollK={0.38}>
                {(ready ? far : []).map((s, i) => (
                  <Sail
                    key={i}
                    s={s}
                    top={[3, 9, 15, 6][i % 4]!}
                    width={[13, 9, 11, 7][i % 4]!}
                    dur={[120, 150, 170, 140][i % 4]!}
                    delay={[20, 80, 130, 50][i % 4]!}
                    opacity={[0.9, 0.75, 0.8, 0.6][i % 4]!}
                    flip={i % 2 === 1}
                  />
                ))}
              </Layer>
              {/* 3 · mid clouds — they pass BEHIND the island */}
              <Layer d={d} depth={28} scrollK={0.3}>
                {(ready ? mid : []).map((s, i) => (
                  <Sail
                    key={i}
                    s={s}
                    top={[30, 46, 58, 38][i % 4]!}
                    width={[34, 40, 30, 26][i % 4]!}
                    dur={[90, 110, 130, 100][i % 4]!}
                    delay={[10, 55, 95, 75][i % 4]!}
                    opacity={[0.6, 0.5, 0.62, 0.45][i % 4]!}
                    flip={i % 2 === 1}
                  />
                ))}
              </Layer>
              {/* 4 · the island (cut-out) + its life */}
              <Layer d={d} depth={46} scrollK={0.18}>
                <div className="ea-float absolute inset-0">
                  <img
                    src={L.island}
                    srcSet={srcSetOf(L.islandSmall, L.island)}
                    sizes={HERO_SIZES}
                    {...HIGH}
                    alt=""
                    className="absolute inset-0 h-full w-full select-none"
                    draggable={false}
                    onLoad={() => setReady(true)}
                    onError={() => setReady(true)}
                  />
                  {L.windows.map((w, i) => (
                    <Glow
                      key={i}
                      x={w.x}
                      y={w.y}
                      size={L.mood === 'dusk' ? 5 : 3}
                      color={L.mood === 'dusk' ? 'rgba(255,190,90,0.9)' : 'rgba(255,210,140,0.6)'}
                      dur={2.6 + i * 0.7}
                      delay={i * 0.5}
                    />
                  ))}
                  <Glow
                    x={L.laptop.x}
                    y={L.laptop.y}
                    size={L.mood === 'dusk' ? 9 : 6}
                    color={L.mood === 'dusk' ? 'rgba(255,200,120,0.85)' : 'rgba(200,225,255,0.7)'}
                    dur={3.2}
                  />
                  {moving && <Steam x={L.mug.x} y={L.mug.y} />}
                  <Motes mood={L.mood} />
                </div>
              </Layer>
              {dusk && moving && <SkyFlash />}
              {/* 5 · near clouds — volumetric fog + blurred sprites rolling IN FRONT of the island */}
              <Layer d={d} depth={80} scrollK={-0.12}>
                <CloudStack
                  look={L.clouds}
                  horizon={L.clouds.horizon}
                  aspect={L.aspect}
                  lightning={dusk}
                  maxScale={1}
                  layers={[
                    {
                      bottom: 0.3,
                      top: 0.62,
                      soft: 0.14,
                      coverage: 0.62,
                      scale: 1.1,
                      stretch: 2.4,
                      speed: 0.035,
                      alpha: 0.38,
                      seed: 57.9,
                    },
                    {
                      bottom: -0.05,
                      top: 0.36,
                      soft: 0.2,
                      coverage: 0.45,
                      scale: 1.3,
                      stretch: 1.6,
                      speed: 0.028,
                      alpha: 0.95,
                      seed: 23.4,
                      puff: 0.35,
                    },
                  ]}
                />
                {(ready ? near : []).map((s, i) => (
                  <Sail
                    key={i}
                    s={s}
                    top={[74, 82, 70, 86][i % 4]!}
                    width={[46, 58, 38, 64][i % 4]!}
                    dur={[70, 95, 85, 120][i % 4]!}
                    delay={[0, 40, 65, 20][i % 4]!}
                    opacity={[0.55, 0.6, 0.5, 0.6][i % 4]!}
                    flip={i % 2 === 0}
                  />
                ))}
              </Layer>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
