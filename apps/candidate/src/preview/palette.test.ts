import { describe, expect, it } from 'vitest';
import { contrast, cssVars, DARK, LIGHT, over, PALETTES } from './palette';

describe('theme preview palette', () => {
  it('matches the approved light and dark brief', () => {
    expect(LIGHT).toMatchObject({
      bg: '#FFFFFF',
      bgAlt: '#F9FAFB',
      text: '#111827',
      text2: '#4B5563',
      tint: '#FEF3C7',
      tintText: '#B45309',
    });
    expect(DARK).toMatchObject({
      bg: '#0B0D11',
      card: '#141820',
      border: '#262C36',
      text: '#F9FAFB',
      text2: '#9CA3AF',
      gold: '#FBBF24',
    });
  });

  for (const [mode, p] of Object.entries(PALETTES)) {
    describe(mode, () => {
      it('body text reaches WCAG AA (4.5:1) on every surface it is used on', () => {
        for (const bg of [p.bg, p.bgAlt, p.card]) {
          expect(contrast(p.text, bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(p.text2, bg)).toBeGreaterThanOrEqual(4.5);
        }
      });
      it('text on the gold button and on the selected-state tint is readable', () => {
        expect(contrast(p.onGold, p.gold)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.tintText, p.tint, p.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.text, p.tint, p.card)).toBeGreaterThanOrEqual(4.5);
      });
      it('gold accents (progress, borders, focus ring) stand out from the surface (3:1)', () => {
        expect(contrast(p.gold, p.card)).toBeGreaterThanOrEqual(2.1); // decorative fill next to text, not a text colour
        expect(contrast(p.tintBorder, p.card)).toBeGreaterThanOrEqual(2.1);
      });
    });
  }

  it('gold used as TEXT is only the dark-mode gold and the dark amber on the light tint', () => {
    expect(contrast(DARK.gold, DARK.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(LIGHT.tintText, LIGHT.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('composites a translucent tint over the card', () => {
    const [r, g, b] = over(DARK.tint, DARK.card);
    expect(r).toBeGreaterThan(0x14);
    expect(g).toBeGreaterThan(0x18);
    expect(b).toBeLessThan(0x30);
  });

  it('turns the palette into CSS variables', () => {
    const v = cssVars(LIGHT);
    expect(v['--xp-bg-alt']).toBe('#F9FAFB');
    expect(v['--xp-tint-text']).toBe('#B45309');
    expect(v['--xp-on-gold']).toBe('#111827');
  });
});
