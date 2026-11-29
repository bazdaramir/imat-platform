import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptStartDto, AttemptStateDto } from '@imat/shared';
import { RoomController, type RoomApi } from './controller';
import { formatCountdown, ServerClock } from './clock';
import { MemoryStore } from './store';

const A = 'att-1';
const iso = (ms: number) => new Date(ms).toISOString();

function startDto(over: Partial<AttemptStartDto> = {}): AttemptStartDto {
  return {
    attemptId: A,
    examId: 'ex-1',
    serverNow: iso(Date.now()),
    startedAt: iso(Date.now()),
    deadlineAt: iso(Date.now() + 3600_000),
    graceSeconds: 10,
    submittedAt: null,
    submitReason: null,
    contentRev: 0,
    answers: [],
    exam: {
      title: 'T',
      durationMinutes: 60,
      navigation: 'FREE',
      shuffleQuestions: false,
      shuffleOptions: false,
      questionCount: 2,
      sections: [
        {
          id: 's1',
          title: 'S',
          questions: [
            {
              id: 'q1',
              number: 1,
              stem: {},
              options: [
                { id: 'o1', body: {} },
                { id: 'o2', body: {} },
                { id: 'o3', body: {} },
              ],
            },
            {
              id: 'q2',
              number: 2,
              stem: {},
              options: [
                { id: 'p1', body: {} },
                { id: 'p2', body: {} },
                { id: 'p3', body: {} },
              ],
            },
          ],
        },
      ],
    },
    media: { attempt: A, expires: 9e9, signature: 'x' },
    ...over,
  };
}

function fakeApi(over: Partial<RoomApi> = {}) {
  const saved: { q: string; optionId: string | null; seq: number }[] = [];
  const api: RoomApi = {
    start: vi.fn(async () => startDto()),
    state: vi.fn(
      async () =>
        ({ ...startDto(), exam: undefined, media: undefined }) as unknown as AttemptStateDto,
    ),
    save: vi.fn(async (_a, q, b) => {
      saved.push({ q, optionId: b.optionId, seq: b.clientSeq });
      return {
        applied: true,
        answer: {
          examQuestionId: q,
          optionId: b.optionId,
          flagged: b.flagged,
          clientSeq: b.clientSeq,
        },
        serverNow: iso(Date.now()),
      };
    }),
    submit: vi.fn(
      async () =>
        ({
          ...startDto(),
          submittedAt: iso(Date.now()),
          submitReason: 'MANUAL',
        }) as AttemptStateDto,
    ),
    ...over,
  };
  return { api, saved };
}

const TIMERS = { debounceMs: 300, heartbeatMs: 30_000, maxBackoffMs: 4000 };
const netErr = () => Object.assign(new Error('offline'), { status: 0, code: 'NETWORK' });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function ready(api: RoomApi, store = new MemoryStore()) {
  const c = new RoomController(api, store, TIMERS);
  await c.load('ex-1');
  return { c, store };
}

describe('answering', () => {
  it('is optimistic, debounced and sends only the latest value per question', async () => {
    const { api, saved } = fakeApi();
    const { c } = await ready(api);
    c.setAnswer('q1', { optionId: 'o1' });
    c.setAnswer('q1', { optionId: 'o2' });
    c.setAnswer('q1', { optionId: 'o3' });
    expect(c.getSnapshot().answers.get('q1')?.optionId).toBe('o3'); // instantly visible
    expect(c.getSnapshot().pending).toBe(1);
    expect(c.getSnapshot().saveStatus).toBe('saving');
    expect(api.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(saved).toEqual([{ q: 'q1', optionId: 'o3', seq: 3 }]);
    expect(c.getSnapshot().pending).toBe(0);
    expect(c.getSnapshot().saveStatus).toBe('saved');
  });

  it('flag and clear keep the other half of the answer', async () => {
    const { api } = fakeApi();
    const { c } = await ready(api);
    c.setAnswer('q1', { optionId: 'o1' });
    c.setAnswer('q1', { flagged: true });
    c.setAnswer('q1', { optionId: null });
    const a = c.getSnapshot().answers.get('q1')!;
    expect(a).toMatchObject({ optionId: null, flagged: true, seq: 3 });
  });

  it('queues while offline, shows the pending count, and flushes in order on reconnect', async () => {
    let down = true;
    const saved: { q: string; optionId: string | null; seq: number }[] = [];
    const { api } = fakeApi({
      save: vi.fn(async (_a, q, b) => {
        if (down) throw netErr();
        saved.push({ q, optionId: b.optionId, seq: b.clientSeq });
        return { applied: true, answer: null, serverNow: iso(Date.now()) };
      }),
    });
    const { c, store } = await ready(api);
    c.setAnswer('q1', { optionId: 'o1' });
    c.setAnswer('q2', { optionId: 'p2' });
    await vi.advanceTimersByTimeAsync(300);
    expect(c.getSnapshot().saveStatus).toBe('offline');
    expect(c.getSnapshot().pending).toBe(2);
    expect(await store.list(A)).toHaveLength(2); // survives a reload

    down = false;
    c.onOnline();
    await vi.advanceTimersByTimeAsync(10);
    expect(saved.map((s) => s.q)).toEqual(['q1', 'q2']); // oldest first
    expect(c.getSnapshot()).toMatchObject({ pending: 0, saveStatus: 'saved' });
    expect(await store.list(A)).toHaveLength(0);
  });

  it('backs off between retries instead of hammering a dead network', async () => {
    const { api } = fakeApi({
      save: vi.fn(async () => {
        throw netErr();
      }),
    });
    const { c } = await ready(api);
    c.setAnswer('q1', { optionId: 'o1' });
    await vi.advanceTimersByTimeAsync(300);
    const first = (api.save as ReturnType<typeof vi.fn>).mock.calls.length;
    await vi.advanceTimersByTimeAsync(500);
    expect((api.save as ReturnType<typeof vi.fn>).mock.calls.length).toBe(first); // still waiting
    await vi.advanceTimersByTimeAsync(5000);
    expect((api.save as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(first);
    expect((api.save as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThan(first + 5);
  });

  it('resumes after the browser was closed: unsent answers come back from the queue', async () => {
    const store = new MemoryStore();
    await store.put({
      attemptId: A,
      examQuestionId: 'q2',
      optionId: 'p3',
      flagged: false,
      clientSeq: 7,
    });
    const { api, saved } = fakeApi({
      start: vi.fn(async () =>
        startDto({
          answers: [{ examQuestionId: 'q1', optionId: 'o1', flagged: true, clientSeq: 2 }],
        }),
      ),
    });
    const { c } = await ready(api, store);
    expect(c.getSnapshot().answers.get('q1')).toMatchObject({
      optionId: 'o1',
      flagged: true,
      dirty: false,
    });
    expect(c.getSnapshot().answers.get('q2')).toMatchObject({ optionId: 'p3' });
    await vi.advanceTimersByTimeAsync(10);
    expect(saved).toEqual([{ q: 'q2', optionId: 'p3', seq: 7 }]);
    // new edits continue the sequence
    c.setAnswer('q2', { optionId: 'p1' });
    expect(c.getSnapshot().answers.get('q2')?.seq).toBe(8);
  });

  it('drops a queued answer that an older stored copy would overwrite', async () => {
    const store = new MemoryStore();
    await store.put({
      attemptId: A,
      examQuestionId: 'q1',
      optionId: 'o3',
      flagged: false,
      clientSeq: 1,
    });
    const { api, saved } = fakeApi({
      start: vi.fn(async () =>
        startDto({
          answers: [{ examQuestionId: 'q1', optionId: 'o1', flagged: false, clientSeq: 5 }],
        }),
      ),
    });
    const { c } = await ready(api, store);
    await vi.advanceTimersByTimeAsync(10);
    expect(saved).toEqual([]);
    expect(c.getSnapshot().answers.get('q1')?.optionId).toBe('o1');
    expect(await store.list(A)).toHaveLength(0);
  });
});

describe('time and finishing', () => {
  it('a 409 ATTEMPT_CLOSED ends the room with the server state', async () => {
    const finalState = {
      ...startDto(),
      submittedAt: iso(Date.now()),
      submitReason: 'TIMEOUT',
      answers: [{ examQuestionId: 'q1', optionId: 'o1', flagged: false, clientSeq: 1 }],
    };
    const { api } = fakeApi({
      save: vi.fn(async () => {
        throw Object.assign(new Error('closed'), {
          status: 409,
          code: 'ATTEMPT_CLOSED',
          body: { state: finalState },
        });
      }),
    });
    const { c } = await ready(api);
    c.setAnswer('q1', { optionId: 'o2' });
    await vi.advanceTimersByTimeAsync(300);
    expect(c.getSnapshot().phase).toBe('finished');
    expect(c.getSnapshot().submitReason).toBe('TIMEOUT');
    expect(c.getSnapshot().answers.get('q1')?.optionId).toBe('o1'); // what the server kept
  });

  it('the heartbeat re-syncs the clock and adopts answers saved in another tab', async () => {
    const { api } = fakeApi();
    const { c } = await ready(api);
    (api.state as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...startDto({ serverNow: iso(Date.now() + 4000) }),
      answers: [{ examQuestionId: 'q2', optionId: 'p2', flagged: false, clientSeq: 9 }],
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(c.getSnapshot().answers.get('q2')).toMatchObject({ optionId: 'p2', seq: 9 });
  });

  it('a heartbeat that reports the attempt submitted finishes the room (double tab)', async () => {
    const { api } = fakeApi();
    const { c } = await ready(api);
    (api.state as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...startDto(),
      submittedAt: iso(Date.now()),
      submitReason: 'MANUAL',
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(c.getSnapshot().phase).toBe('finished');
  });

  it('submit delivers pending answers first and refuses while they cannot be delivered', async () => {
    let down = true;
    const order: string[] = [];
    const { api } = fakeApi({
      save: vi.fn(async (_a, q) => {
        if (down) throw netErr();
        order.push(`save:${q}`);
        return { applied: true, answer: null, serverNow: iso(Date.now()) };
      }),
      submit: vi.fn(async () => {
        order.push('submit');
        return {
          ...startDto(),
          submittedAt: iso(Date.now()),
          submitReason: 'MANUAL',
        } as AttemptStateDto;
      }),
    });
    const { c } = await ready(api);
    c.setAnswer('q1', { optionId: 'o1' });
    const first = c.submit();
    await vi.advanceTimersByTimeAsync(50);
    expect(await first).toEqual({ ok: false, reason: 'offline' });
    expect(api.submit).not.toHaveBeenCalled();

    down = false;
    const second = c.submit();
    await vi.advanceTimersByTimeAsync(50);
    expect(await second).toEqual({ ok: true });
    expect(order).toEqual(['save:q1', 'submit']);
    expect(c.getSnapshot().phase).toBe('finished');
  });

  it('starting an already submitted attempt shows the finished state', async () => {
    const { api } = fakeApi({
      start: vi.fn(async () =>
        startDto({ submittedAt: iso(Date.now()), submitReason: 'MANUAL', exam: null, media: null }),
      ),
    });
    const { c } = await ready(api);
    expect(c.getSnapshot().phase).toBe('finished');
  });

  it('reports a server error on start', async () => {
    const { api } = fakeApi({
      start: vi.fn(async () => {
        throw Object.assign(new Error('This exam is not open right now.'), { status: 409 });
      }),
    });
    const c = new RoomController(api, new MemoryStore(), TIMERS);
    await c.load('ex-1');
    expect(c.getSnapshot()).toMatchObject({
      phase: 'error',
      error: 'This exam is not open right now.',
    });
  });
});

describe('server clock', () => {
  it('uses the median offset of the last five samples and ignores a skewed device clock', () => {
    let device = 1_000_000;
    const clock = new ServerClock(() => device);
    // device clock is 10 min fast: server says 1_000_000 - 600_000
    for (const jitter of [0, 40, 5000, 20, 60]) clock.sample(iso(device - 600_000 + jitter));
    expect(clock.offset).toBe(-600_000 + 40);
    device += 60_000;
    expect(clock.now()).toBe(device - 600_000 + 40);
    expect(clock.remainingMs(device - 600_000 + 90_040)).toBe(90_000);
  });

  it('formats countdowns', () => {
    expect(formatCountdown(65_000)).toBe('01:05');
    expect(formatCountdown(3_725_000)).toBe('1:02:05');
    expect(formatCountdown(-5)).toBe('00:00');
    expect(formatCountdown(1)).toBe('00:01');
  });
});

describe('a corrected question', () => {
  it('reloads the exam content when the revision moves, keeping the answers', async () => {
    let rev = 0;
    const start = vi.fn(async () => startDto({ contentRev: rev }));
    const api: RoomApi = {
      start,
      state: async () => ({ ...startDto({ contentRev: rev }), answers: [] }),
      save: vi.fn(async (_a, q, body) => ({
        applied: true,
        answer: { examQuestionId: q, ...body },
        serverNow: iso(Date.now()),
      })),
      submit: vi.fn(),
    } as unknown as RoomApi;
    const c = new RoomController(api, new MemoryStore(), TIMERS);
    await c.load('ex-1');
    c.setAnswer('q1', { optionId: 'o2' });
    await c.heartbeat();
    expect(start).toHaveBeenCalledTimes(1);
    rev = 1;
    await c.heartbeat();
    expect(start).toHaveBeenCalledTimes(2);
    expect(c.getSnapshot().data!.contentRev).toBe(1);
    expect(c.getSnapshot().correctedAt).toBeGreaterThan(0);
    expect(c.answerOf('q1')?.optionId).toBe('o2');
    c.dispose();
  });

  it('names the changed questions and clears an answer whose option was removed', async () => {
    let rev = 0;
    const content = () => {
      const dto = startDto({ contentRev: rev });
      if (rev) dto.exam!.sections[0]!.questions[1]!.options.splice(1, 1); // p2 is gone
      return dto;
    };
    const api: RoomApi = {
      start: async () => content(),
      state: async () => ({ ...content(), answers: [] }),
      save: async (_a: string, q: string, body: Parameters<RoomApi['save']>[2]) => ({
        applied: true,
        answer: { examQuestionId: q, ...body },
        serverNow: iso(Date.now()),
      }),
      submit: vi.fn(),
    } as unknown as RoomApi;
    const c = new RoomController(api, new MemoryStore(), TIMERS);
    await c.load('ex-1');
    c.setAnswer('q1', { optionId: 'o2' });
    c.setAnswer('q2', { optionId: 'p2' });
    await c.flush();
    rev = 1;
    await c.heartbeat();
    expect(c.getSnapshot().updatedNumbers).toEqual([2]);
    expect(c.getSnapshot().clearedNumbers).toEqual([2]);
    expect(c.answerOf('q1')?.optionId).toBe('o2');
    expect(c.answerOf('q2')?.optionId).toBeNull();
    c.dispose();
  });
});
