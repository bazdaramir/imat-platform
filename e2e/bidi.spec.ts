import { expect, test } from '@playwright/test';
import { ADMIN_URL, CANDIDATE_URL } from './env';

/**
 * Acceptance 2 (G2): "I am Mani." renders with the period at the far right.
 * Measures every character with Range.getBoundingClientRect.
 */
for (const [name, base] of [
  ['admin', ADMIN_URL],
  ['candidate', CANDIDATE_URL],
] as const) {
  test(`${name}: final period of "I am Mani." is the right-most glyph`, async ({ page }) => {
    await page.goto(`${base}/typography`);
    const el = page.getByTestId('mani');
    await expect(el).toHaveText('I am Mani.');
    const rects = await el.evaluate((node) => {
      const text = node.firstChild as Text;
      const out: { ch: string; left: number; right: number }[] = [];
      for (let i = 0; i < text.length; i++) {
        const r = document.createRange();
        r.setStart(text, i);
        r.setEnd(text, i + 1);
        const b = r.getBoundingClientRect();
        out.push({ ch: text.data[i]!, left: b.left, right: b.right });
      }
      return out;
    });
    expect(rects.map((r) => r.ch).join('')).toBe('I am Mani.');
    const last = rects[rects.length - 1]!;
    expect(last.ch).toBe('.');
    const maxOtherRight = Math.max(...rects.slice(0, -1).map((r) => r.right));
    expect(last.right).toBeGreaterThan(maxOtherRight);
    // And reading order is visual order: each glyph starts at/after the previous one.
    for (let i = 1; i < rects.length; i++)
      expect(rects[i]!.left).toBeGreaterThanOrEqual(rects[i - 1]!.left - 0.5);
  });

  test(`${name}: punctuation next to a Persian name stays in place`, async ({ page }) => {
    await page.goto(`${base}/typography`);
    const order = await page.getByTestId('mixed').evaluate((node) => {
      // The trailing "." of the sentence must be right of everything else in the paragraph.
      const range = document.createRange();
      range.selectNodeContents(node);
      const all = range.getBoundingClientRect();
      const lastText = node.lastChild as Text;
      const r = document.createRange();
      r.setStart(lastText, lastText.length - 1);
      r.setEnd(lastText, lastText.length);
      return { dotRight: r.getBoundingClientRect().right, lineRight: all.right };
    });
    expect(Math.abs(order.dotRight - order.lineRight)).toBeLessThan(1);
  });
}
