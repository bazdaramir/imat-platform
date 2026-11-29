import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PotatoMascot, GradCap, POTATO_COLORS, useMascotImage } from '../brand/potato-mascot';

/* ============================================================
 * Exam Abad easter eggs
 *  1. Hover / tap the logo      → a potato in a grad cap sprints across the screen
 *  2. Click the logo 5× fast    → cap toss: confetti + flying grad caps + "Dr. Potato"
 *  3. Type "potato" (or "imat") → potato peeks from the bottom corner with an IMAT tip
 *  4. Konami code ↑↑↓↓←→←→BA    → potato stampede
 *  5. Open DevTools console     → ASCII greeting
 * Everything is self-contained (no assets, no network) and respects prefers-reduced-motion.
 * ============================================================ */

type RunnerVariant = 'dash' | 'pause';
interface Runner {
  id: number;
  dir: 1 | -1;
  top: number;
  size: number;
  duration: number;
  variant: RunnerVariant;
  delay: number;
}

interface EasterEggApi {
  runPotato: () => void;
  capToss: () => void;
  peek: (hello?: boolean) => void;
  stampede: () => void;
  /** wire to the logo: handles hover-run + 5-click cap toss */
  logoHandlers: {
    onPointerEnter: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
  };
}

const Ctx = createContext<EasterEggApi | null>(null);
const noop = () => {};
const NOOP_API: EasterEggApi = {
  runPotato: noop,
  capToss: noop,
  peek: noop,
  stampede: noop,
  logoHandlers: { onPointerEnter: noop, onClick: noop },
};
/** Works without a provider too (e.g. admin app): then every egg is a no-op. */
export const useEasterEggs = () => useContext(Ctx) ?? NOOP_API;

const TIPS = [
  '60 questions · 100 minutes. Breathe.',
  'Blank = 0, wrong = −0.4. Guess only if you can kill two options.',
  'Biology is the biggest section. Feed your mitochondria.',
  '+1.5 per correct answer. Collect them like fries.',
  'Read the question twice, answer once.',
  'Stay calm. Potatoes never panic.',
];

const GREETING = "Hi! I'm the Exam Abad potato. Ready for your next IMAT mock?";

const KONAMI = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
];
const WORDS = ['potato', 'imat'];

let idSeq = 0;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function EasterEggProvider({
  children,
  hoverCooldownMs = 3500,
  disabled = false,
  greeting = GREETING,
  tips = TIPS,
}: {
  children: ReactNode;
  hoverCooldownMs?: number;
  /** turn every egg off (e.g. inside the exam room) */
  disabled?: boolean;
  /** The bubble texts, editable in the admin panel (Site content → Potato). */
  greeting?: string;
  tips?: string[];
}) {
  const reduce = useReducedMotion() ?? false;
  const [runners, setRunners] = useState<Runner[]>([]);
  const [tossKey, setTossKey] = useState<number | null>(null);
  const [peekTip, setPeekTip] = useState<string | null>(null);
  const lastRun = useRef(0);
  const clicks = useRef<number[]>([]);
  const peekTimer = useRef<number | undefined>(undefined);

  const addRunner = useCallback((r: Partial<Runner> = {}) => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const size = r.size ?? Math.round(Math.min(150, Math.max(90, vh * 0.14)));
    const runner: Runner = {
      id: ++idSeq,
      dir: r.dir ?? (Math.random() < 0.5 ? 1 : -1),
      top: r.top ?? rand(vh * 0.3, vh * 0.72 - size),
      size,
      duration: r.duration ?? rand(2.4, 3.1),
      variant: r.variant ?? (Math.random() < 0.35 ? 'pause' : 'dash'),
      delay: r.delay ?? 0,
    };
    setRunners((rs) => [...rs, runner]);
  }, []);

  const removeRunner = useCallback(
    (id: number) => setRunners((rs) => rs.filter((r) => r.id !== id)),
    [],
  );

  const greeted = useRef(false);
  const peek = useCallback(
    (hello = false) => {
      window.clearTimeout(peekTimer.current);
      const first = hello && !greeted.current;
      if (hello) greeted.current = true;
      setPeekTip(first ? greeting : (tips[Math.floor(Math.random() * tips.length)] ?? greeting));
      peekTimer.current = window.setTimeout(() => setPeekTip(null), 6000);
    },
    [greeting, tips],
  );

  const runPotato = useCallback(() => {
    if (disabled) return;
    const now = Date.now();
    if (now - lastRun.current < hoverCooldownMs) return;
    lastRun.current = now;
    peek(true); // logo hover: the potato pops up from the corner and says hi
  }, [disabled, hoverCooldownMs, peek]);

  const capToss = useCallback(() => {
    if (!disabled) setTossKey(Date.now());
  }, [disabled]);

  const stampede = useCallback(() => {
    if (disabled) return;
    if (reduce) return peek();
    const vh = window.innerHeight;
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 14; i++) {
      const size = Math.round(rand(60, 140));
      addRunner({
        dir,
        size,
        top: rand(vh * 0.08, vh - size - 20),
        duration: rand(1.8, 3.4),
        delay: rand(0, 1.6),
        variant: 'dash',
      });
    }
  }, [addRunner, disabled, peek, reduce]);

  // keyboard: Konami + typed words (ignored while typing in form fields)
  useEffect(() => {
    if (disabled) return;
    let keys: string[] = [];
    let typed = '';
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      keys = [...keys, k].slice(-KONAMI.length);
      if (keys.join() === KONAMI.join()) {
        keys = [];
        stampede();
        return;
      }
      if (k.length === 1) {
        typed = (typed + k).slice(-12);
        if (WORDS.some((w) => typed.endsWith(w))) {
          typed = '';
          peek();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, peek, stampede]);

  // console greeting (once per page load)
  useEffect(() => {
    if (disabled) return;
    const w = window as unknown as { __eaHello?: boolean };
    if (w.__eaHello) return;
    w.__eaHello = true;
    //
    console.log(
      '%c   ▄▄▄▄▄▄▄\n ▄███████████▄\n█▀▀▀▀ ▀▀▀▀▀▀█   Exam Abad\n█ ■■  ■■    █   Snooping around? Real potatoes read the source.\n ▀█████████▀    Try the Konami code. ↑↑↓↓←→←→BA',
      'color:#D8A15F;font-family:monospace;font-size:12px',
    );
  }, [disabled]);

  const logoHandlers = useMemo<EasterEggApi['logoHandlers']>(
    () => ({
      onPointerEnter: (e) => {
        if (e.pointerType === 'mouse') runPotato();
      },
      onClick: () => {
        const now = Date.now();
        clicks.current = [...clicks.current.filter((t) => now - t < 1600), now];
        if (clicks.current.length >= 5) {
          clicks.current = [];
          capToss();
          return;
        }
        // touch devices have no hover: a single tap starts the sprint
        if (window.matchMedia('(hover: none)').matches) runPotato();
      },
    }),
    [capToss, runPotato],
  );

  const api = useMemo<EasterEggApi>(
    () => ({ runPotato, capToss, peek, stampede, logoHandlers }),
    [runPotato, capToss, peek, stampede, logoHandlers],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[90] overflow-hidden">
        {runners.map((r) => (
          <PotatoRunner key={r.id} runner={r} onDone={() => removeRunner(r.id)} />
        ))}
        {tossKey !== null && (
          <CapToss key={tossKey} reduce={reduce} onDone={() => setTossKey(null)} />
        )}
      </div>
      <PotatoPeek tip={peekTip} onClose={() => setPeekTip(null)} />
    </Ctx.Provider>
  );
}

/* ---------------- 1. Runner ---------------- */
function PotatoRunner({ runner, onDone }: { runner: Runner; onDone: () => void }) {
  const { dir, top, size, duration, variant, delay } = runner;
  const vw = window.innerWidth;
  const start = dir === 1 ? -size * 1.4 : vw + size * 0.4;
  const end = dir === 1 ? vw + size * 0.4 : -size * 1.4;
  const mid = vw / 2 - size / 2;
  const isPause = variant === 'pause';
  const total = isPause ? duration + 1.3 : duration;

  return (
    <motion.div
      data-testid="ea-runner"
      className="absolute left-0"
      style={{ top, width: size }}
      initial={{ x: start }}
      animate={{ x: isPause ? [start, mid, mid, end] : [start, end] }}
      transition={{
        duration: total,
        delay,
        ease: isPause ? ['easeOut', 'linear', 'easeIn'] : 'linear',
        times: isPause ? [0, 0.38, 0.66, 1] : undefined,
      }}
      onAnimationComplete={onDone}
    >
      <div style={{ transform: `scaleX(${dir})` }} className="relative">
        {/* dust puffs */}
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{
              left: size * 0.12 - i * size * 0.1,
              bottom: 0,
              width: size * 0.13,
              height: size * 0.13,
              background: 'rgba(243,234,216,0.35)',
            }}
            animate={{
              scale: [0.3, 1, 0.2],
              opacity: [0, 0.8, 0],
              x: [0, -size * 0.2],
              y: [0, -size * 0.06],
            }}
            transition={{ duration: 0.5, repeat: Infinity, delay: i * 0.16, ease: 'easeOut' }}
          />
        ))}
        <PotatoMascot
          pose="run"
          stride={0.28}
          style={{ width: size, height: size * 1.15, display: 'block' }}
        />
      </div>
      {isPause && (
        <motion.div
          className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#F3EAD8] px-3 py-1 text-sm font-semibold text-[#0B2B21] shadow-lg"
          style={{ top: -36 }}
          initial={{ opacity: 0, y: 8, scale: 0.8 }}
          animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -6], scale: [0.8, 1, 1, 0.9] }}
          transition={{ duration: total, delay, times: [0.36, 0.42, 0.62, 0.68] }}
        >
          +1.5 ✓
        </motion.div>
      )}
    </motion.div>
  );
}

/* ---------------- 2. Cap toss ---------------- */
const CONFETTI = ['#D8A15F', '#F3EAD8', '#0E7C5A', '#7FD3B4', '#C9A23A', '#161616'];

function CapToss({ reduce, onDone }: { reduce: boolean; onDone: () => void }) {
  const pieces = useMemo(() => {
    const n = reduce ? 0 : 70;
    return Array.from({ length: n }, (_, i) => ({
      id: i,
      cap: i % 9 === 0,
      x: rand(0, 100),
      size: rand(6, 12),
      color: CONFETTI[i % CONFETTI.length],
      drift: rand(-120, 120),
      rot: rand(-540, 540),
      dur: rand(2.2, 3.6),
      delay: rand(0, 0.5),
    }));
  }, [reduce]);

  useEffect(() => {
    const t = window.setTimeout(onDone, 4300);
    return () => window.clearTimeout(t);
  }, [onDone]);

  return (
    <>
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          className="absolute top-0"
          style={{ left: `${p.x}%` }}
          initial={{ y: '-10vh', x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: '110vh', x: p.drift, rotate: p.rot, opacity: [1, 1, 0.8] }}
          transition={{ duration: p.dur, delay: p.delay, ease: [0.3, 0.1, 0.6, 1] }}
        >
          {p.cap ? (
            <svg viewBox="36 30 128 60" width={42} height={20}>
              <GradCap />
            </svg>
          ) : (
            <span
              className="block"
              style={{ width: p.size, height: p.size, background: p.color }}
            />
          )}
        </motion.div>
      ))}
      <motion.div
        data-testid="ea-cap-toss"
        className="absolute left-1/2 top-[38%] flex -translate-x-1/2 flex-col items-center"
        initial={{ opacity: 0, scale: 0.6, y: 30 }}
        animate={{ opacity: [0, 1, 1, 0], scale: [0.6, 1.05, 1, 0.95], y: [30, 0, 0, -10] }}
        transition={{ duration: 3.6, times: [0, 0.15, 0.8, 1] }}
      >
        <motion.div
          animate={reduce ? undefined : { rotate: [0, -8, 8, 0] }}
          transition={{ duration: 0.8, repeat: 3 }}
        >
          <PotatoMascot style={{ width: 150, height: 158 }} />
        </motion.div>
        <div className="mt-3 rounded-full bg-[#F3EAD8] px-4 py-1.5 text-base font-semibold text-[#0B2B21] shadow-xl">
          Congratulations, Dr. Potato
        </div>
      </motion.div>
    </>
  );
}

/* ---------------- 3. Peek ---------------- */
function PotatoPeek({ tip, onClose }: { tip: string | null; onClose: () => void }) {
  const photo = useMascotImage();
  return (
    <AnimatePresence>
      {tip && (
        <motion.div
          data-testid="ea-peek"
          className="pointer-events-none fixed bottom-0 right-3 z-[95] flex flex-col items-end gap-1 sm:right-8"
          initial={{ y: '105%' }}
          animate={{ y: '4%' }}
          exit={{ y: '110%', transition: { duration: 0.35, ease: [0.7, 0, 0.84, 0] } }}
          transition={{ type: 'spring', stiffness: 210, damping: 20, mass: 0.9 }}
        >
          <motion.div
            role="status"
            className="pointer-events-auto relative mr-6 max-w-[250px] rounded-2xl border border-fg/10 bg-surface px-4 py-3 text-sm leading-snug text-fg shadow-[0_18px_50px_-20px_rgba(0,0,0,0.45)]"
            initial={{ opacity: 0, y: 8, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ delay: 0.3, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            {tip}
            <span
              aria-hidden
              className="absolute -bottom-[7px] right-14 h-3.5 w-3.5 rotate-45 border-b border-r border-fg/10 bg-surface"
            />
          </motion.div>
          <motion.button
            type="button"
            onClick={onClose}
            aria-label="Hide the potato"
            className="pointer-events-auto cursor-pointer border-0 bg-transparent p-0"
            initial={{ rotate: 6 }}
            animate={{ rotate: [6, -3, 2, 0] }}
            transition={{ duration: 1.1, delay: 0.15, ease: 'easeOut' }}
            style={{ transformOrigin: '50% 100%' }}
          >
            {photo ? (
              <img
                src={photo}
                alt=""
                draggable={false}
                className="block h-auto w-[170px] select-none drop-shadow-[0_14px_22px_rgba(0,0,0,0.35)] sm:w-[200px]"
              />
            ) : (
              <PotatoMascot style={{ width: 170, height: 180, display: 'block' }} />
            )}
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export { POTATO_COLORS };
