import { test } from '@playwright/test';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_STATE, CANDIDATE_URL } from './env';

/** Acceptance 9: screenshots at 375 / 768 / 1440 px stored as test artifacts for visual review. */
const WIDTHS = [375, 768, 1440];

const SHOTS: { name: string; base: string; path: string; state?: string }[] = [
  { name: 'admin-login', base: ADMIN_URL, path: '/login' },
  { name: 'admin-dashboard', base: ADMIN_URL, path: '/', state: ADMIN_STATE },
  { name: 'admin-users', base: ADMIN_URL, path: '/users', state: ADMIN_STATE },
  { name: 'candidate-login', base: CANDIDATE_URL, path: '/login' },
  { name: 'candidate-dashboard', base: CANDIDATE_URL, path: '/', state: CANDIDATE_STATE },
];

for (const s of SHOTS) {
  test(`screenshots: ${s.name}`, async ({ browser }, info) => {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({
        viewport: { width, height: width < 768 ? 812 : 900 },
        storageState: s.state,
        locale: 'en-US',
        timezoneId: 'Asia/Tehran',
      });
      const page = await ctx.newPage();
      await page.goto(`${s.base}${s.path}`);
      await page.waitForLoadState('networkidle');
      const file = info.outputPath(`${s.name}-${width}.png`);
      await page.screenshot({ path: file, fullPage: true });
      await info.attach(`${s.name}-${width}`, { path: file, contentType: 'image/png' });
      // No horizontal scroll on any page at any width.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      if (overflow > 1)
        throw new Error(`${s.name} overflows horizontally by ${overflow}px at ${width}px`);
      await ctx.close();
    }
  });
}
