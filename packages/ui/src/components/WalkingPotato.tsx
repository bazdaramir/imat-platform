import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../cn';

const KEY = 'imat.potato';
const EVT = 'imat:potato';
const SAYINGS = [
  'Good luck!',
  'Read every question twice.',
  'Deep breath. You know this.',
  'One question at a time.',
  'Mock today, real exam tomorrow.',
  'Hydrate!',
  'Wrong answers teach the most.',
  'Looking sharp, future doctor.',
];
const HINTS = ['Psst... drink some water.', 'Keep going!', 'You got this.', 'Snack break soon?'];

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

export type PotatoAction = 'idle' | 'walk' | 'turn' | 'jump' | 'dance' | 'wave' | 'sleep';

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const approach = (cur: number, to: number, rate: number, dt: number) =>
  cur + (to - cur) * (1 - Math.exp(-rate * dt));

/** A damped spring: gives the tassel, cap and body their follow-through. */
class Spring {
  x = 0;
  v = 0;
  step(dt: number, target: number, k: number, c: number) {
    const a = k * (target - this.x) - c * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
}

/**
 * The cartoon potato as a rigged SVG. Every part is a named group (`data-p`) that the animation loop in
 * `WalkingPotato` rotates / scales directly each frame, so no React re-render happens while it moves.
 * Drawn facing right; ground line at y = 149.
 */
export function PotatoRig({ svgRef }: { svgRef?: React.Ref<SVGSVGElement> }) {
  const leg = (hx: number, p: 'A' | 'B') => (
    <g data-p={`leg${p}`}>
      <rect x={hx - 3.6} y="108" width="7.2" height="19" rx="3.6" fill="#6b4a2b" />
      <g data-p={`knee${p}`}>
        <rect x={hx - 3.2} y="124" width="6.4" height="18" rx="3.2" fill="#6b4a2b" />
        <path
          d={`M${hx - 6} 142 q0 -5 7 -5 h4 q10 0 10 6.5 q0 5.5 -4 5.5 h-13 q-4 0 -4 -4 z`}
          fill="#27221f"
        />
        <path d={`M${hx - 5} 147 h18`} stroke="#f2ece2" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </g>
  );
  const arm = (sx: number, ex: number, p: 'A' | 'B') => (
    <g data-p={`arm${p}`}>
      <path d={`M${sx} 86 L${ex} 99`} stroke="#6b4a2b" strokeWidth="5.6" strokeLinecap="round" />
      <g data-p={`elbow${p}`}>
        <path d={`M${ex} 99 L${ex} 110`} stroke="#6b4a2b" strokeWidth="5.6" strokeLinecap="round" />
        <circle cx={ex} cy="112" r="5.6" fill="#f7f2ea" stroke="#6b4a2b" strokeWidth="1.6" />
      </g>
    </g>
  );
  return (
    <svg
      ref={svgRef}
      viewBox="0 0 140 160"
      className="block h-full w-full overflow-visible"
      aria-hidden
    >
      <defs>
        <radialGradient id="pt-skin" cx="38%" cy="32%" r="80%">
          <stop offset="0%" stopColor="#f4d29b" />
          <stop offset="55%" stopColor="#d9a160" />
          <stop offset="100%" stopColor="#a56d38" />
        </radialGradient>
        <linearGradient id="pt-cap" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b3b46" />
          <stop offset="100%" stopColor="#15151a" />
        </linearGradient>
        <clipPath id="pt-lens">
          <rect x="62" y="56" width="24" height="12" />
          <rect x="94" y="56" width="24" height="12" />
        </clipPath>
      </defs>

      <ellipse data-p="shadow" cx="70" cy="149.5" rx="34" ry="4.5" fill="#000" opacity=".16" />
      <g data-p="dust" opacity="0" fill="#d8cfc2">
        <circle cx="40" cy="146" r="4" />
        <circle cx="100" cy="146" r="4" />
        <circle cx="70" cy="148" r="3" />
      </g>

      <g data-p="rig">
        <g data-p="legs">
          {leg(56, 'A')}
          {leg(84, 'B')}
        </g>

        <g data-p="body">
          {arm(28, 22, 'A')}
          <path
            d="M70 30 C104 28 128 48 127 80 C126 110 104 122 72 121 C38 120 14 106 15 78 C16 50 38 32 70 30 Z"
            fill="url(#pt-skin)"
            stroke="#7a4f27"
            strokeWidth="2.5"
          />
          <ellipse
            cx="45"
            cy="54"
            rx="13"
            ry="7"
            fill="#fff"
            opacity=".24"
            transform="rotate(-25 45 54)"
          />
          <g fill="#8a5a2c" opacity=".55">
            <ellipse cx="36" cy="88" rx="2.9" ry="2.2" />
            <ellipse cx="48" cy="100" rx="2.1" ry="1.6" />
            <ellipse cx="92" cy="104" rx="2.6" ry="2" />
            <ellipse cx="110" cy="90" rx="2.2" ry="1.7" />
            <ellipse cx="28" cy="70" rx="2" ry="1.5" />
            <ellipse cx="104" cy="46" rx="2.1" ry="1.6" />
            <ellipse cx="62" cy="108" rx="1.8" ry="1.4" />
          </g>
          <ellipse cx="72" cy="85" rx="7" ry="4" fill="#ff8a7a" opacity=".45" />
          <ellipse cx="118" cy="83" rx="5" ry="3.5" fill="#ff8a7a" opacity=".45" />

          <g data-p="brow" stroke="#4a3018" strokeWidth="3" strokeLinecap="round" fill="none">
            <path d="M66 49 q9 -5 18 -1" />
            <path d="M97 48 q9 -4 17 1" />
          </g>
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
          <g clipPath="url(#pt-lens)">
            <rect
              data-p="glint"
              x="40"
              y="50"
              width="6"
              height="26"
              fill="#fff"
              opacity="0"
              transform="skewX(-20)"
            />
          </g>

          <path
            data-p="mSmile"
            d="M86 85 q9 9 19 0"
            stroke="#4a3018"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <path
            data-p="mFlat"
            d="M89 88 h13"
            stroke="#4a3018"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
            display="none"
          />
          <ellipse
            data-p="mOoh"
            cx="95.5"
            cy="89"
            rx="3.4"
            ry="4.4"
            fill="#5a2318"
            stroke="#4a3018"
            strokeWidth="2"
            display="none"
          />
          <g data-p="mOpen" display="none">
            <path
              d="M86 84 q9.5 14 19 0 z"
              fill="#5a2318"
              stroke="#4a3018"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <ellipse cx="95.5" cy="91" rx="4" ry="2" fill="#ff7a7a" />
          </g>

          <g data-p="cap">
            <path d="M44 34 q26 -10 54 0 v8 q-27 -8 -54 0 z" fill="url(#pt-cap)" />
            <path
              d="M18 24 L72 6 L126 24 L72 40 Z"
              fill="#1f1f25"
              stroke="#0a0a0d"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M22 24 L72 9 L122 24"
              stroke="#555563"
              strokeWidth="1.2"
              fill="none"
              opacity=".6"
            />
            <circle cx="72" cy="23" r="3" fill="#0a0a0d" />
            <path d="M72 23 L30 30" stroke="#d4a017" strokeWidth="1.6" />
            <g data-p="tassel">
              <line x1="30" y1="30" x2="30" y2="46" stroke="#d4a017" strokeWidth="1.6" />
              <rect x="27.5" y="44" width="5" height="4" rx="1" fill="#b8860b" />
              <path d="M27 48 h6 l1.5 14 h-9 z" fill="#e0b020" />
            </g>
          </g>

          {arm(113, 119, 'B')}
        </g>
      </g>

      <g
        data-p="zzz"
        fill="#5b5b72"
        fontFamily="system-ui, sans-serif"
        fontWeight="700"
        opacity="0"
      >
        <text data-p="z0" x="0" y="0">
          z
        </text>
        <text data-p="z1" x="0" y="0">
          z
        </text>
        <text data-p="z2" x="0" y="0">
          Z
        </text>
      </g>
    </svg>
  );
}

/**
 * The institute's cartoon potato. It is animated with a small procedural rig rather than canned keyframes:
 * the walk cycle is driven by the distance travelled (so the feet never slide), the body squashes and
 * stretches, the tassel and cap swing on springs, and it picks its own actions — stroll, stop and breathe,
 * wave, dance, hop, turn around with a hop at the page edges, or sit down and doze off. Click it and it jumps
 * and says something. It never blocks the page (only the potato itself takes clicks), stands still for people
 * who prefer reduced motion, and can be switched off in the profile.
 */
export function WalkingPotato({
  size = 88,
  bottomClass = 'bottom-0',
  demo,
}: {
  size?: number;
  /** Kept for compatibility with the old image-based potato; unused. */
  src?: string;
  /** Where the feet stand; raise it above a bottom navigation bar. */
  bottomClass?: string;
  /** Lock the potato into one action (previews and tests). */
  demo?: PotatoAction;
}) {
  const [on] = usePotatoEnabled();
  const [saying, setSaying] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const flip = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const ctl = useRef<{ poke: () => void } | null>(null);
  const sayTimer = useRef<number | undefined>(undefined);
  const talkUntil = useRef(0);
  const height = Math.round(size * (160 / 140));

  const say = useCallback((text: string, ms = 2800) => {
    setSaying(text);
    talkUntil.current = performance.now() + ms;
    window.clearTimeout(sayTimer.current);
    sayTimer.current = window.setTimeout(() => setSaying(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(sayTimer.current), []);

  useEffect(() => {
    const root = box.current;
    const el = svg.current;
    const flipEl = flip.current;
    if (!on || !root || !el || !flipEl) return;
    const part = (n: string) => el.querySelector(`[data-p="${n}"]`) as SVGElement;
    const P = {
      rig: part('rig'),
      legs: part('legs'),
      legA: part('legA'),
      legB: part('legB'),
      kneeA: part('kneeA'),
      kneeB: part('kneeB'),
      body: part('body'),
      armA: part('armA'),
      armB: part('armB'),
      elbowA: part('elbowA'),
      elbowB: part('elbowB'),
      cap: part('cap'),
      tassel: part('tassel'),
      shadow: part('shadow'),
      dust: part('dust'),
      zzz: part('zzz'),
      z0: part('z0'),
      z1: part('z1'),
      z2: part('z2'),
      brow: part('brow'),
      glint: part('glint'),
      mSmile: part('mSmile'),
      mFlat: part('mFlat'),
      mOoh: part('mOoh'),
      mOpen: part('mOpen'),
    };
    const tf = (e: SVGElement, v: string) => e.setAttribute('transform', v);
    const show = (e: SVGElement, v: boolean) => e.setAttribute('display', v ? 'inline' : 'none');

    const calm =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scale = size / 140;
    const W = () => Math.max(0, window.innerWidth - size - 8);
    const cycleLen = 76 * scale; // px travelled per full stride cycle (two steps)
    const maxSpeed = 1.5 * cycleLen; // px/s

    // ---- state ----
    let x = Math.random() * W();
    let face: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    let faceVis: number = face;
    let turnFrom: 1 | -1 = face;
    let speed = 0;
    let targetSpeed = 0;
    let phase = Math.random() * TAU;
    let t = 0;
    let action: PotatoAction = 'idle';
    let aT = 0;
    let aDur = 1;
    let jp: 'crouch' | 'air' | 'land' = 'crouch';
    let jumpY = 0;
    let jumpV = 0;
    let dustT = 9;
    let cheerUntil = 0;
    let idles = 0;
    const sm = { walk: 0, sit: 0, dance: 0, wave: 0, cheer: 0 };
    const squash = new Spring();
    const tassel = new Spring();
    const capS = new Spring();
    const bounce = new Spring();
    let prevSpeed = 0;

    const pick = (): PotatoAction => {
      if (demo) return demo;
      if (performance.now() < talkUntil.current) return 'wave';
      const r = Math.random();
      if (action === 'walk')
        return r < 0.2 ? 'dance' : r < 0.4 ? 'wave' : r < 0.55 ? 'jump' : 'idle';
      if (action === 'idle' || action === 'wave' || action === 'dance') {
        if (r < 0.58) return 'walk';
        if (r < 0.68) return 'wave';
        if (r < 0.77) return 'dance';
        if (r < 0.87) return 'jump';
        return idles >= 2 ? 'sleep' : 'walk';
      }
      return Math.random() < 0.7 ? 'walk' : 'idle';
    };
    const begin = (a: PotatoAction) => {
      action = a;
      aT = 0;
      idles = a === 'idle' ? idles + 1 : a === 'sleep' ? 0 : idles;
      switch (a) {
        case 'idle':
          aDur = 1.4 + Math.random() * 2.6;
          if (!demo && Math.random() < 0.1)
            say(HINTS[Math.floor(Math.random() * HINTS.length)]!, 2400);
          break;
        case 'walk':
          aDur = 4 + Math.random() * 8;
          if (!demo && Math.random() < 0.25) {
            begin('turn');
            return;
          }
          break;
        case 'turn':
          aDur = 0.46;
          turnFrom = face;
          break;
        case 'jump':
          jp = 'crouch';
          aDur = 99;
          break;
        case 'dance':
          aDur = 3;
          break;
        case 'wave':
          aDur = 2;
          break;
        case 'sleep':
          aDur = 6 + Math.random() * 4;
          break;
      }
    };
    const launch = () => {
      jp = 'air';
      jumpV = Math.sqrt(2 * 2200 * size * 0.5);
      squash.x = -0.2;
      squash.v = 0;
    };

    ctl.current = {
      poke: () => {
        if (action === 'jump' || action === 'turn') return;
        if (action === 'sleep') cheerUntil = t + 0.7;
        begin('jump');
      },
    };

    const apply = () => {
      const w = sm.walk;
      const dn = sm.dance;
      const sit = sm.sit;
      const wv = sm.wave;
      const ch = sm.cheer;
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      const beat = Math.sin(TAU * 2 * t);
      const idleAmt = 1 - clamp(w + dn + sit, 0, 1);
      const breathe = Math.sin(t * (sit > 0.5 ? 1.3 : 2.4));

      // legs
      const hipA = -30 * w * s - 18 * dn * beat - 88 * sit - 22 * ch;
      const hipB = 30 * w * s + 18 * dn * beat - 84 * sit - 22 * ch;
      const kA =
        40 * w * Math.max(0, c) + 26 * dn * Math.max(0, Math.cos(TAU * 2 * t)) + 12 * sit + 36 * ch;
      const kB =
        40 * w * Math.max(0, -c) +
        26 * dn * Math.max(0, -Math.cos(TAU * 2 * t)) +
        8 * sit +
        36 * ch;
      tf(P.legA, `rotate(${hipA.toFixed(2)} 56 110)`);
      tf(P.legB, `rotate(${hipB.toFixed(2)} 84 110)`);
      tf(P.kneeA, `rotate(${kA.toFixed(2)} 56 124)`);
      tf(P.kneeB, `rotate(${kB.toFixed(2)} 84 124)`);
      tf(P.legs, `translate(0 ${(sit * 33).toFixed(2)})`);

      // body
      const stepBob = 3.4 * w * (0.5 + 0.5 * Math.cos(2 * phase));
      const danceBob = 5 * dn * Math.abs(beat);
      const by = -stepBob - danceBob + sit * 22 + bounce.x;
      const sq = squash.x;
      const sy = 1 - sq - 0.13 * sit + 0.014 * breathe * idleAmt + 0.02 * breathe * sit;
      const sxs = 1 + sq * 0.75 - 0.02 * breathe * idleAmt;
      const lean =
        5 * w +
        2.2 * w * s +
        7 * dn * Math.sin(TAU * t) +
        2.4 * idleAmt * Math.sin(t * 0.9) +
        6 * sit;
      tf(
        P.body,
        `translate(0 ${by.toFixed(2)}) rotate(${lean.toFixed(2)} 70 120) translate(70 120) scale(${sxs.toFixed(3)} ${sy.toFixed(3)}) translate(-70 -120)`,
      );
      tf(P.rig, `translate(0 ${(-jumpY / scale).toFixed(2)})`);

      // arms
      const sway = Math.sin(t * 2.4) * 3.5 * idleAmt;
      const armA = 32 * w * s + (95 + 35 * beat) * dn + 150 * ch * 0.9 + sway - 25 * sit;
      const armB =
        -32 * w * s -
        (95 - 35 * beat) * dn -
        150 * ch -
        (140 + 10 * Math.sin(t * 6)) * wv -
        sway -
        25 * sit;
      const elA = -26 * w * Math.max(0, -s) - 6 - 12 * dn;
      const elB = -26 * w * Math.max(0, s) - 6 - 12 * dn - 28 * wv * Math.sin(t * 11) - 10 * wv;
      tf(P.armA, `rotate(${armA.toFixed(2)} 28 86)`);
      tf(P.armB, `rotate(${armB.toFixed(2)} 113 86)`);
      tf(P.elbowA, `rotate(${elA.toFixed(2)} 22 99)`);
      tf(P.elbowB, `rotate(${elB.toFixed(2)} 119 99)`);

      // cap + tassel
      tf(P.tassel, `rotate(${tassel.x.toFixed(2)} 30 30)`);
      tf(P.cap, `rotate(${capS.x.toFixed(2)} 72 38)`);

      // eyebrows twitch behind the shades now and then
      const bz = (t % 6) / 6;
      tf(P.brow, `translate(0 ${bz > 0.9 && bz < 0.96 ? -3 : 0})`);
      // shine across the lenses
      const gu = (t % 5) / 5;
      const gOn = gu > 0.62 && gu < 0.8;
      P.glint.setAttribute('opacity', gOn ? '0.85' : '0');
      P.glint.setAttribute('x', String(40 + ((gu - 0.62) / 0.18) * 90));

      // mouth
      const talking = performance.now() < talkUntil.current;
      const happy = dn > 0.5 || ch > 0.5;
      const ooh = sq > 0.17 || (action === 'turn' && false);
      const sleeping = sit > 0.8;
      const open = (talking || happy) && !sleeping && !ooh;
      show(P.mSmile, !open && !ooh && !sleeping);
      show(P.mFlat, sleeping);
      show(P.mOoh, ooh && !sleeping);
      show(P.mOpen, open);
      if (open) {
        const a = talking ? 0.35 + 0.65 * Math.abs(Math.sin(t * 16)) : 1;
        tf(P.mOpen, `translate(95.5 84) scale(1 ${a.toFixed(2)}) translate(-95.5 -84)`);
      }

      // zzz
      P.zzz.setAttribute('opacity', sit > 0.8 ? '1' : '0');
      if (sit > 0.8) {
        [P.z0, P.z1, P.z2].forEach((z, i) => {
          const u = (t * 0.45 + i * 0.34) % 1;
          z.setAttribute('x', String(108 + u * 14 + i * 2));
          z.setAttribute('y', String(34 - u * 28));
          z.setAttribute('font-size', String(7 + u * 9));
          z.setAttribute('opacity', String(Math.sin(Math.PI * u)));
        });
      }

      // ground shadow + landing dust
      const hgt = clamp(jumpY / (size * 0.6), 0, 1);
      tf(
        P.shadow,
        `translate(70 149.5) scale(${(1 - 0.45 * hgt).toFixed(3)} 1) translate(-70 -149.5)`,
      );
      P.shadow.setAttribute('opacity', String(0.16 * (1 - 0.5 * hgt)));
      if (dustT < 0.55) {
        const u = dustT / 0.55;
        P.dust.setAttribute('opacity', String((1 - u) * 0.8));
        tf(
          P.dust,
          `translate(70 148) scale(${(1 + u * 1.4).toFixed(2)} ${(1 + u * 0.6).toFixed(2)}) translate(-70 -148)`,
        );
      } else P.dust.setAttribute('opacity', '0');

      flipEl.style.transform = `scaleX(${faceVis.toFixed(3)})`;
      root.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
      root.dataset.walking = String(action === 'walk' && speed > 4);
      root.dataset.action = action;
    };

    if (calm) {
      x = W();
      apply();
      return () => {
        ctl.current = null;
      };
    }

    begin(demo ?? 'idle');
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      t += dt;
      aT += dt;

      // ---- action logic ----
      switch (action) {
        case 'idle':
        case 'wave':
        case 'dance':
          targetSpeed = 0;
          if (aT > aDur) begin(pick());
          break;
        case 'walk':
          targetSpeed = maxSpeed * (0.8 + 0.25 * Math.sin(t * 0.7));
          if (aT > aDur) begin(pick());
          else if ((x <= 0 && face < 0) || (x >= W() && face > 0)) begin('turn');
          break;
        case 'turn': {
          targetSpeed = 0;
          const k = clamp(aT / aDur, 0, 1);
          faceVis = turnFrom * Math.cos(Math.PI * k);
          jumpY = Math.sin(Math.PI * k) * size * 0.09;
          if (k >= 1) {
            face = (turnFrom === 1 ? -1 : 1) as 1 | -1;
            faceVis = face;
            jumpY = 0;
            squash.x = 0.12;
            begin(demo ?? (Math.random() < 0.85 ? 'walk' : 'idle'));
          }
          break;
        }
        case 'jump':
          targetSpeed = jp === 'air' ? maxSpeed * 0.55 : 0;
          if (jp === 'crouch') {
            if (aT > 0.17) launch();
          } else if (jp === 'air') {
            jumpV -= 2200 * dt;
            jumpY += jumpV * dt;
            if (jumpY <= 0) {
              jumpY = 0;
              jp = 'land';
              aT = 0;
              squash.x = 0.3;
              squash.v = 0;
              dustT = 0;
            }
            if ((x <= 0 && face < 0) || (x >= W() && face > 0)) targetSpeed = 0;
          } else if (aT > 0.3) begin(demo ?? (Math.random() < 0.5 ? 'idle' : 'walk'));
          break;
        case 'sleep':
          targetSpeed = 0;
          if (aT > aDur) {
            cheerUntil = t + 0.7;
            begin(demo === 'sleep' ? 'sleep' : 'idle');
          }
          break;
      }

      // ---- motion ----
      speed = approach(speed, targetSpeed, action === 'jump' ? 6 : 4, dt);
      if (speed < 0.5 && targetSpeed === 0) speed = 0;
      x = clamp(x + face * speed * dt, 0, W());
      phase += (TAU * speed * dt) / cycleLen;
      const ax = ((speed - prevSpeed) / Math.max(dt, 1e-3)) * face;
      prevSpeed = speed;

      // ---- blends ----
      const crouching = action === 'jump' && jp === 'crouch';
      sm.walk = approach(sm.walk, clamp(speed / maxSpeed, 0, 1), 9, dt);
      sm.sit = approach(sm.sit, action === 'sleep' && aT < aDur - 0.4 ? 1 : 0, 4.5, dt);
      sm.dance = approach(sm.dance, action === 'dance' ? 1 : 0, 7, dt);
      sm.wave = approach(sm.wave, action === 'wave' ? 1 : 0, 8, dt);
      sm.cheer = approach(
        sm.cheer,
        (action === 'jump' && jp === 'air') || t < cheerUntil ? 1 : 0,
        12,
        dt,
      );
      dustT += dt;

      // ---- springs ----
      const air = action === 'jump' && jp === 'air' ? -0.1 * clamp(jumpV / 500, -1, 1) : 0;
      squash.step(dt, crouching ? 0.24 : air, 320, 18);
      bounce.step(dt, 0, 200, 12);
      tassel.step(
        dt,
        clamp(ax * 0.012 + 9 * sm.walk * Math.sin(2 * phase) - jumpV * 0.012, -40, 40) +
          5 * Math.sin(t * 2.2),
        170,
        4.5,
      );
      capS.step(
        dt,
        clamp(ax * 0.004 + 1.2 * sm.walk * Math.sin(2 * phase + 1) - jumpV * 0.004, -7, 7),
        140,
        7,
      );

      apply();
    };
    raf = requestAnimationFrame(tick);
    const onResize = () => {
      x = Math.min(x, W());
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      ctl.current = null;
    };
  }, [on, size, demo, say]);

  // Clicking the potato makes it jump and talk — but never steals a click from a control underneath it.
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
      say(SAYINGS[Math.floor(Math.random() * SAYINGS.length)]!);
      ctl.current?.poke();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [on, say]);

  if (!on) return null;

  return (
    <div
      ref={box}
      aria-hidden
      className={cn('pointer-events-none fixed left-0 z-30 print:hidden', bottomClass)}
      style={{ width: size, height }}
      data-testid="walking-potato"
      data-walking="false"
      data-action="idle"
    >
      {saying ? (
        <div
          data-testid="potato-saying"
          className="pop-bubble absolute -top-9 left-1/2 w-max max-w-[200px] -translate-x-1/2 rounded-xl bg-ink px-3 py-1.5 text-xs font-medium text-white shadow-pop"
        >
          {saying}
          <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-ink" />
        </div>
      ) : null}
      <div ref={flip} className="h-full w-full select-none" data-testid="potato-poke">
        <PotatoRig svgRef={svg} />
      </div>
    </div>
  );
}
