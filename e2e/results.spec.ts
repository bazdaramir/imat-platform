import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL, DEMO_PASSWORD, NON_LATIN_DIGITS } from './env';

const doc = (text: string, latex?: string) => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text }] },
    ...(latex ? [{ type: 'mathBlock', attrs: { latex } }] : []),
  ],
});
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

let admin: APIRequestContext;
let examId = '';
const title = `E2E Results ${Date.now().toString(36)}`;

async function signIn(page: Page, username: string) {
  // these tests drive the one-question-at-a-time view (the default is the scrolling view)
  await page.addInitScript(() => localStorage.setItem('ea-room-view', 'single'));
  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
}

test.describe.serial('results, report card, review, archive and exports (Stage 5)', () => {
  test.beforeAll(async () => {
    ({ ctx: admin } = await apiContext(ADMIN_URL, ADMIN_STATE));
    const topics = await (await admin.get('/api/v1/admin/topics')).json();
    const subjectId = topics.find(
      (t: { parentId: string | null; archived: boolean }) => !t.parentId && !t.archived,
    ).id as string;
    const versions: string[] = [];
    for (const n of [1, 2, 3]) {
      const r = await admin.post('/api/v1/admin/questions', {
        data: {
          topicId: subjectId,
          status: 'READY',
          stem: doc(`Results question ${n}. I am Mani.`, n === 1 ? 'E = mc^2' : undefined),
          options: ['A', 'B', 'C', 'D'].map((l) => ({ body: doc(`Answer ${l}${n}`) })),
          correctIndex: 1,
          explanation: doc(`Explanation ${n}`, n === 1 ? '\\ce{2H2 + O2 -> 2H2O}' : undefined),
        },
      });
      expect(r.status()).toBe(201);
      versions.push((await r.json()).currentVersion.id);
    }
    const created = await admin.post('/api/v1/admin/exams', { data: { mode: 'blank', title } });
    examId = (await created.json()).id;
    const s = await admin.put(`/api/v1/admin/exams/${examId}/structure`, {
      data: {
        sections: [
          { topicId: subjectId, title: 'Physics', questionVersionIds: [versions[0], versions[1]] },
          { topicId: subjectId, title: 'Biology', questionVersionIds: [versions[2]] },
        ],
      },
    });
    expect(s.status()).toBe(200);
    // Window closes in ~85 s and results are released the moment it closes.
    const end = 85_000;
    const p = await admin.patch(`/api/v1/admin/exams/${examId}`, {
      data: {
        windowStart: iso(-3600_000),
        windowEnd: iso(end),
        resultsReleaseAt: iso(end),
        durationMinutes: 30,
      },
    });
    expect(p.status()).toBe(200);
    expect((await admin.post(`/api/v1/admin/exams/${examId}/publish`)).status()).toBe(200);
  });

  test('nothing is visible before release; after it: report card, charts, review, archive', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signIn(page, 'sara.ahmadi');
    await page.goto(`${CANDIDATE_URL}/exams/${examId}/room`);
    await expect(page.getByTestId('question')).toBeVisible();
    await page.getByTestId('option-B').click(); // correct
    await page.getByTestId('next-btn').click();
    await page.getByTestId('option-A').click(); // wrong
    await expect(page.getByTestId('save-pill')).toHaveAttribute('data-status', 'saved');
    await page.getByTestId('submit-btn').click();
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByTestId('room-finished')).toBeVisible();

    // Before release: locked, and the archive says so without showing any score.
    await page.goto(`${CANDIDATE_URL}/results/${examId}`);
    await expect(page.getByTestId('not-released')).toBeVisible();
    await expect(page.getByTestId('report-card')).toHaveCount(0);
    await page.goto(`${CANDIDATE_URL}/results/${examId}/review`);
    await expect(page.getByTestId('key-locked')).toBeVisible();
    await page.goto(`${CANDIDATE_URL}/archive`);
    const row = page.getByTestId('archive-row').filter({ hasText: title });
    await expect(row).toContainText('Results on');
    expect(await row.innerText()).not.toMatch(/1\.10/);

    // Wait for the release time, then the report card opens.
    await expect
      .poll(
        async () => {
          await page.goto(`${CANDIDATE_URL}/results/${examId}`);
          await page.getByTestId('report-card').or(page.getByTestId('not-released')).waitFor();
          return page.getByTestId('report-card').count();
        },
        { timeout: 120_000, intervals: [4000] },
      )
      .toBe(1);
    const card = page.getByTestId('report-card');
    await expect(card).toContainText('1.10 / 4.50'); // +1.5 − 0.4, max 3 × 1.5
    await expect(card).toContainText('1 / 1'); // rank among participants
    await expect(page.getByTestId('bar-chart')).toBeVisible();
    await expect(page.getByTestId('section-table')).toContainText('Physics');
    await expect(page.getByTestId('section-table')).toContainText('Biology');
    // Both sections follow the same top-level topic, so the by-topic view is one grouped row.
    await page.getByTestId('view-topics').click();
    await expect(page.getByTestId('section-table').locator('tbody tr')).toHaveCount(1);
    await page.getByTestId('view-sections').click();
    await expect(page.getByTestId('section-table').locator('tbody tr')).toHaveCount(2);
    expect(await page.locator('body').innerText()).not.toMatch(NON_LATIN_DIGITS);

    // Review: own answer, correct answer, explanation, formulas.
    await page.getByTestId('open-review').click();
    const qs = page.getByTestId('review-question');
    await expect(qs).toHaveCount(3);
    await expect(qs.nth(0)).toHaveAttribute('data-status', 'correct');
    await expect(qs.nth(1)).toHaveAttribute('data-status', 'wrong');
    await expect(qs.nth(2)).toHaveAttribute('data-status', 'blank');
    await expect(qs.nth(1).locator('[data-correct="true"]')).toContainText('Answer B2');
    await expect(qs.nth(1).locator('[data-chosen="true"]')).toContainText('Answer A2');
    await expect(qs.nth(0)).toContainText('Explanation 1');
    await expect(qs.nth(0).locator('.katex')).toHaveCount(2); // stem formula + chemistry in the explanation

    // Results list and archive link to the card.
    await page.goto(`${CANDIDATE_URL}/results`);
    await expect(page.getByTestId('result-row').filter({ hasText: title })).toContainText('1.10');
    await page.goto(`${CANDIDATE_URL}/archive`);
    await expect(page.getByTestId('archive-row').filter({ hasText: title })).toContainText(
      'Open report card',
    );
  });

  test('the report card fits a phone', async ({ page }, info) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await signIn(page, 'sara.ahmadi');
    await page.goto(`${CANDIDATE_URL}/results/${examId}`);
    await expect(page.getByTestId('report-card')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const file = info.outputPath('report-card-375.png');
    await page.screenshot({ path: file, fullPage: true });
    await info.attach('report-card-375', { path: file, contentType: 'image/png' });
  });

  test('admin: results table, Excel and PDF exports', async ({ browser }, info) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ storageState: ADMIN_STATE, acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/exams/${examId}?tab=results`);
    const row = page.getByTestId('result-row').filter({ hasText: 'sara.ahmadi' });
    await expect(row).toContainText('1.10');
    await expect(row.locator('td').first()).toHaveText('1'); // rank

    const download = async (testId: string) => {
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 60_000 }),
        page.getByTestId(testId).click(),
      ]);
      const file = info.outputPath(dl.suggestedFilename());
      await dl.saveAs(file);
      return { name: dl.suggestedFilename(), bytes: readFileSync(file) };
    };
    const xlsx = await download('export-xlsx');
    expect(xlsx.name).toMatch(/\.xlsx$/);
    expect(xlsx.bytes.subarray(0, 2).toString()).toBe('PK'); // zip container

    for (const id of ['export-cards', 'export-questions', 'export-key']) {
      const pdf = await download(id);
      expect(pdf.name).toMatch(/\.pdf$/);
      expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.bytes.length).toBeGreaterThan(8_000);
    }
    const one = await download('card-sara.ahmadi');
    expect(one.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    await ctx.close();
  });

  test('CR-03: report table, answer sheet, a problem report answered, ranking and recalculate', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, 'sara.ahmadi');
    await page.goto(`${CANDIDATE_URL}/results/${examId}`);
    // two subjects and the total row
    await expect(page.getByTestId('report-table').getByTestId('report-row')).toHaveCount(2);
    await expect(page.getByTestId('report-total')).toBeVisible();
    await expect(page.getByTestId('answer-grid').getByTestId('grid-row')).toHaveCount(3);
    await expect(page.getByTestId('answer-grid').locator('[data-correct]')).toHaveCount(3);
    // the wrong choice is really painted red, not just marked
    const wrongBox = page.getByTestId('grid-row').nth(1).locator('[data-chosen]');
    const colour = await wrongBox.evaluate((el) => getComputedStyle(el).backgroundColor);
    const [r, g] = colour.match(/[0-9]+/g)!.map(Number);
    expect(r!).toBeGreaterThan(g! * 2);
    await page.getByTestId('show-correct').uncheck();
    await expect(page.getByTestId('answer-grid').locator('[data-correct]')).toHaveCount(0);
    await expect(page.getByTestId('answer-grid').locator('[data-chosen]')).toHaveCount(2);
    await expect(page.getByTestId('support-line').first()).toContainText('@examabadsupport');

    await page.goto(`${CANDIDATE_URL}/`);
    const taken = page.getByTestId('taken-exam').filter({ hasText: title });
    await expect(taken.getByTestId('open-report-card')).toBeVisible();
    await expect(taken.getByTestId('open-answer-sheet')).toBeVisible();
    await taken.getByTestId('report-problem').click();
    await page.getByTestId('problem-question').fill('2');
    await page.getByTestId('problem-message').fill('E2E: two options look the same.');
    await page.getByTestId('problem-send').click();
    await expect(page.getByTestId('my-reports')).toContainText('E2E: two options');

    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const adminPage = await ctx.newPage();
    await adminPage.goto(`${ADMIN_URL}/reports`);
    const report = adminPage.getByTestId('admin-report').filter({ hasText: title });
    await report.getByTestId('report-reply').fill('Checked: the key is right.');
    await report.getByTestId('report-answer').click();
    await expect(adminPage.getByText('Saved.').first()).toBeVisible();

    await page.reload();
    await page
      .getByTestId('taken-exam')
      .filter({ hasText: title })
      .getByTestId('report-problem')
      .click();
    await expect(page.getByTestId('my-reports')).toContainText('Checked: the key is right.');

    await adminPage.goto(`${ADMIN_URL}/exams/${examId}?tab=results`);
    await adminPage.getByTestId('ranking-sort').selectOption('imat');
    await expect(
      adminPage.getByTestId('result-row').filter({ hasText: 'sara.ahmadi' }),
    ).toBeVisible();
    await adminPage.getByRole('button', { name: /^Recalculate/ }).click();
    await adminPage
      .getByRole('dialog')
      .getByRole('button', { name: /Recalculate/ })
      .click();
    await expect(adminPage.getByText(/Recalculated/i).first()).toBeVisible({ timeout: 60_000 });
    await ctx.close();
  });
});
