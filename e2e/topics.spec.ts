import { expect, test, type Page } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, DESIGNER_STATE } from './env';

const tag = Date.now().toString(36);
const course = `E2E Course ${tag}`;
const other = `E2E Other ${tag}`;
const chapter = `Chapter ${tag}`;
const leaf = `Leaf ${tag}`;
const questionText = `Topic tree question ${tag}`;

const row = (page: Page, name: string) =>
  page.locator(`[data-testid="topic-row"][data-topic-name="${name}"]`);
const count = (page: Page, name: string) => row(page, name).getByTestId('topic-count');

async function createTopic(page: Page, trigger: ReturnType<Page['locator']>, name: string) {
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('topic-name').fill(name);
  await dialog.getByTestId('topic-save').click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, name)).toBeVisible();
}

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
  await page.waitForTimeout(200);
}

test.describe.serial('topic tree (Stage 2B, CR-01 §4)', () => {
  test('Super Admin builds a tree; counts and the bank filter cover the subtree', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/topics`);
    await expect(page.getByRole('heading', { name: 'Topics' })).toBeVisible();
    // The default IMAT topics are seeded as ordinary topics.
    await expect(row(page, 'Biology')).toBeVisible();

    await createTopic(page, page.getByTestId('topic-new-root'), course);
    await createTopic(page, row(page, course).getByTestId('topic-add-child'), chapter);
    await createTopic(page, row(page, chapter).getByTestId('topic-add-child'), leaf);
    await createTopic(page, page.getByTestId('topic-new-root'), other);

    // A question on the leaf shows up in every ancestor's count.
    const { ctx: api } = await apiContext(ADMIN_URL, ADMIN_STATE);
    const topics = await (await api.get('/api/v1/admin/topics')).json();
    const leafId = topics.find((t: { name: string }) => t.name === leaf).id as string;
    const doc = (text: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    const made = await api.post('/api/v1/admin/questions', {
      data: {
        topicId: leafId,
        status: 'READY',
        stem: doc(questionText),
        options: ['A', 'B', 'C', 'D', 'E'].map((l) => ({ body: doc(l) })),
        correctIndex: 0,
      },
    });
    expect(made.status()).toBe(201);
    await page.reload();
    await expect(count(page, course)).toHaveText('1');
    await expect(count(page, chapter)).toHaveText('1');
    await expect(count(page, leaf)).toHaveText('1');
    await expect(count(page, other)).toHaveText('0');

    // Bank filter by the top-level topic finds the leaf's question (whole subtree) and shows counts.
    await page.goto(`${ADMIN_URL}/question-bank`);
    await page.getByTestId('filter-topic').click();
    await page.getByTestId('filter-topic-search').fill(course);
    const option = page.locator(`[data-testid="topic-option"][data-topic-name="${course}"]`);
    await expect(option).toContainText('1');
    await option.click();
    await expect(page.getByTestId('question-row')).toHaveCount(1);
    await expect(page.getByTestId('question-row')).toContainText(questionText);
    await ctx.close();
  });

  test('designer picks a topic in the editor and the last choice is remembered', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: DESIGNER_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await page.getByTestId('editor-topic').click();
    await page.getByTestId('editor-topic-search').fill(leaf);
    // Search keeps the ancestors so the position stays readable.
    await expect(page.getByTestId('topic-option')).toHaveCount(3);
    await page.locator(`[data-testid="topic-option"][data-topic-name="${leaf}"]`).click();
    await expect(page.getByTestId('editor-topic')).toContainText(
      `${course} › ${chapter} › ${leaf}`,
    );

    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await expect(page.getByTestId('editor-topic')).toContainText(leaf);

    // Designers can look at the tree but not change it.
    await page.goto(`${ADMIN_URL}/topics`);
    await expect(row(page, course)).toBeVisible();
    await expect(page.getByTestId('topic-new-root')).toHaveCount(0);
    await expect(page.getByTestId('topic-edit')).toHaveCount(0);
    await ctx.close();
  });

  test('rename, move (dialog and drag & drop), archive and delete rules', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/topics`);

    // Rename.
    const renamed = `${other} renamed`;
    await row(page, other).getByTestId('topic-edit').click();
    await page.getByTestId('topic-name').fill(renamed);
    await page.getByTestId('topic-save').click();
    await expect(row(page, renamed)).toBeVisible();

    // Move the chapter (with its leaf and question) to the renamed topic via "Move to…".
    await row(page, chapter).getByTestId('topic-move').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByTestId('topic-move-target').click();
    await dialog.getByTestId('topic-move-target-search').fill(renamed);
    await dialog.locator(`[data-testid="topic-option"][data-topic-name="${renamed}"]`).click();
    await dialog.getByTestId('topic-move-confirm').click();
    await expect(dialog).toHaveCount(0);
    await expect(count(page, course)).toHaveText('0');
    await expect(count(page, renamed)).toHaveText('1');

    // Drag it back under the course (drop on the row = nest).
    await drag(
      page,
      row(page, chapter).getByRole('button', { name: new RegExp(`Drag ${chapter}`) }),
      row(page, course),
    );
    await expect(count(page, course)).toHaveText('1');
    await expect(count(page, renamed)).toHaveText('0');

    // A topic with sub-topics/questions cannot be deleted; an empty one can.
    await expect(row(page, course).getByTestId('topic-delete')).toBeDisabled();
    await expect(row(page, leaf).getByTestId('topic-delete')).toBeDisabled();
    await expect(row(page, renamed).getByTestId('topic-delete')).toBeEnabled();
    await row(page, renamed).getByTestId('topic-delete').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(row(page, renamed)).toHaveCount(0);

    // Archive hides the whole branch from the pickers; "show archived" brings it back.
    await row(page, course).getByTestId('topic-archive').click();
    await expect(row(page, course)).toHaveCount(0);
    await page.getByLabel('Show archived topics').check();
    await expect(row(page, leaf)).toBeVisible();
    await expect(row(page, course)).toContainText('archived');
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await page.getByTestId('editor-topic').click();
    await page.getByTestId('editor-topic-search').fill(course);
    await expect(page.getByTestId('topic-option')).toHaveCount(0);

    // Restore so the tree is left tidy for later runs.
    await page.goto(`${ADMIN_URL}/topics`);
    await page.getByLabel('Show archived topics').check();
    await row(page, course).getByTestId('topic-archive').click();
    await expect(row(page, course)).not.toContainText('archived');
    await ctx.close();
  });
});
