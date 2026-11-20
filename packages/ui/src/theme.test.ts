import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');

function tokens(selector: string): Record<string, [number, number, number]> {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const out: Record<string, [number, number, number]> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(\d+) (\d+) (\d+);/g)) {
    out[m[1]!] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return out;
}
const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (c: number[]) => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const WHITE = [255, 255, 255];

describe.each([
  ['light', ':root,'],
  ['dark', ":root[data-theme='dark']"],
] as const)('theme tokens (%s)', (_name, selector) => {
  const t = tokens(selector);
  it('defines every token the preset reads', () => {
    for (const k of ['brand-ink', 'on-brand', 'brand-600', 'surface', 'ink', 'line', 'hero-from']) {
      expect(t[k], k).toBeDefined();
    }
  });
  it('body text and gold text are readable on cards and the page (WCAG AA 4.5)', () => {
    for (const bg of [t['surface']!, t['surface-muted']!]) {
      expect(ratio(t['ink']!, bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t['ink-muted']!, bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t['brand-ink']!, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('status text colours are readable on the page, on cards and on their own 10% tint', () => {
    for (const k of ['success', 'warning', 'danger'] as const) {
      const ink = t[k + '-ink']!;
      const base = t[k]!;
      for (const bg of [t['surface']!, t['surface-muted']!]) {
        expect(ratio(ink, bg), k).toBeGreaterThanOrEqual(4.5);
        const tint = bg.map((c, i) => Math.round(c * 0.9 + base[i]! * 0.1));
        expect(ratio(ink, tint), k + ' on tint').toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('text on a gold button and white text on the hero banner are readable', () => {
    expect(ratio(t['on-brand']!, t['brand-600']!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(WHITE, t['hero-from']!)).toBeGreaterThanOrEqual(4.5);
  });
  it('placeholders and faint text keep at least 3:1', () => {
    expect(ratio(t['ink-faint']!, t['surface']!)).toBeGreaterThanOrEqual(3);
  });
});
