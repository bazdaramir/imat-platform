import { expect, test, type Page } from '@playwright/test';
import { utcToZonedWallTime } from '../packages/shared/src/tz';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL, DEMO_PASSWORD } from './env';

const TZ = 'Asia/Tehran';
const wall = (offsetMs: number) => utcToZonedWallTime(new Date(Date.now() + offsetMs), TZ);
const HOUR = 3600_000;
const title = `E2E Mock ${Date.now().toString(36)}`;

/** Drags a dnd-kit handle onto another element (pointer sensor needs real mouse moves). */
async function drag(
  page: Page,
  from: ReturnType<Page['locator']>,
  to: ReturnType<Page['locator']>,
) {
  await to.scrollIntoViewIfNeeded();
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 8, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  // dnd-kit swallows clicks for ~50 ms after a drop (so the drop is not also a click).
  await page.waitForTimeout(150);
}

async function signInCandidate(page: Page, username: string) {
  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
}

test.describe.serial('exam builder (Stage 3)', () => {
  let examUrl = '';
  const tag = Date.now().toString(36);

  // Self-contained: two bank questions in the first top-level topic.
  test.beforeAll(async () => {
    const { ctx } = await apiContext(ADMIN_URL, ADMIN_STATE);
    const topics = await (await ctx.get('/api/v1/admin/topics')).json();
    for (const n of [1, 2]) {
      const doc = (text: string) => ({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      });
      const r = await ctx.post('/api/v1/admin/questions', {
        data: {
          topicId: topics.find(
            (t: { parentId: string | null; archived: boolean }) => !t.parentId && !t.archived,
          ).id,
          status: 'READY',
          stem: doc(`Exam builder question ${n} ${tag}`),
          options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ body: doc(label) })),
          correctIndex: 0,
        },
      });
      expect(r.status()).toBe(201);
    }
    await ctx.dispose();
  });

  test('build an exam: sections, questions from the bank, drag & drop order', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/exams`);
    await page.getByTestId('new-exam').click();
    await page.getByTestId('mode-blank').click();
    await page.getByTestId('exam-title').fill(title);
    await page.getByTestId('create-exam').click();
    await expect(page).toHaveURL(/\/admin\/exams\/[0-9a-f-]{36}$/);
    examUrl = page.url();

    // A free-titled section is also possible; here the section follows the first topic of the tree picker (where the questions above live).
    await page.getByTestId('new-section-topic').click();
    await page.getByTestId('topic-option').nth(0).click();
    await page.getByTestId('add-section').click();
    await page.getByTestId('add-questions').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Search' }).fill(tag);
    const checks = dialog.getByTestId('picker-check');
    await expect(checks).toHaveCount(2);
    await checks.nth(0).check();
    await checks.nth(1).check();
    await dialog.getByTestId('picker-add').click();
    const rows = page.getByTestId('exam-question');
    await expect(rows).toHaveCount(2);
    const firstText = await rows.nth(0).innerText();

    // Drag question 2 above question 1.
    await drag(page, rows.nth(1).getByRole('button', { name: 'Drag to reorder' }), rows.nth(0));
    await expect(rows.nth(1)).toContainText(firstText.split('\n')[1] ?? firstText.slice(2, 20));
    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/structure') && r.request().method() === 'PUT',
    );
    await page.getByTestId('save-structure').click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByTestId('save-structure')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('exam-question').nth(1)).toContainText(
      firstText.split('\n')[1] ?? '',
    );
    await ctx.close();
  });

  test('schedule, access rules with live preview, publish', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${examUrl}?tab=settings`);
    await page.getByTestId('window-start').fill(wall(-HOUR));
    await page.getByTestId('window-end').fill(wall(3 * HOUR));
    await page.getByTestId('results-release').fill(wall(4 * HOUR));
    await page.getByTestId('save-settings').click();
    await expect(page.getByTestId('save-settings')).toHaveCount(0);

    await page.getByTestId('tab-access').click();
    await page.getByTestId('access-OPT_OUT').click();
    const before = await page.getByTestId('access-preview').innerText();
    await page.getByTestId('access-tag').filter({ hasText: 'Debtor' }).click();
    await expect(page.getByTestId('access-preview')).not.toHaveText(before); // live count drops
    await expect(page.getByTestId('access-preview')).toContainText('can take this exam');
    await page.getByTestId('save-access').click();
    await expect(page.getByTestId('save-access')).toHaveCount(0);

    await expect(page.getByTestId('publish-issues')).toHaveCount(0);
    await page.getByTestId('publish').click();
    await expect(page.getByText('Open now').first()).toBeVisible();
    await ctx.close();
  });

  test('candidates see the exam only if it is enabled for them', async ({ browser }) => {
    const ok = await (await browser.newContext()).newPage();
    await signInCandidate(ok, 'sara.ahmadi');
    const card = ok.getByTestId('candidate-exam').filter({ hasText: title });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Closes in');
    await expect(card).toContainText('GMT+3:30');
    await card.getByRole('link', { name: /Details/ }).click();
    await expect(ok.getByRole('heading', { name: title })).toBeVisible();
    await expect(ok.getByText('Each correct answer +1.50, wrong -0.40, blank 0.00')).toBeVisible();

    const debtor = await (await browser.newContext()).newPage();
    await signInCandidate(debtor, 'hossein.mohammadi'); // tagged Debtor → excluded
    await expect(debtor.getByTestId('candidate-exam').filter({ hasText: title })).toHaveCount(0);
  });

  test('relaunch in a few clicks: copy the exam, then delete the draft copy', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/exams`);
    await page.getByTestId('new-exam').click();
    await page.getByTestId('mode-copy').click();
    await page.getByTestId('copy-source').selectOption({ label: title });
    await page.getByTestId('create-exam').click();
    await expect(page.getByRole('heading', { name: `Copy of ${title}` })).toBeVisible();
    await expect(page.getByTestId('exam-question')).toHaveCount(2);
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/admin\/exams$/);
    await ctx.close();
  });
});
