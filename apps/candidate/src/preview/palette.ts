/**
 * The Light / Dark palette of the theme preview. One source of truth: the page puts these values on the wrapper as
 * CSS variables, and `palette.test.ts` checks their contrast (WCAG AA) so a colour change cannot silently break reading.
 */
export interface Palette {
  bg: string;
  bgAlt: string;
  card: string;
  border: string;
  text: string;
  text2: string;
  gold: string;
  goldStrong: string;
  onGold: string;
  /** Soft tint of an active / selected state, its text and its border. */
  tint: string;
  tintText: string;
  tintBorder: string;
  shadow: string;
}

export const LIGHT: Palette = {
  bg: '#FFFFFF',
  bgAlt: '#F9FAFB',
  card: '#FFFFFF',
  border: '#E5E7EB',
  text: '#111827',
  text2: '#4B5563',
  gold: '#F59E0B',
  goldStrong: '#D97706',
  onGold: '#111827',
  tint: '#FEF3C7',
  tintText: '#B45309',
  tintBorder: '#F59E0B',
  shadow: '0 1px 2px rgba(17,24,39,.06), 0 8px 24px -8px rgba(17,24,39,.12)',
};

export const DARK: Palette = {
  bg: '#0B0D11',
  bgAlt: '#0E1116',
  card: '#141820',
  border: '#262C36',
  text: '#F9FAFB',
  text2: '#9CA3AF',
  gold: '#FBBF24',
  goldStrong: '#F59E0B',
  onGold: '#0B0D11',
  tint: 'rgba(245, 158, 11, 0.15)',
  tintText: '#FBBF24',
  tintBorder: '#FBBF24',
  shadow: '0 1px 2px rgba(0,0,0,.5), 0 12px 32px -12px rgba(0,0,0,.7)',
};

export type Mode = 'light' | 'dark';
export const PALETTES: Record<Mode, Palette> = { light: LIGHT, dark: DARK };

/** `{ '--xp-bg': '#fff', … }` for an inline style. */
export function cssVars(p: Palette): Record<string, string> {
  return Object.fromEntries(
    Object.entries(p).map(([k, v]) => [
      `--xp-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
      v,
    ]),
  );
}

// ───────── contrast (WCAG 2.x) ─────────

type RGBA = [number, number, number, number];

export function parseColor(c: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (!m) throw new Error(`Unsupported colour ${c}`);
  const [r, g, b, a] = m[1]!.split(',').map((x) => Number(x.trim()));
  return [r!, g!, b!, a ?? 1];
}

/** Composite a (possibly translucent) colour over an opaque background. */
export function over(fg: string, bg: string): [number, number, number] {
  const [r, g, b, a] = parseColor(fg);
  const [br, bgc, bb] = parseColor(bg);
  return [r * a + br * (1 - a), g * a + bgc * (1 - a), b * a + bb * (1 - a)];
}

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]: [number, number, number]) =>
  0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** Contrast ratio of `fg` on `bg` (both CSS colours; a translucent `bg` is composited over `under`). */
export function contrast(fg: string, bg: string, under = '#FFFFFF'): number {
  const back = over(bg, under);
  const front = over(fg, `rgb(${back.join(',')})`);
  const [a, b] = [lum(front), lum(back)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
