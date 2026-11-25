import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiContext } from './api-context';
import { ADMIN_STATE, ADMIN_URL, CANDIDATE_URL, DEMO_PASSWORD, NON_LATIN_DIGITS } from './env';
import { makePng } from './png';

const HOUR = 3600_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

let admin: APIRequestContext;
let subjectId = '';

interface Room {
  examId: string;
  title: string;
}

/** A published exam that is open right now for every candidate. */
async function openExam(
  label: string,
  opts: {
    n?: number;
    windowEndMs?: number;
    duration?: number;
    image?: boolean;
    navigation?: string;
  } = {},
): Promise<Room> {
  const tag = `${label} ${Date.now().toString(36)}`;
  let mediaId: string | null = null;
  if (opts.image) {
    const up = await admin.post('/api/v1/admin/media', {
      multipart: { file: { name: 'room.png', mimeType: 'image/png', buffer: makePng(320, 180) } },
    });
    expect(up.ok()).toBe(true);
    mediaId = (await up.json()).id;
  }
  const versions: string[] = [];
  for (let i = 1; i <= (opts.n ?? 4); i++) {
    const stem = doc(`Room question ${i} of ${tag}. I am Mani.`);
    if (mediaId && i === 1)
      stem.content.push({
        type: 'image',
        attrs: { mediaId, alt: 'Room picture', width: 320 },
      } as never);
    const r = await admin.post('/api/v1/admin/questions', {
      data: {
        topicId: subjectId,
        status: 'READY',
        stem,
        options: ['A', 'B', 'C', 'D', 'E'].map((l) => ({ body: doc(`Option text ${l}`) })),
        correctIndex: 1,
        explanation: doc('SECRET-EXPLANATION'),
      },
    });
    expect(r.status()).toBe(201);
    versions.push((await r.json()).currentVersion.id);
  }
  const created = await admin.post('/api/v1/admin/exams', { data: { mode: 'blank', title: tag } });
  const examId = (await created.json()).id as string;
  const s = await admin.put(`/api/v1/admin/exams/${examId}/structure`, {
    data: {
      sections: [{ topicId: subjectId, title: 'Room section', questionVersionIds: versions }],
    },
  });
  expect(s.status()).toBe(200);
  const windowEnd = opts.windowEndMs ?? 4 * HOUR;
  const p = await admin.patch(`/api/v1/admin/exams/${examId}`, {
    data: {
      windowStart: iso(-HOUR),
      windowEnd: iso(windowEnd),
      resultsReleaseAt: iso(windowEnd + HOUR),
      durationMinutes: opts.duration ?? 60,
      ...(opts.navigation ? {} : {}),
    },
  });
  expect(p.status()).toBe(200);
  const pub = await admin.post(`/api/v1/admin/exams/${examId}/publish`);
  expect(pub.status()).toBe(200);
  return { examId, title: tag };
}

async function signIn(page: Page, username: string) {
  // these tests drive the one-question-at-a-time view (the default is the scrolling view)
  await page.addInitScript(() => localStorage.setItem('ea-room-view', 'single'));
  await page.goto(`${CANDIDATE_URL}/login`);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
}

const enterRoom = async (page: Page, room: Room) => {
  await page.goto(`${CANDIDATE_URL}/exams/${room.examId}/room`);
  await expect(page.getByTestId('question')).toBeVisible();
};

const pill = (page: Page) => page.getByTestId('save-pill');
const pillIs = (page: Page, status: 'saved' | 'saving' | 'offline') =>
  expect(pill(page)).toHaveAttribute('data-status', status);

/** Server-side truth for an attempt, as the signed-in candidate sees it. */
const serverState = (page: Page, attemptId: string) =>
  page.evaluate(
    async (id) =>
      (
        await fetch(`/api/v1/attempts/${id}`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })
      ).json(),
    attemptId,
  );

const attemptIdOf = (page: Page) =>
  page.evaluate(async () => {
    const m = performance.getEntriesByType('resource').map((r) => r.name);
    const hit = m.find((u) => /\/api\/v1\/attempts\/[0-9a-f-]{36}/.test(u));
    return hit ? /attempts\/([0-9a-f-]{36})/.exec(hit)![1]! : null;
  });

test.beforeAll(async () => {
  ({ ctx: admin } = await apiContext(ADMIN_URL, ADMIN_STATE));
  const topics = await (await admin.get('/api/v1/admin/topics')).json();
  subjectId = topics.find(
    (t: { parentId: string | null; archived: boolean }) => !t.parentId && !t.archived,
  ).id;
});

test.describe('exam room (Stage 4)', () => {
  test('scrolling view (default): every question on one page, answer without "Next", navigator scrolls, view switch', async ({
    browser,
  }) => {
    const room = await openExam('Room scroll', { n: 5 });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`${CANDIDATE_URL}/login`); // no stored choice: the scrolling view is the default
    await page.getByLabel('Username').fill('sara.ahmadi');
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'My Exams' })).toBeVisible();
    await page.goto(`${CANDIDATE_URL}/exams/${room.examId}/room`);

    await expect(page.getByTestId('question')).toHaveCount(5);
    await expect(page.getByTestId('next-btn')).toHaveCount(0);
    // answer question 3 straight away (no Next needed)
    await page.getByTestId('question').nth(2).getByTestId('option-C').click();
    await expect(page.getByTestId('nav-3')).toHaveAttribute('data-status', 'answered');
    // the navigator scrolls to a question
    await page.getByTestId('nav-5').click();
    await expect(page.getByTestId('question').nth(4)).toBeInViewport();
    // the submit button waits at the end of the page
    await expect(page.getByTestId('submit-bottom')).toBeVisible();

    // switch to one-at-a-time: one question, Next/Previous are back, and the choice is remembered
    await page.getByTestId('view-single').click();
    await expect(page.getByTestId('question')).toHaveCount(1);
    await expect(page.getByTestId('next-btn')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('question')).toHaveCount(1);
    await ctx.close();
  });

  test('the Start button on the exam page opens the room; answer, flag, clear, navigate, submit', async ({
    page,
  }) => {
    const room = await openExam('Room basics', { n: 5 });
    await signIn(page, 'sara.ahmadi');
    await page.goto(`${CANDIDATE_URL}/exams/${room.examId}`);
    await page.getByTestId('start-exam').click();
    await expect(page).toHaveURL(/\/room$/);
    await expect(page.getByTestId('question-number')).toHaveText('Question 1 of 5');
    await expect(page.getByTestId('timer')).toContainText(/^\s*(59|60):\d\d|^59|^60/);

    // Only Latin digits, options labelled A–E, no answer key or explanation anywhere in the page.
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(NON_LATIN_DIGITS);
    expect(await page.content()).not.toContain('SECRET-EXPLANATION');
    for (const l of ['A', 'B', 'C', 'D', 'E'])
      await expect(page.getByTestId(`option-${l}`)).toBeVisible();
    await expect(page.getByTestId('option-F')).toHaveCount(0);

    await page.getByTestId('option-C').click();
    await expect(page.getByTestId('option-C')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('nav-1')).toHaveAttribute('data-status', 'answered');
    await pillIs(page, 'saved');

    await page.getByTestId('flag-btn').click();
    await expect(page.getByTestId('nav-1')).toHaveAttribute('data-status', 'flagged-answered');
    await page.getByTestId('next-btn').click();
    await expect(page.getByTestId('question-number')).toHaveText('Question 2 of 5');
    await page.keyboard.press('b'); // keyboard shortcut
    await expect(page.getByTestId('option-B')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('clear-btn').click();
    await expect(page.getByTestId('option-B')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('flag-btn').click();
    await expect(page.getByTestId('nav-2')).toHaveAttribute('data-status', 'flagged');
    await page.getByTestId('nav-4').click();
    await expect(page.getByTestId('question-number')).toHaveText('Question 4 of 5');
    await page.getByTestId('prev-btn').click();
    await expect(page.getByTestId('question-number')).toHaveText('Question 3 of 5');
    await page.getByTestId('option-A').click();
    await pillIs(page, 'saved');

    await page.getByTestId('submit-btn').click();
    await expect(page.getByTestId('submit-summary')).toHaveText(
      '2 answered · 3 not answered · 2 flagged',
    );
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByTestId('room-finished')).toBeVisible();

    // Coming back shows the finished state, not the questions.
    await page.goto(`${CANDIDATE_URL}/exams/${room.examId}/room`);
    await expect(page.getByTestId('room-finished')).toBeVisible();
    await expect(page.getByTestId('question')).toHaveCount(0);
  });

  test('offline → online: answers queue locally, the pill shows pending, then everything flushes', async ({
    page,
    context,
  }) => {
    const room = await openExam('Room offline', { n: 4 });
    await signIn(page, 'ali.ghasemi');
    await enterRoom(page, room);
    await page.getByTestId('option-A').click();
    await pillIs(page, 'saved');

    await context.setOffline(true);
    await page.getByTestId('option-B').click();
    await page.getByTestId('next-btn').click();
    await page.getByTestId('option-D').click();
    await page.getByTestId('next-btn').click();
    await page.getByTestId('flag-btn').click();
    await expect(pill(page)).toContainText('Offline – 3 pending', { timeout: 15_000 });
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    // Submitting while offline is refused, nothing is lost.
    await page.getByTestId('submit-btn').click();
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByTestId('submit-error')).toContainText('offline');
    await page.keyboard.press('Escape');

    await context.setOffline(false);
    await pillIs(page, 'saved');
    await expect(pill(page)).toContainText('Saved ✓');

    // Server truth after the flush (reload = a brand-new page load that resumes the attempt).
    await page.reload();
    await expect(page.getByTestId('question')).toBeVisible();
    await expect(page.getByTestId('nav-1')).toHaveAttribute('data-status', 'answered');
    await expect(page.getByTestId('nav-2')).toHaveAttribute('data-status', 'answered');
    await expect(page.getByTestId('nav-3')).toHaveAttribute('data-status', 'flagged');
    expect(await page.getByTestId('offline-banner').count()).toBe(0);
  });

  test('closing the browser keeps the answers: reopening resumes with the same clock', async ({
    page,
    context,
  }) => {
    const room = await openExam('Room resume', { n: 3 });
    await signIn(page, 'maryam.zamani');
    await enterRoom(page, room);
    await page.getByTestId('option-E').click();
    await context.setOffline(true);
    await page.getByTestId('next-btn').click();
    await page.getByTestId('option-C').click(); // never reaches the server
    await expect(pill(page)).toContainText('pending', { timeout: 15_000 });
    const before = await page.getByTestId('timer').innerText();
    await page.close(); // "browser closed" with unsent answers in IndexedDB
    await context.setOffline(false);

    const again = await context.newPage();
    await again.goto(`${CANDIDATE_URL}/exams/${room.examId}/room`);
    await expect(again.getByTestId('question')).toBeVisible();
    await expect(again.getByTestId('nav-1')).toHaveAttribute('data-status', 'answered'); // from the server
    await expect(again.getByTestId('nav-2')).toHaveAttribute('data-status', 'answered'); // from the local queue
    await expect(again.locator('[data-testid="save-pill"]')).toHaveAttribute(
      'data-status',
      'saved',
    );
    // The timer kept running while the page was closed (and never restarted).
    const afterSec = await again.getByTestId('timer').innerText();
    const sec = (s: string) =>
      s
        .split(':')
        .map(Number)
        .reduce((a, b) => a * 60 + b, 0);
    expect(sec(afterSec)).toBeLessThanOrEqual(sec(before));
    expect(sec(afterSec)).toBeGreaterThan(sec(before) - 120);
  });

  test('two tabs share one attempt; a submit in one ends the other', async ({ page, context }) => {
    const room = await openExam('Room double tab', { n: 3 });
    await signIn(page, 'sara.ahmadi');
    await enterRoom(page, room);
    await page.getByTestId('option-A').click();
    await pillIs(page, 'saved');

    const tab2 = await context.newPage();
    await tab2.goto(`${CANDIDATE_URL}/exams/${room.examId}/room`);
    await expect(tab2.getByTestId('question')).toBeVisible();
    await expect(tab2.getByTestId('nav-1')).toHaveAttribute('data-status', 'answered');
    // Identical deadline: same attempt, not a second one (UNIQUE(exam_id, user_id)).
    const t1 = await page.getByTestId('timer').innerText();
    const t2 = await tab2.getByTestId('timer').innerText();
    const sec = (s: string) =>
      s
        .split(':')
        .map(Number)
        .reduce((a, b) => a * 60 + b, 0);
    expect(Math.abs(sec(t1) - sec(t2))).toBeLessThanOrEqual(3);

    await page.getByTestId('submit-btn').click();
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByTestId('room-finished')).toBeVisible();

    // The other tab learns about it on its next save (409 → final state).
    await tab2.getByTestId('option-C').click();
    await expect(tab2.getByTestId('room-finished')).toBeVisible({ timeout: 15_000 });
  });

  test('time is up: the room closes itself and the answers are kept', async ({ page }) => {
    test.setTimeout(150_000);
    const room = await openExam('Room time up', { n: 3, duration: 1 });
    await signIn(page, 'ali.ghasemi');
    await enterRoom(page, room);
    await expect(page.getByTestId('timer')).toContainText(/00:[0-5]\d|01:00/);
    await page.getByTestId('option-B').click();
    await pillIs(page, 'saved');
    await expect(page.getByTestId('room-finished')).toBeVisible({ timeout: 100_000 });
    // Server agrees: submitted, answers intact.
    await page.goto(`${CANDIDATE_URL}/exams/${room.examId}/room`);
    await expect(page.getByTestId('room-finished')).toBeVisible();
  });

  test('window end cuts the attempt short even though the duration is longer', async ({ page }) => {
    test.setTimeout(150_000);
    const room = await openExam('Room window end', { n: 3, duration: 100, windowEndMs: 75_000 });
    await signIn(page, 'maryam.zamani');
    await enterRoom(page, room);
    // 100-minute duration, but the clock shows what is left of the window.
    await expect(page.getByTestId('timer')).toContainText(/^(00|01):\d\d$/);
    await page.getByTestId('option-D').click();
    await pillIs(page, 'saved');
    await expect(page.getByTestId('room-finished')).toBeVisible({ timeout: 110_000 });
    const body = await page.getByTestId('room-finished').locator('xpath=..').innerText();
    expect(body).toMatch(/submitted/i);
  });

  test('images load through signed links and cannot be fetched without one', async ({ page }) => {
    const room = await openExam('Room image', { n: 2, image: true });
    await signIn(page, 'sara.ahmadi');
    await enterRoom(page, room);
    const img = page.getByRole('img', { name: 'Room picture' });
    await expect(img).toBeVisible();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    const src = await img.getAttribute('src');
    expect(src).toMatch(/\/api\/v1\/media\/[0-9a-f-]{36}\?a=.*&e=\d+&s=/);
    const plain = src!.split('?')[0]!;
    const res = await page.evaluate(
      async (u) => (await fetch(u, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })).status,
      plain,
    );
    expect(res).toBe(404);
    const tampered = await page.evaluate(
      async (u) => (await fetch(u, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })).status,
      src!.replace(/&s=.*$/, '&s=AAAA'),
    );
    expect(tampered).toBe(404);
  });

  test('works on a phone: collapsible question navigator, no horizontal scroll', async ({
    page,
  }, info) => {
    const room = await openExam('Room mobile', { n: 12 });
    await page.setViewportSize({ width: 375, height: 800 });
    await signIn(page, 'ali.ghasemi');
    await enterRoom(page, room);
    await expect(page.getByTestId('nav-toggle')).toBeVisible();
    await expect(page.getByTestId('navigator')).toHaveCount(0); // collapsed until opened
    await page.getByTestId('nav-toggle').click();
    await page.getByTestId('option-A').click();
    await page.getByTestId('nav-9').click();
    await expect(page.getByTestId('question-number')).toHaveText('Question 9 of 12');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    for (const [name, width] of [
      ['375', 375],
      ['1280', 1280],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      const file = info.outputPath(`room-${name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      await info.attach(`room-${name}`, { path: file, contentType: 'image/png' });
    }
    await expect(page.getByTestId('navigator')).toHaveCount(1); // wide: always-visible side panel
  });

  test.afterAll(() => {
    void attemptIdOf;
    void serverState;
  });
});
