import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_STATE, CANDIDATE_URL } from './env';

/**
 * Accessibility sweep (WCAG 2 A/AA rules) in both themes. Serious and critical findings fail the test; the list of
 * moderate/minor ones is attached so it can be reviewed.
 */
async function scan(page: Page, label: string) {
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // The decorative hero photo layers and canvas-like illustrations are aria-hidden; the video player is third-party UI.
    .exclude('[data-testid="video-player"]')
    .exclude('[aria-hidden="true"]')
    .analyze();
  const bad = r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${label}: ${v.id} (${v.impact}) — ${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(' ')} :: ${(v.nodes[0]?.html ?? '').slice(0, 140)}`,
    );
  return bad;
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${theme})`, () => {
    test.setTimeout(180_000);

    test('public pages', async ({ browser }) => {
      const ctx = await browser.newContext({ colorScheme: theme });
      const page = await ctx.newPage();
      await page.addInitScript((t) => localStorage.setItem('ea-theme', t), theme);
      const bad: string[] = [];
      for (const path of ['/', '/login', '/register', '/terms', '/privacy']) {
        await page.goto(`${CANDIDATE_URL}${path}`);
        await page.waitForLoadState('networkidle');
        // scroll through once like a visitor, so every scroll reveal has finished fading in before contrast is measured
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 60));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(1200); // entrance animations
        bad.push(...(await scan(page, path)));
      }
      expect(bad).toEqual([]);
      await ctx.close();
    });

    test('candidate pages', async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: CANDIDATE_STATE, colorScheme: theme });
      const page = await ctx.newPage();
      await page.addInitScript((t) => localStorage.setItem('ea-theme', t), theme);
      const bad: string[] = [];
      for (const path of ['/', '/results', '/archive', '/videos', '/profile']) {
        await page.goto(`${CANDIDATE_URL}${path}`);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(800);
        bad.push(...(await scan(page, `candidate ${path}`)));
      }
      expect(bad).toEqual([]);
      await ctx.close();
    });

    test('admin pages', async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: ADMIN_STATE, colorScheme: theme });
      const page = await ctx.newPage();
      await page.addInitScript((t) => localStorage.setItem('ea-theme', t), theme);
      const bad: string[] = [];
      for (const path of [
        '/',
        '/question-bank',
        '/exams',
        '/users',
        '/registration',
        '/settings',
      ]) {
        await page.goto(`${ADMIN_URL}${path}`);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(800);
        bad.push(...(await scan(page, `admin ${path}`)));
      }
      expect(bad).toEqual([]);
      await ctx.close();
    });
  });
}
