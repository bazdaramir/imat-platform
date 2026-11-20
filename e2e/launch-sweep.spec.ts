import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_PAGES,
  ADMIN_STATE,
  ADMIN_URL,
  CANDIDATE_PAGES,
  CANDIDATE_STATE,
  CANDIDATE_URL,
} from './env';

/**
 * Launch sweep: every page, in both themes, must load with no script error, no console error, no CSP violation,
 * no failed request (other than the expected "not signed in" probe) and no request to another origin.
 */
const PUBLIC_PAGES = ['/', '/login', '/register', '/terms', '/privacy', '/theme-preview'];
const EXTRA_ADMIN = ['/registration', '/sync', '/admins/new', '/does-not-exist'];

interface Problems {
  errors: string[];
  foreign: string[];
}

function watch(page: Page, origin: string): Problems {
  const p: Problems = { errors: [], foreign: [] };
  page.on('pageerror', (e) => p.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // The signed-out probe (/auth/me) and the deliberate 404 page are expected; anything else is a finding.
    if (/status of 401/.test(t) || /status of 404/.test(t)) return;
    p.errors.push(`console: ${t.slice(0, 200)}`);
  });
  page.on('response', (r) => {
    const s = r.status();
    const u = new URL(r.url());
    if (s >= 500) p.errors.push(`HTTP ${s} ${u.pathname}`);
    if (s >= 400 && s < 500 && s !== 401 && s !== 404 && s !== 403)
      p.errors.push(`HTTP ${s} ${u.pathname}`);
  });
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    if (new URL(u).origin !== origin) p.foreign.push(u);
  });
  page.on('websocket', () => p.errors.push('unexpected websocket'));
  void page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return p;
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`launch sweep (${theme})`, () => {
    test.setTimeout(240_000);

    test('public pages', async ({ browser }) => {
      const ctx = await browser.newContext({ colorScheme: theme });
      const page = await ctx.newPage();
      const p = watch(page, new URL(CANDIDATE_URL).origin);
      await page.addInitScript((t) => localStorage.setItem('ea-theme', t), theme);
      for (const path of PUBLIC_PAGES) {
        await page.goto(`${CANDIDATE_URL}${path}`);
        await page.waitForLoadState('networkidle');
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
      }
      expect(p.errors).toEqual([]);
      expect(p.foreign).toEqual([]);
      await ctx.close();
    });

    test('candidate pages', async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: CANDIDATE_STATE, colorScheme: theme });
      const page = await ctx.newPage();
      const p = watch(page, new URL(CANDIDATE_URL).origin);
      await page.addInitScript((t) => localStorage.setItem('ea-theme', t), theme);
      for (const path of [...CANDIDATE_PAGES, '/registration']) {
        await page.goto(`${CANDIDATE_URL}${path}`);
        await page.waitForLoadState('networkidle');
      }
      expect(p.errors).toEqual([]);
      expect(p.foreign).toEqual([]);
      await ctx.close();
    });

    test('admin pages', async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: ADMIN_STATE, colorScheme: theme });
      const page = await ctx.newPage();
      const p = watch(page, new URL(ADMIN_URL).origin);
      await page.addInitScript((t) => localStorage.setItem('ea-theme', t), theme);
      for (const path of [...new Set([...ADMIN_PAGES, ...EXTRA_ADMIN])]) {
        await page.goto(`${ADMIN_URL}${path}`);
        await page.waitForLoadState('networkidle');
      }
      expect(p.errors).toEqual([]);
      expect(p.foreign).toEqual([]);
      await ctx.close();
    });
  });
}
