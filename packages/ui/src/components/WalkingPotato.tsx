import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../cn';

const KEY = 'imat.potato';
const EVT = 'imat:potato';
const SAYINGS = [
  'موفق باشی! 🍀',
  'هر سؤال رو دو بار بخون.',
  'یه نفس عمیق... تو بلدی!',
  'یکی‌یکی، با حوصله.',
  'آزمون آزمایشی امروز، قبولی فردا!',
  'آب یادت نره! 💧',
  'از اشتباه‌ها بیشتر یاد می‌گیری.',
];

const readOn = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};

/** Setting behind the "Show the walking potato" switch (per browser; never sent to the server). */
export function usePotatoEnabled(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readOn);
  useEffect(() => {
    const h = () => setOn(readOn());
    window.addEventListener(EVT, h);
    return () => window.removeEventListener(EVT, h);
  }, []);
  const set = useCallback((v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? 'on' : 'off');
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new Event(EVT));
  }, []);
  return [on, set];
}

/* All the character's motion lives here: walk cycle, idle breathing, blink, tassel swing, turn and hop. */
const CSS = `
.pc-root{--pc-step:.52s}
.pc-flip{transition:transform .35s cubic-bezier(.5,-0.4,.5,1.4);transform-origin:50% 100%}
.pc-svg{overflow:visible;display:block}
.pc-bob{transform-box:fill-box;transform-origin:50% 100%;animation:pc-breathe 2.6s ease-in-out infinite}
.pc-root[data-walking=true] .pc-bob{animation:pc-bob var(--pc-step) ease-in-out infinite}
.pc-leg{transform-box:fill-box;transform-origin:50% 0}
.pc-root[data-walking=true] .pc-leg-a{animation:pc-legs calc(var(--pc-step)*2) ease-in-out infinite}
.pc-root[data-walking=true] .pc-leg-b{animation:pc-legs calc(var(--pc-step)*2) ease-in-out infinite reverse}
.pc-arm{transform-box:fill-box;transform-origin:50% 8%;animation:pc-wave-idle 2.6s ease-in-out infinite}
.pc-root[data-walking=true] .pc-arm-a{animation:pc-arms calc(var(--pc-step)*2) ease-in-out infinite reverse}
.pc-root[data-walking=true] .pc-arm-b{animation:pc-arms calc(var(--pc-step)*2) ease-in-out infinite}
.pc-root[data-talking=true] .pc-arm-b{animation:pc-wave .4s ease-in-out infinite alternate}
.pc-tassel{transform-box:fill-box;transform-origin:50% 0;animation:pc-tassel 2.6s ease-in-out infinite}
.pc-root[data-walking=true] .pc-tassel{animation:pc-tassel var(--pc-step) ease-in-out infinite alternate}
.pc-cap{transform-box:fill-box;transform-origin:50% 100%}
.pc-root[data-walking=true] .pc-cap{animation:pc-cap calc(var(--pc-step)*2) ease-in-out infinite}
.pc-glint{animation:pc-glint 5s ease-in-out infinite}
.pc-brow{transform-box:fill-box;transform-origin:50% 50%;animation:pc-brow 6s ease-in-out infinite}
.pc-mouth-open{opacity:0}
.pc-root[data-talking=true] .pc-mouth-open{opacity:1;animation:pc-talk .18s ease-in-out infinite alternate}
.pc-root[data-talking=true] .pc-mouth-smile{opacity:0}
.pc-shadow{transform-box:fill-box;transform-origin:50% 50%;animation:pc-shadow-idle 2.6s ease-in-out infinite}
.pc-root[data-walking=true] .pc-shadow{animation:pc-shadow var(--pc-step) ease-in-out infinite}
.pc-hop{animation:pc-hop .7s cubic-bezier(.3,.7,.4,1)}
.pc-hop .pc-shadow{animation:pc-shadow-hop .7s ease}
.pc-bubble{animation:pc-pop .35s cubic-bezier(.2,1.6,.4,1)}
@keyframes pc-bob{0%,100%{transform:translateY(0) scale(1.03,.97)}50%{transform:translateY(-6%) scale(.98,1.02)}}
@keyframes pc-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.015,.985)}}
@keyframes pc-legs{0%,100%{transform:rotate(28deg)}50%{transform:rotate(-28deg)}}
@keyframes pc-arms{0%,100%{transform:rotate(35deg)}50%{transform:rotate(-30deg)}}
@keyframes pc-wave-idle{0%,100%{transform:rotate(4deg)}50%{transform:rotate(-4deg)}}
@keyframes pc-wave{from{transform:rotate(-150deg)}to{transform:rotate(-110deg)}}
@keyframes pc-tassel{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(10deg)}}
@keyframes pc-cap{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
@keyframes pc-glint{0%,80%,100%{transform:translateX(-30px);opacity:0}85%{opacity:.9}95%{transform:translateX(70px);opacity:0}}
@keyframes pc-brow{0%,88%,100%{transform:translateY(0)}92%{transform:translateY(-4px)}96%{transform:translateY(0)}}
@keyframes pc-talk{from{transform:scaleY(.5)}to{transform:scaleY(1.1)}}
@keyframes pc-shadow{0%,100%{transform:scale(1)}50%{transform:scale(.85);opacity:.7}}
@keyframes pc-shadow-idle{0%,100%{transform:scale(1)}50%{transform:scale(1.02)}}
@keyframes pc-shadow-hop{0%,100%{transform:scale(1)}40%{transform:scale(.5);opacity:.4}}
@keyframes pc-hop{0%{transform:translateY(0) scale(1,1)}12%{transform:translateY(0) scale(1.15,.82)}40%{transform:translateY(-38%) scale(.9,1.12) rotate(-6deg)}62%{transform:translateY(0) scale(1.12,.88)}78%{transform:scale(.96,1.04)}100%{transform:translateY(0) scale(1,1)}}
@keyframes pc-pop{from{transform:translate(-50%,8px) scale(.4);opacity:0}to{transform:translate(-50%,0) scale(1);opacity:1}}
@media (prefers-reduced-motion:reduce){.pc-root *{animation:none!important;transition:none!important}}
`;

let cssInjected = false;
function useCss() {
  useEffect(() => {
    if (cssInjected || typeof document === 'undefined') return;
    const s = document.createElement('style');
    s.dataset.potato = '';
    s.textContent = CSS;
    document.head.appendChild(s);
    cssInjected = true;
  }, []);
}

/** The cartoon potato itself: a hand-drawn SVG (cap, tassel, pixel shades, arms, legs). Faces right. */
export function PotatoCharacter({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 150" className={cn('pc-svg h-full w-full', className)} aria-hidden>
      <defs>
        <radialGradient id="pc-skin" cx="40%" cy="35%" r="75%">
          <stop offset="0%" stopColor="#f1c98d" />
          <stop offset="55%" stopColor="#d9a160" />
          <stop offset="100%" stopColor="#a8703a" />
        </radialGradient>
        <linearGradient id="pc-capg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3a3a44" />
          <stop offset="100%" stopColor="#141418" />
        </linearGradient>
        <clipPath id="pc-lens">
          <rect x="62" y="56" width="24" height="12" />
          <rect x="94" y="56" width="24" height="12" />
        </clipPath>
      </defs>

      {/* ground shadow */}
      <ellipse className="pc-shadow" cx="70" cy="145" rx="34" ry="4.5" fill="#000" opacity=".16" />

      {/* legs (behind body) */}
      {[
        ['pc-leg-a', 56],
        ['pc-leg-b', 82],
      ].map(([cls, x]) => (
        <g key={cls as string} className={cn('pc-leg', cls as string)}>
          <rect x={(x as number) - 3.5} y="108" width="7" height="30" rx="3.5" fill="#6b4a2b" />
          <path d={`M${(x as number) - 7} 142 q0 -9 9 -9 h4 q9 0 9 6 q0 3 -3 3 z`} fill="#2a2522" />
          <ellipse cx={(x as number) + 3} cy="136" rx="3" ry="1.4" fill="#fff" opacity=".25" />
        </g>
      ))}

      <g className="pc-bob">
        {/* back arm */}
        <g className="pc-arm pc-arm-a">
          <path
            d="M30 84 q-10 12 -8 26"
            stroke="#6b4a2b"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="22" cy="111" r="5.5" fill="#f5f0e8" stroke="#6b4a2b" strokeWidth="1.5" />
        </g>

        {/* body */}
        <path
          d="M70 30 C104 28 128 48 127 80 C126 110 104 122 72 121 C38 120 14 106 15 78 C16 50 38 32 70 30 Z"
          fill="url(#pc-skin)"
          stroke="#7a4f27"
          strokeWidth="2.5"
        />
        {/* highlight + spots */}
        <ellipse
          cx="45"
          cy="54"
          rx="13"
          ry="7"
          fill="#fff"
          opacity=".22"
          transform="rotate(-25 45 54)"
        />
        {[
          [36, 88, 2.2],
          [48, 100, 1.6],
          [92, 104, 2],
          [110, 90, 1.7],
          [28, 70, 1.5],
          [104, 46, 1.6],
          [62, 108, 1.4],
          [118, 74, 1.3],
        ].map(([cx, cy, r], i) => (
          <ellipse key={i} cx={cx} cy={cy} rx={r! * 1.3} ry={r} fill="#8a5a2c" opacity=".55" />
        ))}
        <path d="M112 100 q4 -2 5 2" stroke="#7a4f27" strokeWidth="1.6" fill="none" opacity=".6" />

        {/* cheeks */}
        <ellipse cx="72" cy="84" rx="7" ry="4" fill="#ff8a7a" opacity=".45" />
        <ellipse cx="118" cy="82" rx="5" ry="3.5" fill="#ff8a7a" opacity=".45" />

        {/* eyebrows */}
        <g className="pc-brow" stroke="#4a3018" strokeWidth="3" strokeLinecap="round">
          <path d="M66 49 q9 -5 18 -1" fill="none" />
          <path d="M97 48 q9 -4 17 1" fill="none" />
        </g>

        {/* pixel shades */}
        <g fill="#111">
          <rect x="54" y="56" width="68" height="4" />
          <rect x="62" y="56" width="24" height="8" />
          <rect x="94" y="56" width="24" height="8" />
          <rect x="66" y="64" width="16" height="4" />
          <rect x="98" y="64" width="16" height="4" />
          <rect x="70" y="68" width="8" height="2" />
          <rect x="102" y="68" width="8" height="2" />
          <rect x="86" y="58" width="8" height="2" />
        </g>
        <g fill="#fff">
          <rect x="66" y="60" width="4" height="2" />
          <rect x="70" y="62" width="4" height="2" />
          <rect x="98" y="60" width="4" height="2" />
          <rect x="102" y="62" width="4" height="2" />
        </g>
        <g clipPath="url(#pc-lens)">
          <rect
            className="pc-glint"
            x="50"
            y="50"
            width="6"
            height="26"
            fill="#fff"
            opacity="0"
            transform="skewX(-20)"
          />
        </g>

        {/* mouth */}
        <path
          className="pc-mouth-smile"
          d="M86 84 q9 9 19 0"
          stroke="#4a3018"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
        <g className="pc-mouth-open" style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }}>
          <path d="M86 83 q9.5 14 19 0 z" fill="#5a2318" stroke="#4a3018" strokeWidth="2" />
          <ellipse cx="95.5" cy="89" rx="4" ry="2" fill="#ff7a7a" />
        </g>

        {/* graduation cap */}
        <g className="pc-cap">
          <path d="M44 34 q26 -10 54 0 v8 q-27 -8 -54 0 z" fill="url(#pc-capg)" />
          <path
            d="M18 24 L72 6 L126 24 L72 40 Z"
            fill="#1f1f25"
            stroke="#0a0a0d"
            strokeWidth="1.5"
          />
          <path
            d="M22 24 L72 9 L122 24"
            stroke="#4a4a55"
            strokeWidth="1.2"
            fill="none"
            opacity=".6"
          />
          <circle cx="72" cy="23" r="3" fill="#0a0a0d" />
          <path d="M72 23 L30 30" stroke="#d4a017" strokeWidth="1.6" />
          <g className="pc-tassel">
            <line x1="30" y1="30" x2="30" y2="46" stroke="#d4a017" strokeWidth="1.6" />
            <rect x="27.5" y="44" width="5" height="4" rx="1" fill="#b8860b" />
            <path d="M27 48 h6 l1.5 14 h-9 z" fill="#e0b020" />
          </g>
        </g>

        {/* front arm */}
        <g className="pc-arm pc-arm-b">
          <path
            d="M112 86 q12 10 12 24"
            stroke="#6b4a2b"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="124" cy="111" r="5.5" fill="#f5f0e8" stroke="#6b4a2b" strokeWidth="1.5" />
        </g>
      </g>
    </svg>
  );
}

/**
 * The institute's cartoon potato, on legs. It strolls along the bottom edge of the page with a proper walk
 * cycle (bobbing, swinging arms and legs, swaying tassel), stops to breathe, turns around smoothly at the
 * edges, and hops and talks when clicked. It never blocks the page, stands still for reduced-motion users,
 * and can be switched off in the profile.
 */
export function WalkingPotato({
  size = 88,
  bottomClass = 'bottom-0',
}: {
  size?: number;
  /** Kept for compatibility; the character is now drawn in SVG. */
  src?: string;
  /** Where the feet stand; raise it above a bottom navigation bar. */
  bottomClass?: string;
}) {
  useCss();
  const [on] = usePotatoEnabled();
  const [walking, setWalking] = useState(false);
  const [dir, setDir] = useState<1 | -1>(1);
  const [hop, setHop] = useState(0);
  const [saying, setSaying] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const x = useRef(0);
  const still = useRef(false);
  const turning = useRef(0);
  const talk = useRef<number | undefined>(undefined);
  const height = Math.round(size * (150 / 140));

  const calm =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!on) return;
    const place = () => {
      if (box.current) box.current.style.transform = `translate3d(${x.current}px,0,0)`;
    };
    const w = () => Math.max(0, window.innerWidth - size - 8);
    if (calm) {
      x.current = w();
      place();
      return;
    }
    x.current = Math.random() * w();
    place();

    let d: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    let mode: 'walk' | 'idle' = 'idle';
    let until = performance.now() + 900;
    let last = performance.now();
    let raf = 0;
    const speed = size * 0.6; // px per second — matched to the step length so the feet don't slide

    const go = (m: 'walk' | 'idle', ms: number) => {
      mode = m;
      until = performance.now() + ms;
      setWalking(m === 'walk');
    };
    const turn = (now: number) => {
      d = d === 1 ? -1 : 1;
      setDir(d);
      turning.current = now + 380; // pause while the turn animation plays
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (document.hidden || still.current || now < turning.current) return;
      if (mode === 'walk') {
        x.current += d * speed * dt;
        if (x.current <= 0 || x.current >= w()) {
          x.current = Math.min(Math.max(0, x.current), w());
          turn(now);
        }
        place();
        if (now > until) go('idle', 1800 + Math.random() * 3500);
      } else if (now > until) {
        if (Math.random() < 0.35) turn(now);
        go('walk', 5000 + Math.random() * 9000);
      }
    };
    setDir(d);
    raf = requestAnimationFrame(tick);
    const onResize = () => {
      x.current = Math.min(x.current, w());
      place();
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [on, calm, size]);

  useEffect(() => () => window.clearTimeout(talk.current), []);

  const poke = useCallback(() => {
    still.current = true;
    setWalking(false);
    setHop((n) => n + 1);
    setSaying(SAYINGS[Math.floor(Math.random() * SAYINGS.length)]!);
    window.clearTimeout(talk.current);
    talk.current = window.setTimeout(() => {
      setSaying(null);
      still.current = false;
    }, 2800);
  }, []);

  // Clicking the potato makes it hop and talk — but never steals a click from a control underneath it.
  useEffect(() => {
    if (!on) return;
    const onClick = (e: MouseEvent) => {
      const r = box.current?.getBoundingClientRect();
      if (
        !r ||
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        return;
      const t = e.target as Element | null;
      if (
        t?.closest(
          'a,button,input,select,textarea,label,summary,[role=button],[contenteditable=true]',
        )
      )
        return;
      poke();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [on, poke]);

  if (!on) return null;

  return (
    <div
      ref={box}
      aria-hidden
      className={cn('pc-root pointer-events-none fixed left-0 z-30 print:hidden', bottomClass)}
      style={{ width: size, height, ['--pc-step' as string]: '0.42s' }}
      data-testid="walking-potato"
      data-walking={walking}
      data-talking={saying !== null}
    >
      {saying ? (
        <div
          data-testid="potato-saying"
          dir="auto"
          className="pc-bubble absolute -top-10 left-1/2 w-max max-w-[210px] rounded-2xl border-2 border-ink bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-pop"
          style={{ transform: 'translateX(-50%)' }}
        >
          {saying}
          <span className="absolute -bottom-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b-2 border-r-2 border-ink bg-white" />
        </div>
      ) : null}
      <div
        className="pc-flip h-full w-full"
        style={{ transform: `scaleX(${dir})` }}
        data-testid="potato-poke"
      >
        <div
          key={hop}
          className={cn('h-full w-full', hop > 0 && 'pc-hop')}
          style={{ transformOrigin: '50% 100%' }}
        >
          <PotatoCharacter />
        </div>
      </div>
    </div>
  );
}
