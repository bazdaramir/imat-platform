import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * Self-hosted animated background for the hero (replaces the remote video of the original Prisma hero).
 * Canvas 2D, ~0 KB of assets: drifting IMAT "exam paper" glyphs — answer bubbles, formulas, pixel bits.
 * Pauses when off-screen or the tab is hidden; renders one still frame for prefers-reduced-motion.
 */

const FORMULAS = [
  'f(x) = x² + 5x',
  '2H₂ + O₂ → 2H₂O',
  'ΔG = ΔH − TΔS',
  'v = λf',
  'pH = −log[H⁺]',
  'F = ma',
  '∫ f(x) dx',
  'sin²θ + cos²θ = 1',
  'C₆H₁₂O₆',
  'E = mc²',
  'PV = nRT',
  'a² + b² = c²',
  '+1.5',
  '−0.4',
  '60 Q · 100 min',
  'DNA → RNA → protein',
  'log₂ 8 = 3',
  'n = m / M',
];
const LETTERS = ['A', 'B', 'C', 'D', 'E'];

type Kind = 'formula' | 'bubble' | 'pixel';
interface Item {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  speed: number;
  text: string;
  filled: boolean;
  rot: number;
  vr: number;
}

export function HeroBackground({
  videoSrc,
  poster,
  className = '',
}: {
  videoSrc?: string;
  poster?: string;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion() ?? false;

  useEffect(() => {
    if (videoSrc) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let w = 0,
      h = 0,
      dpr = 1,
      raf = 0,
      running = true,
      visible = true;
    let mx = 0,
      my = 0,
      tmx = 0,
      tmy = 0;
    let items: Item[] = [];

    const make = (randomY: boolean): Item => {
      const r = Math.random();
      const kind: Kind = r < 0.42 ? 'formula' : r < 0.8 ? 'bubble' : 'pixel';
      const z = 0.35 + Math.random() * 0.9; // depth: bigger + faster + brighter when near
      return {
        kind,
        z,
        x: Math.random() * w,
        y: randomY ? Math.random() * h : h + 60,
        speed: (8 + Math.random() * 14) * z,
        text:
          kind === 'formula'
            ? (FORMULAS[(Math.random() * FORMULAS.length) | 0] ?? '')
            : (LETTERS[(Math.random() * 5) | 0] ?? ''),
        filled: Math.random() < 0.18,
        rot: (Math.random() - 0.5) * 0.3,
        vr: (Math.random() - 0.5) * 0.02,
      };
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, Math.max(28, (w * h) / 22000)));
      items = Array.from({ length: count }, () => make(true)).sort((a, b) => a.z - b.z);
    };

    const draw = (dt: number) => {
      // base
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0A2A20');
      g.addColorStop(1, '#05140F');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // warm "desk lamp" glow following the pointer a little
      mx += (tmx - mx) * 0.04;
      my += (tmy - my) * 0.04;
      const lx = w * 0.72 + mx * 40,
        ly = h * 0.28 + my * 30;
      const rg = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(w, h) * 0.6);
      rg.addColorStop(0, 'rgba(216,161,95,0.20)');
      rg.addColorStop(0.45, 'rgba(14,124,90,0.10)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
      // faint answer-sheet grid
      ctx.strokeStyle = 'rgba(243,234,216,0.035)';
      ctx.lineWidth = 1;
      const step = 56;
      const off = (performance.now() / 120) % step;
      ctx.beginPath();
      for (let y = -off; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      for (const it of items) {
        it.y -= it.speed * dt;
        it.rot += it.vr * dt;
        if (it.y < -80) Object.assign(it, make(false));
        const px = it.x + mx * 18 * it.z;
        const py = it.y + my * 12 * it.z;
        const a = 0.06 + 0.22 * (it.z - 0.35);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(it.rot);
        if (it.kind === 'formula') {
          ctx.font = `500 ${Math.round(12 + 14 * it.z)}px "Inter Variable", Inter, system-ui, sans-serif`;
          ctx.fillStyle = `rgba(243,234,216,${a})`;
          ctx.fillText(it.text, 0, 0);
        } else if (it.kind === 'bubble') {
          const r = 8 + 12 * it.z;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          if (it.filled) {
            ctx.fillStyle = `rgba(216,161,95,${a + 0.12})`;
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(243,234,216,${a})`;
            ctx.lineWidth = 1.2 + it.z;
            ctx.stroke();
            ctx.font = `600 ${Math.round(r)}px "Inter Variable", Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(243,234,216,${a})`;
            ctx.fillText(it.text, 0, 1);
          }
        } else {
          const s = 3 + 4 * it.z;
          ctx.fillStyle = `rgba(127,211,180,${a + 0.05})`;
          ctx.fillRect(-s / 2, -s / 2, s, s);
        }
        ctx.restore();
      }
    };

    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      draw(dt);
      if (running && visible && !reduce) raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    resize();
    draw(0);
    if (!reduce) start();

    const ro = new ResizeObserver(() => {
      resize();
      draw(0);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e?.isIntersecting ?? true;
      if (visible && !reduce) start();
    });
    io.observe(canvas);
    const onVis = () => {
      running = !document.hidden;
      if (running && visible && !reduce) start();
    };
    document.addEventListener('visibilitychange', onVis);
    const onMove = (e: PointerEvent) => {
      tmx = e.clientX / window.innerWidth - 0.5;
      tmy = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
    };
  }, [reduce, videoSrc]);

  if (videoSrc) {
    return (
      <video
        autoPlay={!reduce}
        loop
        muted
        playsInline
        poster={poster}
        className={`absolute inset-0 h-full w-full object-cover ${className}`}
        src={videoSrc}
      />
    );
  }
  return <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full ${className}`} />;
}
