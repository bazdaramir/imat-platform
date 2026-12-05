import { expect, test, type Page } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_URL, DESIGNER_STATE } from './env';

const tag = Date.now().toString(36);
const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

async function makeQuestions(texts: string[]): Promise<string[]> {
  const { ctx } = await apiContext(ADMIN_URL, DESIGNER_STATE);
  const topics = await (await ctx.get('/api/v1/admin/topics')).json();
  const topicId = topics.find(
    (t: { parentId: string | null; archived: boolean }) => !t.parentId && !t.archived,
  ).id;
  const ids: string[] = [];
  for (const text of texts) {
    const r = await ctx.post('/api/v1/admin/questions', {
      data: {
        topicId,
        status: 'READY',
        stem: doc(text),
        options: ['A', 'B', 'C', 'D', 'E'].map((l) => ({ body: doc(l) })),
        correctIndex: 0,
      },
    });
    expect(r.status()).toBe(201);
    ids.push((await r.json()).id);
  }
  return ids;
}

const search = async (page: Page, text: string) => {
  await page.getByPlaceholder(/Search question text/).fill(text);
};

test.describe.serial('question archive, bulk actions and the editor (Stage 2C)', () => {
  test.use({ storageState: DESIGNER_STATE });

  test('archive and restore from the bank; tabs show counts and the archive stays out of the way', async ({
    page,
  }) => {
    const [a] = await makeQuestions([`Archive me ${tag}`]);
    expect(a).toBeTruthy();
    await page.goto(`${ADMIN_URL}/question-bank`);
    await search(page, `Archive me ${tag}`);
    const rows = page.getByTestId('question-row');
    await expect(rows).toHaveCount(1);

    await page.getByTestId('row-archive').click();
    await expect(rows).toHaveCount(0); // gone from the working set
    await page.getByTestId('bank-tab-ARCHIVED').click();
    await expect(rows).toHaveCount(1);
    await expect(page.getByText('cannot be added to new exams')).toBeVisible();

    await page.getByTestId('row-restore').click();
    await expect(rows).toHaveCount(0);
    await page.getByTestId('bank-tab-active').click();
    await expect(rows).toHaveCount(1);
  });

  test('select several: archive them together, restore them together', async ({ page }) => {
    await makeQuestions([`Bulk one ${tag}`, `Bulk two ${tag}`, `Bulk three ${tag}`]);
    await page.goto(`${ADMIN_URL}/question-bank`);
    await search(page, `${tag}`);
    const rows = page.getByTestId('question-row');
    await expect(rows.filter({ hasText: 'Bulk' })).toHaveCount(3);

    await page.getByTestId('bank-select-all').check();
    await expect(page.getByTestId('bank-selected')).toContainText('selected');
    await page.getByTestId('bulk-archive').click();
    await expect(rows.filter({ hasText: 'Bulk' })).toHaveCount(0);

    await page.getByTestId('bank-tab-ARCHIVED').click();
    await expect(rows.filter({ hasText: 'Bulk' })).toHaveCount(3);
    await page.getByTestId('bank-select-all').check();
    await page.getByTestId('bulk-restore').click();
    await expect(rows.filter({ hasText: 'Bulk' })).toHaveCount(0);
    await page.getByTestId('bank-tab-active').click();
    await expect(rows.filter({ hasText: 'Bulk' })).toHaveCount(3);
  });

  test('the editor: 6 options, Ctrl+S (save & new), local backup and restore, archive button', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    const stem = page.getByTestId('stem-editor');
    await stem.click();
    await page.keyboard.type(`Six options ${tag}`);

    // More than five options: pick 6 (3–7 are possible) and fill them in.
    await expect(page.getByTestId('option-count')).toBeVisible();
    await page.getByTestId('option-count-6').click();
    for (const l of ['A', 'B', 'C', 'D', 'E', 'F']) {
      await page.getByTestId(`option-${l}-editor`).click();
      await page.keyboard.type(`opt ${l}`);
    }
    await page.getByTestId('correct-F').click();

    // Local backup: wait for it, "close" the tab, come back, restore.
    await page.waitForTimeout(2200);
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await expect(page.getByTestId('restore-banner')).toBeVisible();
    await page.getByTestId('restore-draft').click();
    await expect(page.getByTestId('option-F-editor')).toBeVisible();
    await expect(stem).toContainText(`Six options ${tag}`);

    // Ctrl+S = Save & new: the question is saved, a blank editor opens and the backup is cleared.
    const created = page.waitForResponse(
      (r) => r.request().method() === 'POST' && /\/admin\/questions$/.test(r.url()),
    );
    await page.keyboard.press('Control+s');
    const savedId = ((await (await created).json()) as { id: string }).id;
    await expect(page).toHaveURL(/\/question-bank\/new$/);
    await expect(page.getByTestId('stem-editor')).not.toContainText('Six options');
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await expect(page.getByTestId('restore-banner')).toHaveCount(0);

    // The saved question really has 6 options.
    await page.goto(`${ADMIN_URL}/question-bank/${savedId}`);
    await expect(page.getByTestId('save-state')).toContainText('All changes saved');
    await expect(page.getByTestId('option-F-editor')).toBeVisible();
    await expect(page.getByTestId('option-G-editor')).toHaveCount(0);

    // Unsaved edit → the state says so; the archive button saves and archives in one go.
    await page.getByTestId('option-A-editor').click();
    await page.keyboard.type(' edited');
    await expect(page.getByTestId('save-state')).not.toContainText('All changes saved');
    await page.getByTestId('archive-question').click();
    await expect(page.getByTestId('archived-banner')).toBeVisible();
    await page.getByTestId('archive-question').click(); // now "Restore from archive"
    await expect(page.getByTestId('archived-banner')).toHaveCount(0);

    // Save & new → a blank editor.
    await page.getByTestId('save-and-new').click();
    await expect(page).toHaveURL(/\/question-bank\/new$/);
    await expect(page.getByTestId('stem-editor')).not.toContainText('Six options');
  });

  test('leaving with unsaved changes asks first', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await page.getByTestId('stem-editor').click();
    await page.keyboard.type(`Unsaved ${tag}`);
    await page.getByTestId('editor-back').click();
    await expect(page.getByRole('dialog')).toContainText('Leave without saving');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/question-bank\/new$/);
    await page.getByTestId('editor-back').click();
    await page.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/\/question-bank$/);
  });
});
