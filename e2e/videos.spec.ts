import * as path from 'node:path';
import { expect, test } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_STATE, CANDIDATE_URL } from './env';

/** Real ffmpeg, real HLS + AES-128, real player. `fixtures/sample.mp4` is a 14 s 720p test pattern. */
const tag = Date.now().toString(36);
const title = `E2E analysis ${tag}`;
const sample = path.resolve(__dirname, 'fixtures', 'sample.mp4');

test.describe.serial('exam-analysis video (Stage 7, CR-01 §8)', () => {
  test('Super Admin uploads; ffmpeg turns it into protected HLS; publish; candidate watches with the watermark', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { ctx: api } = await apiContext(ADMIN_URL, ADMIN_STATE);
    const me = await (
      await (await apiContext(CANDIDATE_URL, CANDIDATE_STATE)).ctx.get('/api/v1/auth/me')
    ).json();
    // A throw-away tag, given to the signed-in demo candidate.
    const tagName = `e2e-video-${tag}`;
    const created = await api.post('/api/v1/admin/tags', { data: { name: tagName } });
    expect(created.status()).toBe(201);
    const accessTag = (await created.json()).id as string;
    const assigned = await api.post('/api/v1/admin/users/bulk-tags', {
      data: { userIds: [me.user.id], tagIds: [accessTag], action: 'add' },
    });
    expect(assigned.status()).toBe(200);

    const ctx = await browser.newContext({ storageState: ADMIN_STATE });
    const page = await ctx.newPage();
    await page.goto(`${ADMIN_URL}/videos`);
    await expect(page.getByRole('heading', { name: 'Videos', exact: true })).toBeVisible();
    await expect(page.getByTestId('wm-template')).toHaveValue(/\{full_name\}.*\{national_id\}/);

    await page.getByTestId('video-upload').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByTestId('video-file').setInputFiles(sample);
    await dialog.getByTestId('video-title').fill(title);
    await dialog.getByRole('checkbox', { name: tagName }).check();
    await dialog.getByTestId('video-send').click();
    await expect(dialog).toHaveCount(0, { timeout: 60_000 });

    const row = page.locator(`[data-testid="video-row"][data-video-title="${title}"]`);
    await expect(row.getByTestId('video-status')).toHaveText('Ready', { timeout: 150_000 });
    // Not published yet: the candidate sees nothing.
    const cand = await browser.newContext({ storageState: CANDIDATE_STATE });
    const cpage = await cand.newPage();
    await cpage.goto(`${CANDIDATE_URL}/videos`);
    await expect(cpage.getByTestId('video-card').filter({ hasText: title })).toHaveCount(0);

    await row.getByTestId('video-publish').click();
    await expect(row).toContainText('Published');

    await cpage.reload();
    await cpage.getByTestId('video-card').filter({ hasText: title }).click();
    await expect(cpage.getByTestId('video-notice')).toContainText('national ID');
    const wm = cpage.getByTestId('video-watermark');
    await expect(wm).toBeVisible();

    // The player really decodes the encrypted stream: the video gets a size and moves forward.
    const el = cpage.getByTestId('video-el');
    await expect
      .poll(async () => el.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 30_000 })
      .toBeGreaterThan(0);
    await el.evaluate((v: HTMLVideoElement) => {
      v.muted = true;
      return v.play();
    });
    await expect
      .poll(async () => el.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 30_000 })
      .toBeGreaterThan(1);

    // Watermark: drawn (not blank) on the canvas; no download link / media URL in the page.
    const painted = await wm.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return true;
      return false;
    });
    expect(painted).toBe(true);
    const html = await cpage.content();
    expect(html).not.toMatch(/\.mp4|\.m3u8|\.ts"/);
    expect(
      await cpage
        .getByTestId('video-box')
        .evaluate((e) => (e as HTMLElement).oncontextmenu === null),
    ).toBe(true);

    // Hiding the watermark stops the video.
    await wm.evaluate((c: HTMLCanvasElement) => (c.style.display = 'none'));
    await expect(cpage.getByTestId('video-error')).toContainText('watermark', { timeout: 5_000 });

    // Clean up.
    await row.getByTestId('video-delete').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(row).toHaveCount(0);
    await ctx.close();
    await cand.close();
  });
});
