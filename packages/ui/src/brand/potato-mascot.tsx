import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';

/* ---------- optional photo mascot (client's transparent PNG/WebP) ----------
 * Wrap the app in <MascotImageProvider src="/assets/mascot/potato.webp"> to render the client's real
 * potato photo instead of the vector drawing everywhere (logo, runner, peek, cap toss, hero scene).
 * The image must be trimmed to its content (cap + potato), transparent background. */
const MascotImageCtx = createContext<{ src?: string; iconSrc?: string }>({});
/** iconSrc: a small copy for the logo-sized mascot, so the navigation does not download the full photo. */
export const MascotImageProvider = ({
  src,
  iconSrc,
  children,
}: {
  src?: string;
  iconSrc?: string;
  children: ReactNode;
}) => <MascotImageCtx.Provider value={{ src, iconSrc }}>{children}</MascotImageCtx.Provider>;
export const useMascotImage = () => useContext(MascotImageCtx).src;
const useMascotIcon = () => {
  const c = useContext(MascotImageCtx);
  return c.iconSrc ?? c.src;
};

/** Where the photo sits in the 200×200 mascot space (keeps legs/arms aligned). */
export const PHOTO_BOX = { x: 27, y: 60, w: 150, h: 116 } as const;
export function PhotoBody({ src }: { src: string }) {
  return (
    <image
      href={src}
      x={PHOTO_BOX.x}
      y={PHOTO_BOX.y}
      width={PHOTO_BOX.w}
      height={PHOTO_BOX.h}
      preserveAspectRatio="xMidYMax meet"
    />
  );
}

/**
 * Exam Abad potato mascot — pure inline SVG, no external assets.
 * viewBox is 200×200; the potato sits roughly in x 38–167, y 33–173 (+ legs to ~196 when running).
 */

export const POTATO_COLORS = {
  skin: '#D8A15F',
  shade: '#B67A3C',
  spot: '#7E4E25',
  highlight: '#EDC690',
  cap: '#161616',
  gold: '#C9A23A',
  lens: '#FFFFFF',
} as const;

const BODY =
  'M38,122 C34,90 60,72 100,71 C144,70 170,88 167,120 C165,152 140,173 101,173 C61,173 41,153 38,122 Z';
const SHADE =
  'M44,140 C60,166 92,174 120,170 C146,166 162,148 166,126 C160,150 138,165 104,166 C74,167 54,158 44,140 Z';
const SPOTS: [number, number, number, number][] = [
  [62, 110, 2.2, 1.6],
  [80, 148, 2.6, 1.8],
  [120, 152, 2.2, 1.6],
  [150, 112, 2.4, 1.7],
  [140, 138, 1.8, 1.4],
  [98, 160, 1.8, 1.3],
  [56, 136, 1.7, 1.3],
  [152, 96, 1.6, 1.2],
  [110, 86, 1.6, 1.2],
];

/** Pixel "deal with it" sunglasses on a 22×4 grid. */
const GLASSES: [number, number][] = (() => {
  const c: [number, number][] = [];
  for (let x = 0; x < 22; x++) c.push([x, 0]);
  for (let x = 2; x < 10; x++) c.push([x, 1]);
  for (let x = 3; x < 10; x++) c.push([x, 2]);
  for (let x = 4; x < 9; x++) c.push([x, 3]);
  for (let x = 12; x < 20; x++) c.push([x, 1]);
  for (let x = 12; x < 19; x++) c.push([x, 2]);
  for (let x = 13; x < 18; x++) c.push([x, 3]);
  return c;
})();
const GLINT = new Set(['4,1', '5,2', '6,1', '7,2', '14,1', '15,2', '16,1', '17,2']);

export function PixelGlasses({
  x = 57,
  y = 100,
  unit = 4,
  color = POTATO_COLORS.cap,
}: {
  x?: number;
  y?: number;
  unit?: number;
  color?: string;
}) {
  return (
    <g shapeRendering="crispEdges">
      {GLASSES.map(([gx, gy]) => (
        <rect
          key={`${gx}-${gy}`}
          x={x + gx * unit}
          y={y + gy * unit}
          width={unit + 0.05}
          height={unit + 0.05}
          fill={GLINT.has(`${gx},${gy}`) ? POTATO_COLORS.lens : color}
        />
      ))}
    </g>
  );
}

export function GradCap({
  tassel = true,
  color = POTATO_COLORS.cap,
  swing = false,
}: {
  tassel?: boolean;
  color?: string;
  swing?: boolean;
}) {
  return (
    <g>
      <path d="M68,82 L68,62 Q100,53 132,62 L132,82 Q100,73 68,82 Z" fill={color} />
      <polygon points="100,33 160,52 100,71 40,52" fill={color} />
      {tassel && (
        <g>
          {swing && <Swing deg={-8} cx={100} cy={52} dur={0.35} />}
          <path
            d="M100,52 L48,58 L48,86"
            fill="none"
            stroke={color}
            strokeWidth={2.4}
            strokeLinejoin="round"
          />
          <rect x={45.5} y={84} width={5} height={4} fill={POTATO_COLORS.gold} />
          <path d="M44,88 L52,88 L55,112 L41,112 Z" fill={color} />
        </g>
      )}
      <circle cx={100} cy={52} r={3.4} fill="#3A3A3A" />
    </g>
  );
}

/** Native SVG (SMIL) rotation around a point in viewBox units — exact pivots, no layout cost. */
function Swing({ deg, cx, cy, dur }: { deg: number; cx: number; cy: number; dur: number }) {
  return (
    <animateTransform
      attributeName="transform"
      type="rotate"
      values={`${deg} ${cx} ${cy}; ${-deg} ${cx} ${cy}; ${deg} ${cx} ${cy}`}
      keyTimes="0; 0.5; 1"
      calcMode="spline"
      keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"
      dur={`${dur}s`}
      repeatCount="indefinite"
    />
  );
}

function Leg({
  hipX,
  phase,
  speed,
  hipY = 164,
}: {
  hipX: number;
  phase: number;
  speed: number;
  hipY?: number;
}) {
  return (
    <g>
      <Swing deg={phase === 0 ? 28 : -28} cx={hipX} cy={hipY} dur={speed} />
      <line
        x1={hipX}
        y1={hipY}
        x2={hipX}
        y2={hipY + 24}
        stroke="#3B2614"
        strokeWidth={5}
        strokeLinecap="round"
      />
      <ellipse cx={hipX + 5} cy={hipY + 26} rx={9} ry={4.5} fill={POTATO_COLORS.cap} />
    </g>
  );
}

function Arm({
  shoulderX,
  phase,
  speed,
  shoulderY = 128,
}: {
  shoulderX: number;
  phase: number;
  speed: number;
  shoulderY?: number;
}) {
  return (
    <g>
      <Swing deg={phase === 0 ? -38 : 38} cx={shoulderX} cy={shoulderY} dur={speed} />
      <line
        x1={shoulderX}
        y1={shoulderY}
        x2={shoulderX + 4}
        y2={shoulderY + 22}
        stroke="#3B2614"
        strokeWidth={4}
        strokeLinecap="round"
      />
      <circle cx={shoulderX + 4} cy={shoulderY + 24} r={4} fill="#3B2614" />
    </g>
  );
}

export type PotatoPose = 'idle' | 'run';

export interface PotatoMascotProps {
  pose?: PotatoPose;
  /** seconds per stride when running */
  stride?: number;
  showCap?: boolean;
  showGlasses?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
  /** logo size: uses the small copy of the photo */
  icon?: boolean;
}

export function PotatoMascot({
  pose = 'idle',
  stride = 0.32,
  showCap = true,
  showGlasses = true,
  className,
  style,
  title,
  icon = false,
}: PotatoMascotProps) {
  const running = pose === 'run';
  const full = useMascotImage();
  const small = useMascotIcon();
  const photo = icon ? small : full;
  // limb anchors differ slightly between the vector drawing and the photo
  const L = photo
    ? {
        hipA: 90,
        hipB: 132,
        hipY: 166,
        shA: 40,
        shB: 172,
        shY: 132,
        vbIdle: '24 56 156 124',
        vbRun: '16 52 172 150',
      }
    : {
        hipA: 84,
        hipB: 118,
        hipY: 164,
        shA: 44,
        shB: 160,
        shY: 128,
        vbIdle: '30 28 142 150',
        vbRun: '28 26 150 172',
      };
  return (
    <svg
      viewBox={running ? L.vbRun : L.vbIdle}
      className={className}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {running && (
        <>
          <Leg hipX={L.hipA} hipY={L.hipY} phase={0} speed={stride} />
          <Arm shoulderX={L.shA} shoulderY={L.shY} phase={1} speed={stride} />
        </>
      )}
      <g>
        {running && (
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0; 0 -5; 0 0"
            dur={`${stride / 2}s`}
            repeatCount="indefinite"
          />
        )}
        {photo ? (
          <PhotoBody src={photo} />
        ) : (
          <>
            <path d={BODY} fill={POTATO_COLORS.skin} />
            <path d={SHADE} fill={POTATO_COLORS.shade} />
            <path
              d="M60,92 C72,80 92,77 108,78 C90,82 74,88 64,100 Z"
              fill={POTATO_COLORS.highlight}
              opacity={0.8}
            />
            {SPOTS.map(([cx, cy, rx, ry]) => (
              <ellipse
                key={`${cx}-${cy}`}
                cx={cx}
                cy={cy}
                rx={rx}
                ry={ry}
                fill={POTATO_COLORS.spot}
              />
            ))}
            {showCap && <GradCap swing={running} />}
            {showGlasses && <PixelGlasses />}
          </>
        )}
      </g>
      {running && (
        <>
          <Leg hipX={L.hipB} hipY={L.hipY} phase={1} speed={stride} />
          <Arm shoulderX={L.shB} shoulderY={L.shY} phase={0} speed={stride} />
        </>
      )}
    </svg>
  );
}
