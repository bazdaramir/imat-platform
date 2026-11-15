import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_PAGES,
  ADMIN_STATE,
  ADMIN_URL,
  CANDIDATE_PAGES,
  CANDIDATE_STATE,
  CANDIDATE_URL,
  NON_LATIN_DIGITS,
} from './env';

/** Visible text with user-entered content (<bdi data-user-content>) removed. */
async function systemText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-user-content], script, style').forEach((n) => n.remove());
    return clone.innerText;
  });
}

/** Records every request; returns the list of foreign-origin URLs. */
function trackForeign(page: Page, origin: string): string[] {
  const foreign: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== origin) foreign.push(url);
  });
  return foreign;
}

async function visit(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('body')).not.toBeEmpty();
}

async function assertLtrAndLatin(page: Page, url: string) {
  const info = await page.evaluate(() => ({
    dir: document.dir,
    htmlDir: document.documentElement.getAttribute('dir'),
    lang: document.documentElement.lang,
    computed: getComputedStyle(document.body).direction,
  }));
  expect(info, url).toEqual({ dir: 'ltr', htmlDir: 'ltr', lang: 'en', computed: 'ltr' });
  const text = await systemText(page);
  const bad = text.match(NON_LATIN_DIGITS);
  expect(bad, `Persian/Arabic digit on ${url}: "${bad?.[0]}"`).toBeNull();
}

test.describe('admin app', () => {
  test.use({ storageState: ADMIN_STATE });

  test('acceptance 3 & 4: every main page is LTR, Latin digits only, zero foreign requests', async ({
    page,
  }) => {
    const origin = new URL(ADMIN_URL).origin;
    const foreign = trackForeign(page, origin);
    for (const p of ADMIN_PAGES) {
      await visit(page, `${ADMIN_URL}${p}`);
      await assertLtrAndLatin(page, p);
    }
    // Also the login page (signed-out view).
    await page.context().clearCookies();
    await visit(page, `${ADMIN_URL}/login`);
    await assertLtrAndLatin(page, '/login');
    expect(foreign).toEqual([]);
  });
});

test.describe('candidate app', () => {
  test.use({ storageState: CANDIDATE_STATE });

  test('acceptance 3 & 4: every main page is LTR, Latin digits only, zero foreign requests', async ({
    page,
  }) => {
    const origin = new URL(CANDIDATE_URL).origin;
    const foreign = trackForeign(page, origin);
    for (const p of CANDIDATE_PAGES) {
      await visit(page, `${CANDIDATE_URL}${p}`);
      await assertLtrAndLatin(page, p);
    }
    await page.context().clearCookies();
    await visit(page, `${CANDIDATE_URL}/login`);
    await assertLtrAndLatin(page, '/login');
    expect(foreign).toEqual([]);
  });
});
