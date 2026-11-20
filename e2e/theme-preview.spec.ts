import { expect, test } from '@playwright/test';
import { CANDIDATE_URL } from './env';

const rgb = (el: Element) => getComputedStyle(el).backgroundColor;

test.describe('theme preview (light / dark prototype)', () => {
  test('follows the system setting first, then the visitor’s choice (and remembers it)', async ({
    browser,
  }) => {
    for (const [scheme, bg] of [
      ['light', 'rgb(255, 255, 255)'],
      ['dark', 'rgb(11, 13, 17)'],
    ] as const) {
      const ctx = await browser.newContext({ colorScheme: scheme });
      const page = await ctx.newPage();
      await page.goto(`${CANDIDATE_URL}/theme-preview`);
      const xp = page.getByTestId('xp');
      await expect(xp).toHaveAttribute('data-mode', scheme);
      expect(await xp.evaluate(rgb)).toBe(bg);

      // Toggle: flips, and survives a reload.
      await page.getByTestId('mode-toggle').click();
      const other = scheme === 'light' ? 'dark' : 'light';
      await expect(xp).toHaveAttribute('data-mode', other);
      await page.reload();
      await expect(page.getByTestId('xp')).toHaveAttribute('data-mode', other);
      await ctx.close();
    }
  });

  test('the mini exam works: counter, progress, timer, answers, flag, previous / next', async ({
    page,
  }) => {
    await page.goto(`${CANDIDATE_URL}/theme-preview`);
    const card = page.getByTestId('exam-card');
    await expect(page.getByTestId('counter')).toHaveText('Question 3 of 20');
    const time = page.getByTestId('timer');
    const t0 = await time.innerText();
    expect(t0).toMatch(/\d\d:\d\d/);
    const w0 = await page.getByTestId('progress').evaluate((e) => (e as HTMLElement).style.width);

    // answer: selected state is exposed to assistive tech and styled
    const b = page.getByTestId('option-B');
    await expect(b).toHaveAttribute('aria-checked', 'false');
    await b.click();
    await expect(b).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('option-C').click();
    await expect(b).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('option-C')).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId('flag').click();
    await expect(page.getByTestId('flag')).toHaveAttribute('aria-pressed', 'true');

    await expect(page.getByTestId('prev')).toBeDisabled();
    await page.getByTestId('next').click();
    await expect(page.getByTestId('counter')).toHaveText('Question 4 of 20');
    expect(
      await page.getByTestId('progress').evaluate((e) => (e as HTMLElement).style.width),
    ).not.toBe(w0);
    await expect(page.getByTestId('option-C')).toHaveAttribute('aria-checked', 'false'); // a different question
    await page.getByTestId('prev').click();
    await expect(page.getByTestId('option-C')).toHaveAttribute('aria-checked', 'true'); // the answer was kept

    // keyboard: 1–4 answer, arrows move
    await card.focus();
    await page.getByTestId('option-A').focus();
    await page.keyboard.press('1');
    await expect(page.getByTestId('option-A')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('counter')).toHaveText('Question 4 of 20');

    // the clock really runs
    await expect.poll(() => time.innerText(), { timeout: 5000 }).not.toBe(t0);
    expect(
      await card.evaluate(
        (e) => getComputedStyle(e.querySelector('[data-testid="timer"]')!).fontVariantNumeric,
      ),
    ).toContain('tabular-nums');
  });

  test('exam code box validates', async ({ page }) => {
    await page.goto(`${CANDIDATE_URL}/theme-preview`);
    await page.getByTestId('code-join').click();
    await expect(page.getByTestId('code-note')).toContainText('6–12 character');
    await page.getByTestId('code-input').fill('imat-2026');
    await page.getByTestId('code-join').click();
    await expect(page.getByTestId('code-note')).toContainText('IMAT-2026');
  });

  test('responsive: no horizontal scroll at 375 / 768 / 1440 in both modes; nav tabs reachable', async ({
    browser,
  }) => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const width of [375, 768, 1440]) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          colorScheme: scheme,
        });
        const page = await ctx.newPage();
        await page.goto(`${CANDIDATE_URL}/theme-preview`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(over, `${scheme} ${width}px`).toBeLessThanOrEqual(0);
        await expect(page.getByRole('button', { name: 'Features' }).first()).toBeVisible();
        await ctx.close();
      }
    }
  });

  test('tabs mark the active section; the page loads nothing from other sites', async ({
    page,
  }) => {
    const foreign: string[] = [];
    const origin = new URL(CANDIDATE_URL).origin;
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== origin)
        foreign.push(u);
    });
    await page.goto(`${CANDIDATE_URL}/theme-preview`);
    await page.getByTestId('tab-features').click();
    await expect(page.getByTestId('tab-features')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('tab-exams')).toHaveAttribute('aria-current', 'false');
    expect(foreign).toEqual([]);
  });
});
