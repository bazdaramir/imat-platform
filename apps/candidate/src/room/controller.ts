import type {
  AttemptAnswerDto,
  AttemptStartDto,
  AttemptStateDto,
  SaveAnswerResultDto,
} from '@imat/shared';
import { ServerClock } from './clock';
import type { PendingAnswer, PendingStore } from './store';

export interface RoomApi {
  start(examId: string): Promise<AttemptStartDto>;
  state(attemptId: string): Promise<AttemptStateDto>;
  save(
    attemptId: string,
    examQuestionId: string,
    body: { optionId: string | null; flagged: boolean; clientSeq: number },
  ): Promise<SaveAnswerResultDto>;
  submit(attemptId: string): Promise<AttemptStateDto>;
}

/** What the controller needs to know about a failure (kept independent of the UI's ApiError). */
export interface ApiFailure {
  status: number;
  code?: string;
  body?: Record<string, unknown>;
}

export type SaveStatus = 'saved' | 'saving' | 'offline';

export interface LocalAnswer {
  optionId: string | null;
  flagged: boolean;
  seq: number;
  dirty: boolean;
}

export interface RoomSnapshot {
  phase: 'loading' | 'ready' | 'finished' | 'error';
  error: string | null;
  data: AttemptStartDto | null;
  /** Set when the content was reloaded because a question was corrected. */
  correctedAt?: number;
  /** Numbers of the questions that correction changed. */
  updatedNumbers?: number[];
  /** Numbers whose answer was cleared because the chosen option no longer exists. */
  clearedNumbers?: number[];
  answers: ReadonlyMap<string, LocalAnswer>;
  pending: number;
  saveStatus: SaveStatus;
  deadlineAtMs: number;
  submittedAt: string | null;
  submitReason: AttemptStateDto['submitReason'];
}

export interface RoomTimers {
  debounceMs: number;
  heartbeatMs: number;
  maxBackoffMs: number;
}
const DEFAULT_TIMERS: RoomTimers = { debounceMs: 300, heartbeatMs: 15_000, maxBackoffMs: 15_000 };

const asFailure = (e: unknown): ApiFailure => {
  const x = e as { status?: number; code?: string; body?: Record<string, unknown> };
  return { status: typeof x.status === 'number' ? x.status : 0, code: x.code, body: x.body };
};

/**
 * Framework-free exam-room runtime: optimistic answers → persistent queue → debounced, ordered,
 * idempotent flush with backoff → heartbeat that syncs the clock and other tabs' answers.
 * `useSyncExternalStore` in the UI subscribes to it.
 */
export class RoomController {
  readonly clock: ServerClock;
  private snap: RoomSnapshot = {
    phase: 'loading',
    error: null,
    data: null,
    answers: new Map(),
    pending: 0,
    saveStatus: 'saved',
    deadlineAtMs: 0,
    submittedAt: null,
    submitReason: null,
  };
  private readonly listeners = new Set<() => void>();
  private answers = new Map<string, LocalAnswer>();
  private attemptId = '';
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private flushing = false;
  private flushAgain = false;
  private failures = 0;
  private offline = false;
  private disposed = false;

  constructor(
    private readonly api: RoomApi,
    private readonly store: PendingStore,
    private readonly timers: RoomTimers = DEFAULT_TIMERS,
    nowFn: () => number = () => Date.now(),
  ) {
    this.clock = new ServerClock(nowFn);
  }

  // ───────────── subscription ─────────────
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snap;

  private emit(patch: Partial<RoomSnapshot> = {}) {
    const pending = [...this.answers.values()].filter((a) => a.dirty).length;
    const saveStatus: SaveStatus = this.offline
      ? 'offline'
      : this.flushing || pending
        ? 'saving'
        : 'saved';
    this.snap = { ...this.snap, ...patch, answers: new Map(this.answers), pending, saveStatus };
    this.listeners.forEach((l) => l());
  }

  // ───────────── lifecycle ─────────────
  async load(examId: string): Promise<void> {
    try {
      const data = await this.api.start(examId);
      this.attemptId = data.attemptId;
      this.clock.sample(data.serverNow);
      this.answers = new Map(
        data.answers.map((a) => [
          a.examQuestionId,
          { optionId: a.optionId, flagged: a.flagged, seq: a.clientSeq, dirty: false },
        ]),
      );
      // Re-apply anything the previous page load (or tab) had not delivered yet.
      for (const p of await this.store.list(this.attemptId)) {
        const cur = this.answers.get(p.examQuestionId);
        if (!cur || p.clientSeq > cur.seq) {
          this.answers.set(p.examQuestionId, {
            optionId: p.optionId,
            flagged: p.flagged,
            seq: p.clientSeq,
            dirty: true,
          });
        } else {
          void this.store.remove(p.attemptId, p.examQuestionId, p.clientSeq);
        }
      }
      this.snap = { ...this.snap, data };
      if (data.submittedAt) {
        this.emit({
          phase: 'finished',
          deadlineAtMs: Date.parse(data.deadlineAt),
          submittedAt: data.submittedAt,
          submitReason: data.submitReason,
        });
        return;
      }
      this.emit({ phase: 'ready', deadlineAtMs: Date.parse(data.deadlineAt) });
      this.startHeartbeat();
      void this.flush();
    } catch (e) {
      const f = asFailure(e);
      this.emit({
        phase: 'error',
        error:
          f.status === 0
            ? 'Cannot reach the server. Check your connection and reload.'
            : String((e as Error).message),
      });
    }
  }

  dispose() {
    this.disposed = true;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.listeners.clear();
  }

  private startHeartbeat() {
    this.heartbeatTimer = setInterval(() => void this.heartbeat(), this.timers.heartbeatMs);
  }

  // ───────────── answering ─────────────
  answerOf(examQuestionId: string): LocalAnswer | undefined {
    return this.answers.get(examQuestionId);
  }

  /** Optimistic update; persisted to the queue immediately, sent after a short debounce. */
  setAnswer(examQuestionId: string, patch: { optionId?: string | null; flagged?: boolean }) {
    if (this.snap.phase !== 'ready') return;
    const cur = this.answers.get(examQuestionId) ?? {
      optionId: null,
      flagged: false,
      seq: 0,
      dirty: false,
    };
    const next: LocalAnswer = {
      optionId: patch.optionId !== undefined ? patch.optionId : cur.optionId,
      flagged: patch.flagged !== undefined ? patch.flagged : cur.flagged,
      seq: cur.seq + 1,
      dirty: true,
    };
    this.answers.set(examQuestionId, next);
    const row: PendingAnswer = {
      attemptId: this.attemptId,
      examQuestionId,
      optionId: next.optionId,
      flagged: next.flagged,
      clientSeq: next.seq,
    };
    this.emit();
    void this.store.put(row);
    this.scheduleFlush(this.timers.debounceMs);
  }

  private scheduleFlush(ms: number) {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, ms);
  }

  /** Sends every unconfirmed answer, oldest first. Safe to call any time; one flush at a time. */
  async flush(): Promise<void> {
    if (this.disposed || this.snap.phase !== 'ready') return;
    if (this.flushing) {
      this.flushAgain = true;
      return;
    }
    this.flushing = true;
    this.emit();
    try {
      for (;;) {
        const batch = [...this.answers.entries()]
          .filter(([, a]) => a.dirty)
          .sort((x, y) => x[1].seq - y[1].seq);
        if (!batch.length) break;
        for (const [eq, a] of batch) {
          try {
            const r = await this.api.save(this.attemptId, eq, {
              optionId: a.optionId,
              flagged: a.flagged,
              clientSeq: a.seq,
            });
            this.clock.sample(r.serverNow);
            this.failures = 0;
            this.offline = false;
            const cur = this.answers.get(eq);
            if (cur && cur.seq === a.seq) {
              cur.dirty = false;
              // Another tab won this sequence number: converge on the server's answer.
              if (
                !r.applied &&
                r.answer &&
                (r.answer.optionId !== a.optionId || r.answer.flagged !== a.flagged)
              ) {
                cur.optionId = r.answer.optionId;
                cur.flagged = r.answer.flagged;
                cur.seq = Math.max(cur.seq, r.answer.clientSeq);
              }
            }
            await this.store.remove(this.attemptId, eq, a.seq);
            this.emit();
          } catch (e) {
            const f = asFailure(e);
            if (f.status === 409 && f.code === 'ATTEMPT_CLOSED') {
              this.finishFromState(f.body?.state as AttemptStateDto | undefined);
              return;
            }
            if (f.status === 400 || f.status === 404) {
              // Rejected for good (e.g. unknown option): drop it so it cannot block the queue.
              const cur = this.answers.get(eq);
              if (cur && cur.seq === a.seq) cur.dirty = false;
              await this.store.remove(this.attemptId, eq, a.seq);
              this.emit();
              continue;
            }
            // Network error, 5xx, 429: keep everything queued and retry with backoff.
            this.failures += 1;
            this.offline = true;
            this.emit();
            this.scheduleFlush(
              Math.min(this.timers.maxBackoffMs, 500 * 2 ** Math.min(this.failures, 6)),
            );
            return;
          }
        }
      }
    } finally {
      this.flushing = false;
      this.emit();
      if (this.flushAgain && !this.offline) {
        this.flushAgain = false;
        void this.flush();
      }
    }
  }

  /** Browser went online again: flush now instead of waiting for the backoff timer. */
  onOnline() {
    this.failures = 0;
    void this.flush();
    void this.heartbeat();
  }

  // ───────────── heartbeat, submit ─────────────
  async heartbeat(): Promise<void> {
    if (this.disposed || this.snap.phase !== 'ready') return;
    try {
      const s = await this.api.state(this.attemptId);
      this.clock.sample(s.serverNow);
      if (this.offline && !this.flushing) this.onOnline();
      if (s.submittedAt) {
        this.finishFromState(s);
        return;
      }
      this.mergeServerAnswers(s.answers);
      this.emit({ deadlineAtMs: Date.parse(s.deadlineAt) });
      if (this.snap.data && s.contentRev > this.snap.data.contentRev) await this.reloadContent();
    } catch (e) {
      if (asFailure(e).status === 0) {
        this.offline = true;
        this.emit();
      }
    }
  }

  /**
   * The exam team corrected a question while the exam runs: fetch the new texts and keep the answers. An answer
   * whose option was removed is cleared (the server has already done the same).
   */
  private async reloadContent(): Promise<void> {
    const fresh = await this.api.start(this.snap.data!.examId);
    if (this.disposed || fresh.submittedAt || !fresh.exam) return;
    const questionsOf = (d: AttemptStartDto) => d.exam?.sections.flatMap((s) => s.questions) ?? [];
    const before = new Map(questionsOf(this.snap.data!).map((q) => [q.id, JSON.stringify(q)]));
    const updatedNumbers: number[] = [];
    const clearedNumbers: number[] = [];
    for (const q of questionsOf(fresh)) {
      if (before.get(q.id) === JSON.stringify(q)) continue;
      updatedNumbers.push(q.number);
      const mine = this.answers.get(q.id);
      if (!mine?.optionId || q.options.some((o) => o.id === mine.optionId)) continue;
      mine.optionId = null;
      clearedNumbers.push(q.number);
      if (mine.dirty) {
        // still queued (a flag change, say): keep it queued without the removed option
        void this.store.put({
          attemptId: this.attemptId,
          examQuestionId: q.id,
          optionId: null,
          flagged: mine.flagged,
          clientSeq: mine.seq,
        });
      }
    }
    this.snap = { ...this.snap, data: fresh };
    this.emit({ correctedAt: Date.now(), updatedNumbers, clearedNumbers });
  }

  /** Answers saved by another tab/device with a higher sequence number win. */
  private mergeServerAnswers(list: AttemptAnswerDto[]) {
    let changed = false;
    for (const a of list) {
      const cur = this.answers.get(a.examQuestionId);
      if (!cur || (a.clientSeq > cur.seq && !cur.dirty)) {
        this.answers.set(a.examQuestionId, {
          optionId: a.optionId,
          flagged: a.flagged,
          seq: a.clientSeq,
          dirty: false,
        });
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private finishFromState(s: AttemptStateDto | undefined) {
    if (s) this.mergeFinal(s);
    this.emit({
      phase: 'finished',
      submittedAt: s?.submittedAt ?? new Date(this.clock.now()).toISOString(),
      submitReason: s?.submitReason ?? 'TIMEOUT',
    });
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
  }

  private mergeFinal(s: AttemptStateDto) {
    this.answers = new Map(
      s.answers.map((a) => [
        a.examQuestionId,
        { optionId: a.optionId, flagged: a.flagged, seq: a.clientSeq, dirty: false },
      ]),
    );
  }

  /**
   * Flushes what we have, then submits. Used by the Submit button and when the timer hits zero.
   * If answers still cannot be delivered (offline) the submit is refused so nothing is lost.
   */
  async submit(): Promise<{ ok: boolean; reason?: 'offline' | 'error' }> {
    if (this.snap.phase !== 'ready') return { ok: true };
    if (this.flushTimer) clearTimeout(this.flushTimer);
    await this.flush();
    while (this.flushing) await new Promise((r) => setTimeout(r, 20));
    if (this.snap.phase !== 'ready') return { ok: true }; // closed by the server meanwhile
    if (this.snap.pending > 0) return { ok: false, reason: 'offline' };
    try {
      const s = await this.api.submit(this.attemptId);
      this.clock.sample(s.serverNow);
      this.finishFromState(s);
      return { ok: true };
    } catch (e) {
      const f = asFailure(e);
      if (f.status === 409 && f.code === 'ATTEMPT_CLOSED') {
        this.finishFromState(f.body?.state as AttemptStateDto | undefined);
        return { ok: true };
      }
      return { ok: false, reason: f.status === 0 ? 'offline' : 'error' };
    }
  }

  /** The timer reached zero: deliver what we have and close the room. */
  async timeUp(): Promise<void> {
    if (this.snap.phase !== 'ready') return;
    const r = await this.submit();
    if (!r.ok) {
      // Offline at the deadline: the server auto-submits (BullMQ job / lazy finalization).
      this.finishFromState(undefined);
    }
  }
}
