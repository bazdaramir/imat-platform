import {
  motion,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { useEffect, type ReactNode } from 'react';
import { PixelGlasses, GradCap, POTATO_COLORS, PhotoBody, useMascotImage } from '@imat/ui';

/**
 * "Study island" — original, code-drawn, layered hero background.
 * 5 parallax layers (sky · far clouds · mid clouds · island · near clouds) react to scroll and pointer.
 * Details that move: drifting volumetric clouds, light rays, twinkling stars, a shooting star, birds,
 * a waterfall, fireflies, the laptop glow, steam from a mug, formulas rising from the screen.
 * Pure SVG + CSS/Framer transforms — no images except the optional mascot photo. Reduced motion → still.
 */

const VB = '0 0 1600 900';

type Puff = [number, number, number];
const CLOUD_A: Puff[] = [
  [0, 0, 70],
  [80, -30, 90],
  [180, -10, 80],
  [260, 20, 60],
  [120, 30, 70],
  [-60, 30, 50],
  [320, 40, 45],
];
const CLOUD_B: Puff[] = [
  [0, 0, 55],
  [70, -35, 75],
  [150, -15, 65],
  [210, 15, 50],
  [90, 25, 60],
  [-45, 20, 40],
];
const CLOUD_C: Puff[] = [
  [0, 0, 40],
  [55, -25, 58],
  [120, -5, 50],
  [175, 18, 38],
  [70, 22, 44],
];

/** Volumetric cloud: a dark base + each puff lit by a radial gradient (light from the low sun on the right). */
function Cloud({
  puffs,
  x,
  y,
  s = 1,
  lit = 'ea-cloud-lit',
  base = 'var(--cl-base)',
  opacity = 1,
}: {
  puffs: Puff[];
  x: number;
  y: number;
  s?: number;
  lit?: string;
  base?: string;
  opacity?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity}>
      {puffs.map(([cx, cy, r], i) => (
        <circle
          key={`b${i}`}
          cx={cx - r * 0.06}
          cy={cy + r * 0.14}
          r={r}
          style={{ fill: base }}
          opacity={0.75}
        />
      ))}
      {puffs.map(([cx, cy, r], i) => (
        <circle key={`f${i}`} cx={cx} cy={cy} r={r * 0.96} fill={`url(#${lit})`} />
      ))}
    </g>
  );
}

function Layer({
  children,
  x,
  y,
  className = '',
  style,
}: {
  children: ReactNode;
  x: MotionValue<number>;
  y: MotionValue<number>;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <motion.svg
      viewBox={VB}
      preserveAspectRatio="xMidYMid slice"
      className={`absolute inset-[-4%] h-[108%] w-[108%] ${className}`}
      style={{ x, y, ...style }}
      aria-hidden
    >
      {children}
    </motion.svg>
  );
}

function Grass({ x, y, h = 18, c = '#2F4A1E' }: { x: number; y: number; h?: number; c?: string }) {
  return (
    <path
      d={`M${x - 10},${y} Q${x - 8},${y - h * 0.7} ${x - 4},${y - h} Q${x - 2},${y - h * 0.4} ${x},${y - h * 1.1} Q${x + 3},${y - h * 0.5} ${x + 6},${y - h * 0.9} Q${x + 8},${y - h * 0.3} ${x + 11},${y} Z`}
      fill={c}
    />
  );
}

function Flower({ x, y, c }: { x: number; y: number; c: string }) {
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y - 12} stroke="#3E5A22" strokeWidth={1.5} />
      <circle cx={x} cy={y - 13} r={3} fill={c} />
    </g>
  );
}

function Student() {
  const photo = useMascotImage();
  return (
    <g>
      <ellipse cx={10} cy={58} rx={95} ry={13} fill="#1E2A12" opacity={0.45} />
      <ellipse cx={70} cy={50} rx={90} ry={26} fill="url(#ea-screen-spill)" className="ea-glow" />
      {/* books */}
      <g transform="translate(-118 30)">
        <rect x={0} y={14} width={46} height={10} rx={2} fill="#2D5B8A" />
        <rect x={4} y={5} width={40} height={9} rx={2} fill="#B8473A" />
        <rect x={-2} y={-4} width={44} height={9} rx={2} fill="#E3B04B" />
        <rect x={2} y={-2} width={36} height={2} fill="#F3EAD8" opacity={0.6} />
      </g>
      {/* mug + steam */}
      <g transform="translate(140 34)">
        <rect x={0} y={0} width={18} height={20} rx={3} fill="#F3EAD8" />
        <path d="M18,5 q8,0 8,6 q0,6 -8,6" fill="none" stroke="#F3EAD8" strokeWidth={3} />
        <path
          className="ea-steam"
          d="M6,-4 q-5,-8 0,-14 q5,-6 0,-14"
          stroke="#FFF6E0"
          strokeWidth={2}
          fill="none"
          opacity={0.6}
          strokeLinecap="round"
        />
        <path
          className="ea-steam ea-steam-2"
          d="M12,-4 q5,-8 0,-14 q-5,-6 0,-14"
          stroke="#FFF6E0"
          strokeWidth={2}
          fill="none"
          opacity={0.5}
          strokeLinecap="round"
        />
      </g>
      <path
        d="M-34,48 Q-6,64 26,50"
        stroke="#3B2614"
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M-26,54 Q6,40 34,54"
        stroke="#2E1D10"
        strokeWidth={9}
        fill="none"
        strokeLinecap="round"
      />
      <g transform="translate(-100 -128)">
        {photo ? (
          <PhotoBody src={photo} />
        ) : (
          <>
            <path
              d="M38,122 C34,90 60,72 100,71 C144,70 170,88 167,120 C165,152 140,173 101,173 C61,173 41,153 38,122 Z"
              fill={POTATO_COLORS.skin}
            />
            <path
              d="M44,140 C60,166 92,174 120,170 C146,166 162,148 166,126 C160,150 138,165 104,166 C74,167 54,158 44,140 Z"
              fill={POTATO_COLORS.shade}
            />
            <GradCap />
            <PixelGlasses />
          </>
        )}
        {/* cool screen light on the right side of the body */}
        <path
          d="M158,104 C168,118 168,138 160,152 C163,134 161,118 152,106 Z"
          fill="#CFE3FF"
          opacity={0.55}
          className="ea-glow"
        />
        {/* typing arm */}
        <path
          d="M166,124 C180,132 186,144 190,150"
          stroke="#3B2614"
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
        >
          <animateTransform
            attributeName="transform"
            type="rotate"
            values="0 166 124; 6 166 124; 0 166 124; 4 166 124; 0 166 124"
            dur="0.9s"
            repeatCount="indefinite"
          />
        </path>
      </g>
      {/* laptop */}
      <g transform="translate(86 30)">
        <polygon points="-18,22 40,22 52,30 -6,30" fill="#2A2F3A" />
        <polygon points="-18,22 40,22 30,-24 -28,-24" fill="#3A4150" />
        <polygon
          points="-15,19 37,19 28,-20 -24,-20"
          fill="url(#ea-screen)"
          className="ea-screen"
        />
        <g opacity={0.55}>
          <rect x={-18} y={-14} width={30} height={2.5} fill="#3B6FB3" transform="skewX(-12)" />
          <rect x={-18} y={-8} width={22} height={2.5} fill="#3B6FB3" transform="skewX(-12)" />
          <rect x={-18} y={-2} width={26} height={2.5} fill="#3B6FB3" transform="skewX(-12)" />
        </g>
      </g>
      {/* formulas & points rising from the screen */}
      <g fontFamily="Inter Variable, Inter, system-ui, sans-serif" fontWeight={700} fill="#F3EAD8">
        {['+1.5', 'x²', 'H₂O', '✓', 'ΔG', '+1.5'].map((t, i) => (
          <text
            key={i}
            x={70 + (i % 3) * 18}
            y={-20}
            fontSize={i % 2 ? 15 : 18}
            className="ea-rise"
            style={{ animationDelay: `${i * 1.15}s` }}
          >
            {t}
          </text>
        ))}
      </g>
    </g>
  );
}

export function HeroScene({ className = '' }: { className?: string }) {
  // pointer parallax
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 50, damping: 18 });
  const sy = useSpring(py, { stiffness: 50, damping: 18 });
  useEffect(() => {
    const on = (e: PointerEvent) => {
      px.set(e.clientX / window.innerWidth - 0.5);
      py.set(e.clientY / window.innerHeight - 0.5);
    };
    window.addEventListener('pointermove', on, { passive: true });
    return () => window.removeEventListener('pointermove', on);
  }, [px, py]);
  // scroll parallax
  const { scrollY } = useScroll();
  const useDepth = (k: number, m: number) => ({
    x: useTransform(sx, (v) => v * m),
    y: useTransform(
      [scrollY, sy] as MotionValue<number>[],
      ([s, p]: number[]) => (s ?? 0) * k + (p ?? 0) * m * 0.6,
    ),
  });
  const sky = useDepth(0.55, 6);
  const far = useDepth(0.45, 14);
  const mid = useDepth(0.32, 24);
  const isl = useDepth(0.2, 36);
  const near = useDepth(0.04, 70);

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      <style>{`
        .ea-drift-a{animation:ea-drift 70s ease-in-out infinite alternate}
        .ea-drift-b{animation:ea-drift 50s ease-in-out infinite alternate-reverse}
        .ea-drift-c{animation:ea-drift-far 34s ease-in-out infinite alternate}
        .ea-float{animation:ea-float 9s ease-in-out infinite}
        .ea-birds{animation:ea-birds 42s linear infinite}
        .ea-screen{animation:ea-flicker 4.5s ease-in-out infinite}
        .ea-glow{animation:ea-glow 4.5s ease-in-out infinite}
        .ea-wing{animation:ea-wing .8s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:center}
        .ea-ray{animation:ea-ray 7s ease-in-out infinite}
        .ea-twinkle{animation:ea-twinkle 3s ease-in-out infinite}
        .ea-fly{animation:ea-fly 6s ease-in-out infinite;transform-box:fill-box}
        .ea-water{stroke-dasharray:40 6;animation:ea-water .8s linear infinite}
        .ea-mist{animation:ea-mist 2.4s ease-out infinite;transform-box:fill-box;transform-origin:center}
        .ea-steam{animation:ea-steam 2.8s ease-in-out infinite;transform-box:fill-box}
        .ea-steam-2{animation-delay:1.4s}
        .ea-rise{opacity:0;animation:ea-rise 6.9s ease-out infinite;transform-box:fill-box}
        .ea-shoot{animation:ea-shoot 11s ease-in infinite}
        @keyframes ea-drift{from{transform:translateX(-50px)}to{transform:translateX(70px)}}
        @keyframes ea-drift-far{from{transform:translateX(-130px)}to{transform:translateX(130px)}}
        @keyframes ea-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
        @keyframes ea-birds{from{transform:translateX(-300px)}to{transform:translateX(1900px)}}
        @keyframes ea-flicker{0%,100%{opacity:1}45%{opacity:.82}55%{opacity:.95}}
        @keyframes ea-glow{0%,100%{opacity:1}50%{opacity:.7}}
        @keyframes ea-wing{from{transform:scaleY(1)}to{transform:scaleY(.3)}}
        @keyframes ea-ray{0%,100%{opacity:.4}50%{opacity:1}}
        @keyframes ea-twinkle{0%,100%{opacity:.15}50%{opacity:.9}}
        @keyframes ea-fly{0%,100%{transform:translate(0,0);opacity:.2}25%{opacity:1}50%{transform:translate(14px,-18px);opacity:.5}75%{transform:translate(-8px,-6px);opacity:1}}
        @keyframes ea-water{to{stroke-dashoffset:-46}}
        @keyframes ea-mist{0%{transform:scale(.4);opacity:.7}100%{transform:scale(1.6);opacity:0}}
        @keyframes ea-steam{0%{transform:translateY(4px);opacity:0}30%{opacity:.7}100%{transform:translateY(-14px);opacity:0}}
        @keyframes ea-rise{0%{transform:translateY(0) scale(.7);opacity:0}12%{opacity:1}70%{opacity:.9}100%{transform:translateY(-120px) scale(1.05);opacity:0}}
        @keyframes ea-shoot{0%,86%{transform:translate(0,0);opacity:0}87%{opacity:1}95%{transform:translate(-420px,180px);opacity:0}100%{opacity:0}}
        @media (prefers-reduced-motion: reduce){[class*="ea-"]{animation:none!important}.ea-rise{opacity:0}}
      `}</style>

      {/* 0 · sky */}
      <Layer x={sky.x} y={sky.y}>
        <defs>
          <linearGradient id="ea-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--sky-0)' }} />
            <stop offset="0.35" style={{ stopColor: 'var(--sky-1)' }} />
            <stop offset="0.62" style={{ stopColor: 'var(--sky-2)' }} />
            <stop offset="0.85" style={{ stopColor: 'var(--sky-3)' }} />
            <stop offset="1" style={{ stopColor: 'var(--sky-4)' }} />
          </linearGradient>
          <radialGradient id="ea-sun" cx="0.8" cy="0.7" r="0.6">
            <stop offset="0" style={{ stopColor: 'var(--sun-0)' }} stopOpacity="0.95" />
            <stop offset="0.25" style={{ stopColor: 'var(--sun-1)' }} stopOpacity="0.45" />
            <stop offset="1" style={{ stopColor: 'var(--sun-1)' }} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ea-cloud-lit" cx="0.62" cy="0.7" r="0.9">
            <stop offset="0" style={{ stopColor: 'var(--cl-0)' }} />
            <stop offset="0.55" style={{ stopColor: 'var(--cl-1)' }} />
            <stop offset="1" style={{ stopColor: 'var(--cl-2)' }} />
          </radialGradient>
          <radialGradient id="ea-cloud-far" cx="0.65" cy="0.75" r="0.95">
            <stop offset="0" style={{ stopColor: 'var(--clf-0)' }} />
            <stop offset="0.55" style={{ stopColor: 'var(--clf-1)' }} />
            <stop offset="1" style={{ stopColor: 'var(--clf-2)' }} />
          </radialGradient>
          <radialGradient id="ea-cloud-near" cx="0.6" cy="0.6" r="0.95">
            <stop offset="0" style={{ stopColor: 'var(--cln-0)' }} />
            <stop offset="0.55" style={{ stopColor: 'var(--cln-1)' }} />
            <stop offset="1" style={{ stopColor: 'var(--cln-2)' }} />
          </radialGradient>
          <linearGradient id="ea-grass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8BA34B" />
            <stop offset="1" stopColor="#3F5626" />
          </linearGradient>
          <linearGradient id="ea-rock" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6A4F3A" />
            <stop offset="0.45" stopColor="#36281E" />
            <stop offset="1" stopColor="#120D0A" />
          </linearGradient>
          <linearGradient id="ea-rock-rim" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#F2A45E" stopOpacity="0.55" />
            <stop offset="0.4" stopColor="#F2A45E" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ea-dirt" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8C5E3C" />
            <stop offset="1" stopColor="#D09A64" />
          </linearGradient>
          <linearGradient id="ea-screen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F4FAFF" />
            <stop offset="1" stopColor="#9CC2FF" />
          </linearGradient>
          <radialGradient id="ea-screen-spill">
            <stop offset="0" stopColor="#BFD8FF" stopOpacity="0.5" />
            <stop offset="1" stopColor="#BFD8FF" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ea-firefly">
            <stop offset="0" stopColor="#FFF2B8" />
            <stop offset="0.3" stopColor="#FFD873" stopOpacity="0.8" />
            <stop offset="1" stopColor="#FFD873" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ea-shoot" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFF6E0" stopOpacity="0" />
            <stop offset="1" stopColor="#FFF6E0" />
          </linearGradient>
        </defs>
        <rect width="1600" height="900" fill="url(#ea-sky)" />
        <g style={{ opacity: 'var(--star-op)' }}>
          {Array.from({ length: 40 }, (_, i) => {
            const x = (i * 397) % 1600,
              y = (i * 131) % 330;
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={i % 5 === 0 ? 1.8 : 1}
                fill="#FFF6E0"
                className="ea-twinkle"
                style={{ animationDelay: `${(i % 7) * 0.45}s` }}
              />
            );
          })}
          <g className="ea-shoot">
            <line
              x1={1350}
              y1={60}
              x2={1430}
              y2={26}
              stroke="url(#ea-shoot)"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </g>
        </g>
        <rect width="1600" height="900" fill="url(#ea-sun)" />
        <circle cx={1290} cy={640} r={46} style={{ fill: 'var(--sun-0)' }} opacity={0.9} />
        {[
          [-8, 0.07],
          [-19, 0.05],
          [-31, 0.06],
          [-44, 0.04],
          [-58, 0.035],
        ].map(([deg, o], i) => (
          <g key={i} opacity={o} transform={`rotate(${deg} 1290 640)`}>
            <g style={{ opacity: 'var(--ray-op)' }}>
              <polygon
                points="1290,640 -200,600 -200,660"
                fill="#FFF1D6"
                className="ea-ray"
                style={{ animationDelay: `${i * 1.3}s` }}
              />
            </g>
          </g>
        ))}
      </Layer>

      {/* 1 · far clouds (soft) */}
      <Layer x={far.x} y={far.y} style={{ filter: 'blur(3.5px)' }}>
        <g className="ea-drift-a">
          <Cloud
            puffs={CLOUD_A}
            x={1060}
            y={330}
            s={1.6}
            lit="ea-cloud-far"
            base="var(--clf-base)"
            opacity={0.95}
          />
          <Cloud
            puffs={CLOUD_B}
            x={1360}
            y={200}
            s={1.4}
            lit="ea-cloud-far"
            base="var(--clf-base)"
            opacity={0.85}
          />
          <Cloud
            puffs={CLOUD_B}
            x={-80}
            y={250}
            s={1.5}
            lit="ea-cloud-far"
            base="var(--clf-base)"
            opacity={0.75}
          />
          <Cloud
            puffs={CLOUD_C}
            x={480}
            y={210}
            s={1.2}
            lit="ea-cloud-far"
            base="var(--clf-base)"
            opacity={0.55}
          />
        </g>
        <g className="ea-birds" opacity={0.75}>
          {(
            [
              [0, 250, 1],
              [40, 236, 0.8],
              [72, 262, 0.7],
              [110, 244, 0.6],
            ] as [number, number, number][]
          ).map(([x, y, s], i) => (
            <path
              key={i}
              className="ea-wing"
              style={{ animationDelay: `${i * 0.15}s`, stroke: 'var(--bird)' }}
              d={`M${x - 10 * s},${y} Q${x - 4 * s},${y - 6 * s} ${x},${y} Q${x + 4 * s},${y - 6 * s} ${x + 10 * s},${y}`}
              strokeWidth={2}
              fill="none"
            />
          ))}
        </g>
      </Layer>

      {/* 2 · mid clouds (behind the island) */}
      <Layer x={mid.x} y={mid.y} style={{ filter: 'blur(1.4px)' }}>
        <g className="ea-drift-b">
          <Cloud puffs={CLOUD_A} x={40} y={560} s={1.3} base="var(--cl-base)" />
          <Cloud puffs={CLOUD_C} x={1250} y={520} s={1.6} base="var(--cl-base)" />
          <Cloud puffs={CLOUD_B} x={760} y={720} s={1.5} base="var(--cl-base)" opacity={0.95} />
        </g>
      </Layer>

      {/* 3 · the island */}
      <Layer x={isl.x} y={isl.y}>
        <g className="ea-float">
          <g transform="translate(860 560)">
            {/* hanging roots */}
            <g stroke="#2A1D14" strokeWidth={2.2} fill="none" strokeLinecap="round" opacity={0.85}>
              <path d="M-200,220 q-10,40 6,70 q10,22 -4,46" />
              <path d="M-90,300 q8,36 -6,64" />
              <path d="M150,260 q-12,30 4,58 q8,18 -2,40" />
              <path d="M40,380 q10,30 -4,56" />
            </g>
            {/* rock body + sunset rim */}
            <path
              d="M-430,0 C-380,90 -300,150 -210,210 C-150,300 -60,360 10,430 C80,350 170,300 230,220 C320,150 390,80 440,0 Z"
              fill="url(#ea-rock)"
            />
            <path
              d="M-430,0 C-380,90 -300,150 -210,210 C-150,300 -60,360 10,430 C80,350 170,300 230,220 C320,150 390,80 440,0 Z"
              fill="url(#ea-rock-rim)"
            />
            <path
              d="M-300,40 L-240,140 L-200,60 Z M120,60 L170,190 L230,70 Z M-60,80 L-10,260 L40,90 Z"
              fill="#1E1611"
              opacity={0.6}
            />
            {/* waterfall off the right edge */}
            <path
              d="M376,18 C392,70 388,190 398,330"
              stroke="#CFE6FF"
              strokeWidth={12}
              fill="none"
              opacity={0.55}
              strokeLinecap="round"
              className="ea-water"
            />
            <path
              d="M372,18 C386,70 382,190 392,330"
              stroke="#FFFFFF"
              strokeWidth={3}
              fill="none"
              opacity={0.7}
              strokeLinecap="round"
              className="ea-water"
              style={{ animationDuration: '.6s' }}
            />
            {[0, 0.8, 1.6].map((d, i) => (
              <circle
                key={i}
                cx={398}
                cy={334}
                r={18}
                fill="#FFFFFF"
                opacity={0.5}
                className="ea-mist"
                style={{ animationDelay: `${d}s` }}
              />
            ))}
            {/* top surface */}
            <path
              d="M-440,0 C-430,-70 -300,-120 -120,-130 C60,-140 300,-120 420,-60 C450,-40 450,-10 440,0 C300,30 -300,30 -440,0 Z"
              fill="url(#ea-grass)"
            />
            <path
              d="M-380,-40 C-260,-110 120,-140 380,-70 C200,-110 -160,-100 -380,-40 Z"
              fill="#C9D47A"
              opacity={0.3}
            />
            <path
              d="M-260,-40 C-150,-100 40,-110 200,-60 C260,-40 300,-10 330,10 C220,0 120,-30 0,-40 C-120,-50 -200,-30 -260,-40 Z"
              fill="url(#ea-dirt)"
              opacity={0.85}
            />
            <path
              d="M-440,0 C-300,30 300,30 440,0 C430,14 400,22 380,26 C200,44 -200,44 -400,24 C-420,18 -436,10 -440,0 Z"
              fill="#4E3A2A"
            />
            {/* stream feeding the waterfall */}
            <path
              d="M240,-74 C296,-56 344,-24 376,14"
              stroke="#7FAFD9"
              strokeWidth={14}
              fill="none"
              strokeLinecap="round"
              opacity={0.7}
            />
            <path
              d="M246,-74 C300,-58 344,-26 374,10"
              stroke="#D9ECFF"
              strokeWidth={3}
              fill="none"
              strokeLinecap="round"
              opacity={0.8}
              className="ea-water"
            />
            {/* back rock + bushes + a little tree */}
            <path
              d="M20,-140 C40,-200 110,-215 150,-180 C190,-150 200,-120 190,-110 L20,-110 Z"
              fill="#7E7466"
            />
            <path
              d="M40,-150 C60,-190 110,-200 140,-176 C110,-180 70,-170 40,-150 Z"
              fill="#B3A58E"
            />
            <circle cx={60} cy={-196} r={26} fill="#4F6A2E" />
            <circle cx={88} cy={-206} r={22} fill="#5E7B36" />
            <g transform="translate(300 -110)">
              <rect x={-4} y={-50} width={8} height={56} fill="#3A2A1C" />
              <circle cx={0} cy={-70} r={34} fill="#4F6A2E" />
              <circle cx={-20} cy={-56} r={22} fill="#5E7B36" />
              <circle cx={18} cy={-84} r={20} fill="#6B8A3C" />
            </g>
            {/* hut with a warm window */}
            <g transform="translate(-300 -70)">
              <polygon points="-60,0 0,-80 60,0" fill="#2C2018" />
              <polygon points="-48,0 0,-62 48,0" fill="#5B4130" />
              <rect x={-12} y={-30} width={24} height={30} fill="#1C140F" />
              <rect x={-9} y={-52} width={18} height={12} fill="#FFC86E" className="ea-glow" />
              <line x1={-60} y1={0} x2={60} y2={0} stroke="#2C2018" strokeWidth={6} />
            </g>
            {/* poles & wires */}
            <g stroke="#3A2A1C" strokeLinecap="round">
              <line x1={-150} y1={-110} x2={-160} y2={-330} strokeWidth={7} />
              <line x1={-185} y1={-300} x2={-130} y2={-305} strokeWidth={4} />
              <line x1={-420} y1={-40} x2={-430} y2={-250} strokeWidth={6} />
              <line x1={-450} y1={-225} x2={-405} y2={-228} strokeWidth={4} />
            </g>
            <g stroke="#1E1612" strokeWidth={1.4} fill="none" opacity={0.8}>
              <path d="M-182,-300 Q-300,-250 -448,-224" />
              <path d="M-134,-304 Q-280,-240 -410,-227" />
              <path d="M-448,-224 Q-700,-200 -900,-260" />
              <path d="M-410,-227 Q-680,-190 -900,-230" />
            </g>
            {(
              [
                [-400, -10],
                [-350, -50],
                [-210, -100],
                [-60, -120],
                [240, -100],
                [330, -60],
                [400, -20],
                [150, -20],
                [-120, 10],
              ] as [number, number][]
            ).map(([x, y], i) => (
              <Grass key={i} x={x} y={y} h={14 + (i % 3) * 6} c={i % 2 ? '#3E5A22' : '#56742C'} />
            ))}
            {[
              [-380, -20, '#F3EAD8'],
              [-330, -60, '#E3B04B'],
              [-180, -96, '#F3EAD8'],
              [200, -90, '#E58E73'],
              [360, -40, '#E3B04B'],
              [-60, 0, '#E58E73'],
            ].map(([x, y, c], i) => (
              <Flower key={i} x={x as number} y={y as number} c={c as string} />
            ))}
            <g transform="translate(40 -62)">
              <Student />
            </g>
            {/* fireflies */}
            <g style={{ opacity: 'var(--ff-op)' }}>
              {Array.from({ length: 16 }, (_, i) => {
                const x = -380 + ((i * 53) % 760),
                  y = -40 - ((i * 37) % 160);
                return (
                  <circle
                    key={i}
                    cx={x}
                    cy={y}
                    r={6}
                    fill="url(#ea-firefly)"
                    className="ea-fly"
                    style={{
                      animationDelay: `${(i % 8) * 0.7}s`,
                      animationDuration: `${5 + (i % 4)}s`,
                    }}
                  />
                );
              })}
            </g>
          </g>
        </g>
      </Layer>

      {/* 4 · near clouds (in front) */}
      <Layer x={near.x} y={near.y} style={{ filter: 'blur(2px)' }}>
        <g className="ea-drift-c">
          <Cloud
            puffs={CLOUD_A}
            x={-140}
            y={850}
            s={1.9}
            lit="ea-cloud-near"
            base="var(--cln-base)"
          />
          <Cloud
            puffs={CLOUD_B}
            x={520}
            y={930}
            s={2.1}
            lit="ea-cloud-near"
            base="var(--cln-base)"
          />
          <Cloud
            puffs={CLOUD_A}
            x={1080}
            y={840}
            s={2.0}
            lit="ea-cloud-near"
            base="var(--cln-base)"
          />
        </g>
      </Layer>
    </div>
  );
}
