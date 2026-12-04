import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid3x3,
  Send,
  WifiOff,
  Eraser,
} from 'lucide-react';
import { mediaIds, type ContentDoc } from '@imat/content';
import { RichContent } from '@imat/content/react';
import {
  navStatus,
  optionLabelAt,
  seededShuffle,
  type AttemptStartDto,
  type ExamRoomQuestionDto,
} from '@imat/shared';
import { api, Button, cn, Modal, Spinner, t, useDocumentTitle, useToast } from '@imat/ui';
import { formatCountdown } from './clock';
import { RoomController, type RoomApi, type RoomSnapshot } from './controller';
import { IdbStore } from './store';

const roomApi: RoomApi = {
  start: (examId) => api<AttemptStartDto>(`/me/exams/${examId}/attempt`, { method: 'POST' }),
  state: (attemptId) => api(`/attempts/${attemptId}`),
  save: (attemptId, q, body) => api(`/attempts/${attemptId}/answers/${q}`, { method: 'PUT', body }),
  submit: (attemptId) => api(`/attempts/${attemptId}/submit`, { method: 'POST' }),
};

const LOADING: RoomSnapshot = {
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
const NOOP_SUBSCRIBE = () => () => undefined;

/** True from the `lg` breakpoint up: the navigator is rendered once, in the right place. */
function useWide(): boolean {
  const q = '(min-width: 1024px)';
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(q);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(q).matches,
    () => true,
  );
}

interface FlatQuestion extends ExamRoomQuestionDto {
  section: string;
}

type RoomQuestion = FlatQuestion & { number: number };

function QuestionCard({
  q,
  total,
  answer,
  ctl,
  mediaUrl,
  scrollId,
}: {
  q: RoomQuestion;
  total: number;
  answer: { optionId?: string | null; flagged?: boolean } | undefined;
  ctl: RoomController;
  mediaUrl: (id: string) => string;
  scrollId?: string;
}) {
  return (
    <article
      id={scrollId}
      data-qindex={scrollId ? q.number - 1 : undefined}
      className="scroll-mt-24 [contain-intrinsic-size:auto_460px] [content-visibility:auto] rounded-xl border border-line bg-surface p-5 shadow-card sm:p-6"
      data-testid="question"
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <span className="tabular font-semibold text-ink" data-testid="question-number">
          {t('room.questionOf', { n: q.number, total })}
        </span>
        <span aria-hidden>·</span>
        <span>{q.section}</span>
        {answer?.flagged ? (
          <span className="ms-auto inline-flex items-center gap-1 text-warning-ink">
            <Flag className="h-4 w-4 fill-warning" aria-hidden /> {t('room.legend.flagged')}
          </span>
        ) : null}
      </div>
      <div dir="ltr">
        <RichContent doc={q.stem} mediaUrl={mediaUrl} className="text-[15px] sm:text-base" />
      </div>
      <div role="radiogroup" aria-label={t('room.options')} className="mt-5 space-y-2.5" dir="ltr">
        {q.options.map((o, i) => {
          const selected = answer?.optionId === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`option-${optionLabelAt(i)}`}
              onClick={() => ctl.setAnswer(q.id, { optionId: o.id })}
              className={cn(
                'flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors',
                selected
                  ? 'border-brand-600 bg-brand-50'
                  : 'border-line bg-surface hover:border-brand-300 hover:bg-surface-muted',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                  selected ? 'bg-brand-600 text-on-brand' : 'bg-surface-sunken text-ink-muted',
                )}
              >
                {optionLabelAt(i)}
              </span>
              <RichContent doc={o.body} mediaUrl={mediaUrl} inline className="flex-1 pt-0.5" />
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          icon={<Eraser className="h-4 w-4" />}
          disabled={!answer?.optionId}
          onClick={() => ctl.setAnswer(q.id, { optionId: null })}
          data-testid="clear-btn"
        >
          {t('room.clear')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={
            <Flag className={cn('h-4 w-4', answer?.flagged && 'fill-warning text-warning-ink')} />
          }
          onClick={() => ctl.setAnswer(q.id, { flagged: !answer?.flagged })}
          aria-pressed={!!answer?.flagged}
          data-testid="flag-btn"
        >
          {answer?.flagged ? t('room.unflag') : t('room.flag')}
        </Button>
      </div>
    </article>
  );
}

function useRoom(examId: string | undefined) {
  const [ctl, setCtl] = useState<RoomController | null>(null);
  useEffect(() => {
    if (!examId) return;
    const c = new RoomController(roomApi, new IdbStore());
    setCtl(c);
    void c.load(examId);
    const online = () => c.onOnline();
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      c.dispose();
    };
  }, [examId]);
  const snap = useSyncExternalStore(
    ctl ? ctl.subscribe : NOOP_SUBSCRIBE,
    ctl ? ctl.getSnapshot : () => LOADING,
  );
  return { ctl, snap };
}

/** Warms the browser cache for every image in the exam, three at a time, without blocking. */
function usePreloadImages(data: AttemptStartDto | null, url: (id: string) => string) {
  useEffect(() => {
    if (!data?.exam) return;
    const ids = new Set<string>();
    for (const s of data.exam.sections)
      for (const q of s.questions) {
        mediaIds(q.stem as ContentDoc).forEach((i) => ids.add(i));
        for (const o of q.options) mediaIds(o.body as ContentDoc).forEach((i) => ids.add(i));
      }
    const queue = [...ids];
    let cancelled = false;
    const next = () => {
      const id = queue.shift();
      if (!id || cancelled) return;
      const img = new Image();
      img.onload = img.onerror = next;
      img.src = url(id);
    };
    for (let i = 0; i < 3; i++) next();
    return () => {
      cancelled = true;
    };
  }, [data, url]);
}

function Countdown({ ctl, snap }: { ctl: RoomController; snap: RoomSnapshot }) {
  const [, tick] = useState(0);
  const fired = useRef(false);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(h);
  }, []);
  const remaining = ctl.clock.remainingMs(snap.deadlineAtMs);
  useEffect(() => {
    if (remaining <= 0 && snap.phase === 'ready' && !fired.current) {
      fired.current = true;
      void ctl.timeUp();
    }
  });
  const low = remaining <= 5 * 60_000;
  return (
    <div
      role="timer"
      data-testid="timer"
      className={cn(
        'tabular flex items-center gap-2 rounded-lg px-3 py-1.5 text-lg font-semibold',
        low ? 'bg-danger/10 text-danger-ink' : 'bg-surface-sunken text-ink',
      )}
      title={low ? t('room.lowTime') : t('room.timeLeft')}
    >
      <Clock className="h-4 w-4" aria-hidden />
      <span>{formatCountdown(remaining)}</span>
    </div>
  );
}

function SavePill({ snap }: { snap: RoomSnapshot }) {
  const { saveStatus: s, pending } = snap;
  return (
    <span
      data-testid="save-pill"
      data-status={s}
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        s === 'saved' && 'bg-success/10 text-success-ink',
        s === 'saving' && 'bg-surface-sunken text-ink-muted',
        s === 'offline' && 'bg-warning/15 text-warning-ink',
      )}
    >
      {s === 'saved' ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : null}
      {s === 'offline' ? <WifiOff className="h-3.5 w-3.5" aria-hidden /> : null}
      {s === 'saved'
        ? `${t('room.save.saved')} ✓`
        : s === 'saving'
          ? t('room.save.saving')
          : t('room.save.offline', { n: pending })}
    </span>
  );
}

export function ExamRoomPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { ctl, snap } = useRoom(id);
  const data = snap.data;
  const toast = useToast();
  useEffect(() => {
    if (!snap.correctedAt) return;
    const updated = snap.updatedNumbers ?? [];
    if (updated.length === 1) toast.success(t('room.updatedOne', { n: updated[0]! }));
    else if (updated.length > 1) toast.success(t('room.updatedMany', { n: updated.join(', ') }));
    else toast.success(t('room.corrected'));
    for (const n of snap.clearedNumbers ?? []) toast.error(t('room.cleared', { n }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.correctedAt]);
  const [cur, setCur] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [pref, setPref] = useState<'scroll' | 'single'>(() => {
    try {
      return localStorage.getItem('ea-room-view') === 'single' ? 'single' : 'scroll';
    } catch {
      return 'scroll';
    }
  });
  const wide = useWide();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  useDocumentTitle(data?.exam?.title ?? t('nav.myExams'), t('app.candidateDocTitle'));

  const mediaUrl = useCallback(
    (mediaId: string) =>
      data?.media
        ? `/api/v1/media/${mediaId}?a=${data.media.attempt}&e=${data.media.expires}&s=${encodeURIComponent(data.media.signature)}`
        : `/api/v1/media/${mediaId}`,
    [data?.media],
  );
  usePreloadImages(data, mediaUrl);

  // Display order. Shuffling is seeded by the attempt id: the same candidate always sees the same
  // order (reload, second device); answers are keyed by ids, so nothing else cares about the order.
  const view = useMemo(() => {
    const ex = data?.exam;
    if (!ex) return null;
    let n = 0;
    const sections = ex.sections.map((s) => {
      const ordered = ex.shuffleQuestions
        ? seededShuffle(s.questions, data!.attemptId + ':' + s.id)
        : s.questions;
      return {
        ...s,
        questions: ordered.map((q) => ({
          ...q,
          number: ++n,
          options: ex.shuffleOptions
            ? seededShuffle(q.options, data!.attemptId + ':' + q.id)
            : q.options,
        })),
      };
    });
    return { ...ex, sections };
  }, [data]);
  const flat: FlatQuestion[] = useMemo(
    () =>
      (view?.sections ?? []).flatMap((s) => s.questions.map((q) => ({ ...q, section: s.title }))),
    [view],
  );
  const forwardOnly = data?.exam?.navigation === 'FORWARD_ONLY';
  // Forward-only exams cannot show every question at once (going back is not allowed).
  const mode: 'scroll' | 'single' = forwardOnly ? 'single' : pref;
  const q = flat[Math.min(cur, Math.max(0, flat.length - 1))];
  const answer = q ? snap.answers.get(q.id) : undefined;

  const go = useCallback(
    (i: number) => {
      if (forwardOnly && i < cur) return;
      const n = Math.max(0, Math.min(flat.length - 1, i));
      setCur(n);
      if (mode === 'scroll')
        document
          .getElementById(`q-${n + 1}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [cur, flat.length, forwardOnly, mode],
  );

  const setMode = (m: 'scroll' | 'single') => {
    setPref(m);
    try {
      localStorage.setItem('ea-room-view', m);
    } catch {
      /* the choice is just not remembered */
    }
  };

  // Scroll view: the question near the top of the window is the "current" one (navigator, keys).
  useEffect(() => {
    if (mode !== 'scroll' || snap.phase !== 'ready' || flat.length === 0) return;
    const cards = [...document.querySelectorAll<HTMLElement>('[data-qindex]')];
    if (!cards.length) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setCur(Number((e.target as HTMLElement).dataset.qindex));
      },
      { rootMargin: '-25% 0px -65% 0px' },
    );
    cards.forEach((c) => obs.observe(c));
    return () => obs.disconnect();
  }, [mode, snap.phase, flat.length]);

  // Keyboard: A–G choose, ←/→ move, F flags. Ignored while typing or when a dialog is open.
  useEffect(() => {
    if (snap.phase !== 'ready' || !ctl || !q) return;
    const onKey = (e: KeyboardEvent) => {
      if (confirming || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      const idx = 'abcdefg'.indexOf(k);
      if (k.length === 1 && idx >= 0 && idx < q.options.length) {
        ctl.setAnswer(q.id, { optionId: q.options[idx]!.id });
      } else if (k === 'f') ctl.setAnswer(q.id, { flagged: !snap.answers.get(q.id)?.flagged });
      else if (e.key === 'ArrowRight') go(cur + 1);
      else if (e.key === 'ArrowLeft') go(cur - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ctl, q, snap.phase, snap.answers, cur, go, confirming]);

  // Warn before leaving with unsaved answers (they are also kept in IndexedDB).
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (snap.pending > 0) {
        e.preventDefault();
        e.returnValue = t('room.unload');
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [snap.pending]);

  const counts = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const x of flat) {
      const a = snap.answers.get(x.id);
      if (a?.optionId) answered += 1;
      if (a?.flagged) flagged += 1;
    }
    return { answered, flagged, blank: flat.length - answered };
  }, [flat, snap.answers]);

  if (snap.phase === 'loading' || !ctl) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-ink-muted">
        <Spinner />
        <p>{t('room.loading')}</p>
      </div>
    );
  }

  if (snap.phase === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="h-10 w-10 text-warning-ink" aria-hidden />
        <h1 className="text-xl font-semibold text-ink">{t('room.error.title')}</h1>
        <p className="text-ink-muted" data-testid="room-error">
          {snap.error}
        </p>
        <Link to="/" className="font-medium text-brand-ink hover:text-brand-ink">
          {t('room.back')}
        </Link>
      </div>
    );
  }

  if (snap.phase === 'finished') {
    const why =
      snap.submitReason === 'TIMEOUT'
        ? t('room.finished.timeUp')
        : snap.submitReason === 'WINDOW_CLOSED'
          ? t('room.finished.windowClosed')
          : t('room.finished.manual');
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <CheckCircle2 className="h-12 w-12 text-success-ink" aria-hidden />
        <h1 className="text-2xl font-semibold text-ink" data-testid="room-finished">
          {t('room.finished.title')}
        </h1>
        <p className="text-ink-muted">{why}</p>
        <p className="text-sm text-ink-muted">{t('room.finished.results')}</p>
        <Button onClick={() => navigate('/')}>{t('room.back')}</Button>
      </div>
    );
  }

  const exam = view!;
  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    const r = await ctl.submit();
    setSubmitting(false);
    if (!r.ok)
      setSubmitError(r.reason === 'offline' ? t('room.submit.offline') : t('room.submit.error'));
    else setConfirming(false);
  };

  const navigator = (
    <div className="space-y-4" data-testid="navigator">
      {exam.sections.map((s) => (
        <div key={s.id}>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
            {s.title}
          </p>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-5" dir="ltr">
            {s.questions.map((x) => {
              const st = navStatus(snap.answers.get(x.id));
              const active = q?.id === x.id;
              return (
                <button
                  key={x.id}
                  type="button"
                  data-testid={`nav-${x.number}`}
                  data-status={st}
                  disabled={forwardOnly && x.number - 1 < cur}
                  onClick={() => {
                    go(x.number - 1);
                    setNavOpen(false);
                  }}
                  aria-label={`${t('room.questionOf', { n: x.number, total: exam.questionCount })}: ${st}`}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'tabular relative h-9 rounded-lg border text-sm font-medium transition-colors disabled:opacity-40',
                    st === 'blank' &&
                      'border-line bg-surface text-ink-muted hover:border-brand-300',
                    (st === 'answered' || st === 'flagged-answered') &&
                      'border-brand-600 bg-brand-600 text-on-brand',
                    st === 'flagged' && 'border-warning bg-warning/10 text-warning-ink',
                    active && 'ring-2 ring-brand-300 ring-offset-1',
                  )}
                >
                  {x.number}
                  {st === 'flagged' || st === 'flagged-answered' ? (
                    <Flag
                      className="absolute -right-1 -top-1 h-3.5 w-3.5 fill-warning text-warning-ink"
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <ul className="space-y-1 border-t border-line pt-3 text-xs text-ink-muted">
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded bg-brand-600" /> {t('room.legend.answered')}
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded border border-line bg-surface" />{' '}
          {t('room.legend.blank')}
        </li>
        <li className="flex items-center gap-2">
          <Flag className="h-3 w-3 fill-warning text-warning-ink" aria-hidden />{' '}
          {t('room.legend.flagged')}
        </li>
      </ul>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-surface-muted">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink sm:text-base">
            {exam.title}
          </h1>
          <SavePill snap={snap} />
          <Countdown ctl={ctl} snap={snap} />
          <Button
            size="sm"
            icon={<Send className="h-4 w-4" />}
            onClick={() => {
              setSubmitError(null);
              setConfirming(true);
            }}
            data-testid="submit-btn"
          >
            <span className="hidden sm:inline">{t('room.submit')}</span>
          </Button>
        </div>
        {snap.saveStatus === 'offline' ? (
          <p
            role="alert"
            className="bg-warning/15 px-4 py-1.5 text-center text-xs text-warning-ink"
            data-testid="offline-banner"
          >
            {t('room.reconnecting')}
          </p>
        ) : null}
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-4 p-4 lg:grid-cols-[1fr_280px]">
        <main className="min-w-0 space-y-4">
          {!wide ? (
            <>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink"
                aria-expanded={navOpen}
                onClick={() => setNavOpen((v) => !v)}
                data-testid="nav-toggle"
              >
                <span className="flex items-center gap-2">
                  <Grid3x3 className="h-4 w-4" aria-hidden /> {t('room.questions')}
                </span>
                <span className="tabular text-ink-muted">
                  {counts.answered}/{flat.length}
                </span>
              </button>
              {navOpen ? (
                <div className="rounded-xl border border-line bg-surface p-4">{navigator}</div>
              ) : null}
            </>
          ) : null}

          {!forwardOnly ? (
            <div
              role="group"
              aria-label={t('room.view.label')}
              className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-sm"
            >
              {(['scroll', 'single'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  data-testid={`view-${m}`}
                  onClick={() => setMode(m)}
                  className={cn(
                    'rounded-md px-3 py-1 font-medium transition-colors',
                    mode === m ? 'bg-brand-600 text-on-brand' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {t(m === 'scroll' ? 'room.view.scroll' : 'room.view.single')}
                </button>
              ))}
            </div>
          ) : null}

          {mode === 'scroll' ? (
            <>
              {flat.map((x) => (
                <QuestionCard
                  key={x.id}
                  q={x}
                  total={exam.questionCount}
                  answer={snap.answers.get(x.id)}
                  ctl={ctl}
                  mediaUrl={mediaUrl}
                  scrollId={`q-${x.number}`}
                />
              ))}
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <p className="text-sm text-ink-muted">{t('room.endOfExam')}</p>
                <Button
                  icon={<Send className="h-4 w-4" />}
                  onClick={() => {
                    setSubmitError(null);
                    setConfirming(true);
                  }}
                  data-testid="submit-bottom"
                >
                  {t('room.submit')}
                </Button>
              </div>
            </>
          ) : q ? (
            <QuestionCard
              q={q}
              total={exam.questionCount}
              answer={answer}
              ctl={ctl}
              mediaUrl={mediaUrl}
            />
          ) : null}

          {mode === 'single' ? (
            <div className="flex items-center justify-between gap-2">
              {forwardOnly ? (
                <p className="text-xs text-ink-muted">{t('room.forwardOnly')}</p>
              ) : (
                <Button
                  variant="secondary"
                  icon={<ChevronLeft className="h-4 w-4" />}
                  disabled={cur === 0}
                  onClick={() => go(cur - 1)}
                  data-testid="prev-btn"
                >
                  {t('room.prev')}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={cur >= flat.length - 1}
                onClick={() => go(cur + 1)}
                data-testid="next-btn"
              >
                {t('room.next')} <ChevronRight className="ms-1 h-4 w-4 rtl:rotate-180" />
              </Button>
            </div>
          ) : null}
        </main>

        {wide ? (
          <aside>
            <div className="sticky top-20 rounded-xl border border-line bg-surface p-4">
              {navigator}
            </div>
          </aside>
        ) : null}
      </div>

      <Modal
        open={confirming}
        onClose={() => !submitting && setConfirming(false)}
        title={t('room.submit.title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={submitting}>
              {t('room.submit.keep')}
            </Button>
            <Button loading={submitting} onClick={() => void submit()} data-testid="confirm-submit">
              {t('room.submit.confirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="tabular font-medium text-ink" data-testid="submit-summary">
            {t('room.submit.summary', counts)}
          </p>
          {counts.blank > 0 ? (
            <p className="text-warning-ink">{t('room.submit.warnBlank', { n: counts.blank })}</p>
          ) : null}
          {submitError ? (
            <p
              role="alert"
              className="rounded-lg bg-danger/10 px-3 py-2 text-danger-ink"
              data-testid="submit-error"
            >
              {submitError}
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
