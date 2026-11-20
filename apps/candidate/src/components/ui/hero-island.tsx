import {
  AnimatePresence,
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { useEffect, type ReactNode } from 'react';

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
}

const pct = (v: number) => `${v}%`;

function useDepth() {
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
  const { scrollY } = useScroll();
  return { sx, sy, scrollY };
}

function Layer({
  children,
  d,
  depth,
  scrollK,
  className = '',
}: {
  children: ReactNode;
  d: ReturnType<typeof useDepth>;
  depth: number;
  scrollK: number;
  className?: string;
}) {
  const x = useTransform(d.sx, (v) => -v * depth);
  const y = useTransform(
    [d.sy, d.scrollY] as MotionValue<number>[],
    ([p, s]: number[]) => -(p ?? 0) * depth * 0.6 + (s ?? 0) * scrollK,
  );
  return (
    <motion.div className={`absolute inset-0 ${className}`} style={{ x, y }}>
      {children}
    </motion.div>
  );
}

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
    <motion.div
      aria-hidden
      className="absolute rounded-full"
      style={{
        left: pct(x),
        top: pct(y),
        width: pct(size),
        aspectRatio: '1',
        translateX: '-50%',
        translateY: '-50%',
        background: `radial-gradient(circle, ${color} 0%, transparent 65%)`,
        mixBlendMode: 'screen',
      }}
      animate={{ scale: [1, 1.2, 1], opacity: [0.7, 1, 0.7] }}
      transition={{ duration: dur, delay, repeat: Infinity, ease: 'easeInOut' }}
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
}));
function Stars() {
  return (
    <>
      {STARS.map((s, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="absolute rounded-full bg-[#F4F1FF]"
          style={{
            left: pct(s.x),
            top: pct(s.y),
            width: s.s,
            height: s.s,
            boxShadow: s.s > 2 ? '0 0 6px 1px rgba(200,210,255,0.7)' : undefined,
          }}
          animate={{ opacity: [0.2, 1, 0.2] }}
          transition={{ duration: 2.6 + (i % 4) * 0.5, delay: s.d, repeat: Infinity }}
        />
      ))}
      {[0, 1].map((k) => (
        <motion.span
          key={k}
          aria-hidden
          className="absolute h-[2px] w-[7%] rounded-full"
          style={{
            top: k ? '4%' : '10%',
            left: k ? '40%' : '80%',
            background: 'linear-gradient(90deg, transparent, #F4F1FF)',
            rotate: -22,
          }}
          animate={{ x: ['0%', '-300%'], y: ['0%', '800%'], opacity: [0, 1, 0] }}
          transition={{
            duration: 1.1,
            repeat: Infinity,
            repeatDelay: 7 + k * 5,
            delay: k * 4,
            ease: 'easeIn',
          }}
        />
      ))}
    </>
  );
}

function SunRays({ x, y }: { x: number; y: number }) {
  return (
    <motion.div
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
      animate={{ rotate: 360 }}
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
  return (
    <>
      {MOTES.map((m, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="absolute rounded-full"
          style={{
            left: pct(m.left),
            top: pct(m.top),
            width: m.size,
            height: m.size,
            background:
              mood === 'dusk'
                ? 'radial-gradient(circle, #FFF6C8 0%, rgba(255,220,120,0.7) 40%, transparent 70%)'
                : 'radial-gradient(circle, #FFFFFF 0%, rgba(255,240,200,0.6) 40%, transparent 70%)',
            boxShadow:
              mood === 'dusk'
                ? '0 0 12px 3px rgba(255,214,120,0.55)'
                : '0 0 8px 2px rgba(255,240,200,0.4)',
            opacity: mood === 'dusk' ? 1 : 0.55,
          }}
          animate={{
            y: [0, -36, -8, 0],
            x: [0, 14, -8, 0],
            opacity: mood === 'dusk' ? [0.2, 1, 0.5, 0.2] : [0.2, 0.6, 0.3, 0.2],
          }}
          transition={{ duration: m.dur, delay: m.delay, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}
    </>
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
  const L = layers;
  // cover on landscape; on tall phones cap the zoom (≤ 2.5× width) and let the sky gradient fill above/below
  // `zoom` < 1 shows more of the still than a plain cover crop; the gaps above/below are filled
  // with a gradient sampled from the still's own top/bottom edges (and the edges are feathered).
  const box = `max(100cqw, min(calc(100cqh * ${L.aspect} * ${zoom}), 250cqw))`;
  const skyFill =
    L.mood === 'dusk'
      ? 'linear-gradient(to bottom, #00133A 0%, #0B2560 30%, #22458E 60%, #203E82 100%)'
      : 'linear-gradient(to bottom, #76A3CB 0%, #A9B9CF 30%, #DABEB7 60%, #BAA5AB 100%)';
  return (
    <div
      className="absolute inset-0 overflow-hidden [container-type:size]"
      style={{ background: skyFill }}
      aria-hidden={!alt}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
    >
      <style>{`
        .ea-isail{left:100%;animation-name:ea-isail;animation-timing-function:linear;animation-iteration-count:infinite;will-change:transform}
        @keyframes ea-isail{from{transform:translateX(0)}to{transform:translateX(calc(-100% - ${box}))}}
        .ea-float{animation:ea-float 9s ease-in-out infinite}
        @keyframes ea-float{0%,100%{transform:translateY(0) rotate(0deg)}50%{transform:translateY(-1.4%) rotate(-0.35deg)}}
        @media (prefers-reduced-motion: reduce){.ea-isail{animation:none;left:30%}.ea-float{animation:none}}
      `}</style>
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
          <motion.div
            className="absolute inset-0"
            animate={{ scale: [1, 1.04, 1] }}
            transition={{ duration: 44, repeat: Infinity, ease: 'easeInOut' }}
          >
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
                  alt=""
                  className="absolute inset-0 h-full w-full select-none"
                  draggable={false}
                />
                {L.mood === 'dusk' && <Stars />}
                {L.sun && <SunRays x={L.sun.x} y={L.sun.y} />}
                {L.sun && (
                  <Glow x={L.sun.x} y={L.sun.y} size={16} color="rgba(255,244,200,0.8)" dur={6} />
                )}
                <Birds mood={L.mood} />
              </Layer>
              {/* 2 · far clouds (upper sky) */}
              <Layer d={d} depth={18} scrollK={0.38}>
                {L.far.map((s, i) => (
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
                {L.mid.map((s, i) => (
                  <Sail
                    key={i}
                    s={s}
                    top={[30, 46, 58, 38][i % 4]!}
                    width={[34, 40, 30, 26][i % 4]!}
                    dur={[90, 110, 130, 100][i % 4]!}
                    delay={[10, 55, 95, 75][i % 4]!}
                    opacity={[0.95, 0.9, 1, 0.85][i % 4]!}
                    flip={i % 2 === 1}
                  />
                ))}
              </Layer>
              {/* 4 · the island (cut-out) + its life */}
              <Layer d={d} depth={46} scrollK={0.18}>
                <div className="ea-float absolute inset-0">
                  <img
                    src={L.island}
                    alt=""
                    className="absolute inset-0 h-full w-full select-none"
                    draggable={false}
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
                  <Steam x={L.mug.x} y={L.mug.y} />
                  <Motes mood={L.mood} />
                </div>
              </Layer>
              {/* 5 · near clouds — blurred, rolling IN FRONT of the island */}
              <Layer d={d} depth={80} scrollK={-0.12}>
                {L.near.map((s, i) => (
                  <Sail
                    key={i}
                    s={s}
                    top={[74, 82, 70, 86][i % 4]!}
                    width={[46, 58, 38, 64][i % 4]!}
                    dur={[70, 95, 85, 120][i % 4]!}
                    delay={[0, 40, 65, 20][i % 4]!}
                    opacity={[0.95, 1, 0.85, 1][i % 4]!}
                    blur={[5, 7, 4, 8][i % 4]}
                    flip={i % 2 === 0}
                  />
                ))}
              </Layer>
            </div>
          </motion.div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
