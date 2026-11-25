import { expect, test } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL } from './env';

/** Launch: the admin designs an exam from the question bank (select all / pick at random) and can export it whole. */
const tag = `cmp${Date.now().toString(36)}`;
const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

test.describe.serial('exam from the bank', () => {
  test.beforeAll(async () => {
    const { ctx } = await apiContext(ADMIN_URL, ADMIN_STATE);
    const topics = await (await ctx.get('/api/v1/admin/topics')).json();
    const topicId = topics.find(
      (t: { parentId: string | null; archived: boolean }) => !t.parentId && !t.archived,
    ).id;
    for (let n = 1; n <= 6; n++) {
      const r = await ctx.post('/api/v1/admin/questions', {
        data: {
          topicId,
          status: 'READY',
          stem: doc(`Compose question ${n} ${tag}`),
          options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ body: doc(label) })),
          correctIndex: 1,
        },
      });
      expect(r.status()).toBe(201);
    }
    await ctx.dispose();
  });

  test('select all, clear, and pick N at random from the bank; add them to a new exam', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/exams`);
    await page.getByTestId('new-exam').click();
    await page.getByTestId('mode-blank').click();
    await page.getByTestId('exam-title').fill(`Compose ${tag}`);
    await page.getByTestId('create-exam').click();
    await expect(page).toHaveURL(/\/admin\/exams\/[0-9a-f-]{36}$/);

    await page.getByTestId('new-section-topic').click();
    await page.getByTestId('topic-option').nth(0).click();
    await page.getByTestId('add-section').click();
    await page.getByTestId('add-questions').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Search' }).fill(tag);
    const checks = dialog.getByTestId('picker-check');
    await expect(checks).toHaveCount(6);

    await dialog.getByTestId('picker-select-all').click();
    await expect(dialog.getByTestId('picker-add')).toContainText('6');
    await dialog.getByRole('button', { name: 'Clear selection' }).click();
    await expect(dialog.getByTestId('picker-add')).toBeDisabled();

    await dialog.getByTestId('picker-random-n').fill('3');
    await dialog.getByTestId('picker-random').click();
    await expect(dialog.getByTestId('picker-add')).toContainText('3');
    await dialog.getByTestId('picker-add').click();
    await expect(page.getByTestId('exam-question')).toHaveCount(3);
    await ctx.close();
  });
});
