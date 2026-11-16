import { expect, test, type Page } from '@playwright/test';
import { ADMIN_URL, DESIGNER_STATE } from './env';
import { makePng } from './png';

const PNG = makePng(320, 200);

async function addFormula(page: Page, opts: { block?: boolean; latex: string }) {
  await page
    .getByTestId('stem-editor')
    .locator('xpath=ancestor::div[contains(@class,"overflow-hidden")]')
    .getByRole('button', { name: opts.block ? 'Formula on its own line' : 'Formula (Ctrl+M)' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'LaTeX' }).click();
  await dialog.getByTestId('latex-input').fill(opts.latex);
  await expect(dialog.getByTestId('math-preview').locator('.katex')).toBeVisible();
  await dialog.getByTestId('math-save').click();
  await expect(dialog).toHaveCount(0);
}

test.describe('question bank (Stage 2)', () => {
  test.use({ storageState: DESIGNER_STATE });

  test('designer authors a math/physics/chemistry question with an image; it round-trips', async ({
    page,
  }) => {
    const origin = new URL(ADMIN_URL).origin;
    const foreign: string[] = [];
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== origin)
        foreign.push(u);
    });

    await page.goto(`${ADMIN_URL}/question-bank/new`);
    const stem = page.getByTestId('stem-editor');
    await stem.click();
    await page.keyboard.type('I am Mani. A ball has velocity ');

    // Visual (MathLive) tab: type with the keyboard, check the KaTeX preview, then insert.
    await page.keyboard.press('Control+m');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('mathfield')).toBeVisible();
    await dialog.getByTestId('mathfield').click();
    await page.keyboard.type('v^2');
    await expect(dialog.getByTestId('math-preview').locator('.katex')).toBeVisible();
    await dialog.getByRole('tab', { name: 'LaTeX' }).click();
    await expect(dialog.getByTestId('latex-input')).toHaveValue(/v\^\{?2\}?/);
    await dialog.getByTestId('math-save').click();
    await expect(dialog).toHaveCount(0);

    await stem.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' and f is ');
    await addFormula(page, { latex: 'f(x) = x^2 + 5x' });
    await addFormula(page, { block: true, latex: '\\ce{2H2 + O2 -> 2H2O}' });

    await page
      .getByTestId('image-file')
      .first()
      .setInputFiles({ name: 'diagram.png', mimeType: 'image/png', buffer: PNG });
    await expect(stem.getByTestId('editor-image')).toBeVisible();
    await stem.getByPlaceholder('Describe the image (alt text)').fill('Inclined plane');

    for (const l of ['A', 'B', 'C', 'D', 'E']) {
      await page.getByTestId(`option-${l}-editor`).click();
      await page.keyboard.type(`${l}: ${l.charCodeAt(0) - 60} m/s.`);
    }
    await page.getByTestId('correct-C').click();
    await page.getByTestId('explanation-editor').click();
    await page.keyboard.type('Energy is conserved.');

    await page.getByTestId('save-question').click();
    await expect(page).toHaveURL(/\/question-bank\/[0-9a-f-]{36}$/);

    // Reload from the server and check the candidate-view preview.
    await page.reload();
    const preview = page.getByTestId('question-preview');
    await expect(preview.locator('.katex')).toHaveCount(3); // v^2, f(x) and the mhchem block
    await expect(preview.locator('img')).toHaveAttribute('alt', 'Inclined plane');
    await expect(preview.locator('img')).toHaveJSProperty('complete', true);
    expect(
      await preview.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth),
    ).toBeGreaterThan(0);
    await expect(preview.getByText('Energy is conserved.')).toBeVisible();

    // G2 inside rendered question content: the period of "I am Mani." stays right of "Mani".
    const ok = await preview
      .locator('.rich-content p')
      .first()
      .evaluate((p) => {
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        const text = walker.nextNode() as Text;
        const idx = text.data.indexOf('I am Mani.');
        const rect = (i: number) => {
          const r = document.createRange();
          r.setStart(text, i);
          r.setEnd(text, i + 1);
          return r.getBoundingClientRect();
        };
        const dot = rect(idx + 9);
        return [0, 2, 3, 5, 6, 7, 8].every((k) => rect(idx + k).right <= dot.left + 0.5);
      });
    expect(ok).toBe(true);

    // Listed and searchable in the bank.
    await page.goto(`${ADMIN_URL}/question-bank?q=velocity`);
    await expect(page.getByTestId('question-row').first()).toContainText('I am Mani.');

    expect(foreign, 'no foreign requests (MathLive fonts are self-hosted)').toEqual([]);
  });

  test('editing content creates a new version; old version stays viewable', async ({ page }) => {
    await page.goto(`${ADMIN_URL}/question-bank?q=velocity`);
    await page.getByTestId('question-row').first().click();
    await expect(page.getByText(/^v\d+ · updated/)).toBeVisible();
    const before = Number(
      (await page.getByText(/^v\d+ · updated/).textContent())!.match(/^v(\d+)/)![1],
    );
    await page.getByTestId('explanation-editor').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Edited.');
    await page.getByTestId('save-question').click();
    await expect(page.getByText(`v${before + 1} · updated`)).toBeVisible();
    await page.getByRole('button', { name: `v${before}`, exact: true }).click();
    await expect(page.getByRole('dialog').getByText('Energy is conserved.')).toBeVisible();
    await expect(page.getByRole('dialog').getByText('Edited.')).toHaveCount(0);
  });
});

test.describe('options (CR2: 3 to 7, automatic labels)', () => {
  test.use({ storageState: DESIGNER_STATE });

  test('add and remove options, reorder, strip a pasted "A." label, 3–7 limits, correct answer follows the option', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await page.getByTestId('stem-editor').click();
    await page.keyboard.type('Which option count works? I am Mani.');

    // Default: five options labelled A–E; the F button exists until seven options.
    for (const l of ['A', 'B', 'C', 'D', 'E'])
      await expect(page.getByTestId(`option-${l}-editor`)).toBeVisible();
    await expect(page.getByTestId('option-F-editor')).toHaveCount(0);
    await page.getByTestId('add-option').click();
    await page.getByTestId('add-option').click();
    await expect(page.getByTestId('option-G-editor')).toBeVisible();
    await expect(page.getByTestId('add-option')).toBeDisabled(); // 7 is the maximum

    const type = async (l: string, text: string) => {
      await page.getByTestId(`option-${l}-editor`).click();
      await page.keyboard.type(text);
    };
    await type('A', 'A. first');
    await type('B', 'second');
    await type('C', 'third');
    await type('D', 'fourth');
    await type('E', 'fifth');
    await type('F', 'sixth');
    await type('G', 'seventh');

    // A pasted label is offered for removal and the text stays.
    await page.getByTestId('strip-label-A').click();
    await expect(page.getByTestId('strip-label-A')).toHaveCount(0);
    await expect(page.getByTestId('option-A-editor')).toContainText('first');
    await expect(page.getByTestId('option-A-editor')).not.toContainText('A.');

    // Mark "third" (C) correct, then remove option A: "third" becomes B and stays correct.
    await page.getByTestId('correct-C').click();
    await page.getByTestId('remove-option-A').click();
    await expect(page.getByTestId('option-G-editor')).toHaveCount(0);
    await expect(page.getByTestId('option-B-editor')).toContainText('third');
    await expect(page.getByTestId('correct-B')).toHaveAttribute('aria-pressed', 'true');

    // Shrink to the minimum of three: the remove buttons switch off.
    for (const l of ['F', 'E', 'D']) await page.getByTestId('remove-option-' + l).click();
    await expect(page.getByTestId('option-D-editor')).toHaveCount(0);
    await expect(page.getByTestId('remove-option-C')).toBeDisabled();

    await page.getByTestId('save-question').click();
    await expect(page).toHaveURL(/\/question-bank\/[0-9a-f-]{36}$/);
    await page.reload();
    const preview = page.getByTestId('question-preview');
    const items = preview.locator('li');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText('A.'); // labels are derived: A. B. C.
    await expect(items.nth(1)).toContainText('B.');
    await expect(items.nth(2)).toContainText('C.');
    await expect(items.nth(0)).toContainText('second');
    await expect(items.nth(1)).toContainText('third');
    await expect(page.getByTestId('correct-B')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('question images', () => {
  test.use({ storageState: DESIGNER_STATE });

  /** Fires a real paste / drop event carrying an image file on an editor. */
  async function sendImage(page: Page, testId: string, kind: 'paste' | 'drop', png: Buffer) {
    await page.getByTestId(testId).evaluate(
      (el, { bytes, kind }) => {
        const file = new File([new Uint8Array(bytes)], 'screenshot.png', { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        if (kind === 'paste') {
          (el as HTMLElement).focus();
          el.dispatchEvent(
            new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
          );
        } else {
          const r = el.getBoundingClientRect();
          const at = {
            clientX: r.left + 10,
            clientY: r.top + 10,
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          };
          el.dispatchEvent(new DragEvent('dragover', at));
          el.dispatchEvent(new DragEvent('drop', at));
        }
      },
      { bytes: [...png], kind },
    );
  }

  test('an image can be added to the question by button, paste or drag & drop, and is saved', async ({
    page,
  }) => {
    await page.goto(`${ADMIN_URL}/question-bank/new`);
    await expect(page.getByRole('button', { name: /Insert image/ }).first()).toContainText('Image');

    await page.getByTestId('stem-editor').click();
    await page.keyboard.type('Which graph matches the screenshot below?');
    await sendImage(page, 'stem-editor', 'paste', makePng(200, 120, [200, 40, 40]));
    await expect(page.getByTestId('stem-editor').getByTestId('editor-image')).toHaveCount(1);

    await sendImage(page, 'option-A-editor', 'drop', makePng(80, 80, [40, 160, 40]));
    await expect(page.getByTestId('option-A-editor').getByTestId('editor-image')).toHaveCount(1);

    for (const l of ['B', 'C', 'D', 'E']) {
      await page.getByTestId(`option-${l}-editor`).click();
      await page.keyboard.type(`Graph ${l}`);
    }
    await page.getByTestId('save-question').click();
    await expect(page).toHaveURL(/\/question-bank\/[0-9a-f-]{36}$/);
    await page.reload();
    const preview = page.getByTestId('question-preview');
    await expect(preview.locator('img')).toHaveCount(2);
    for (const img of await preview.locator('img').all()) {
      expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(
        true,
      );
    }
  });
});
