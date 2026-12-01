import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  ChevronLeft,
  Clock3,
  FileText,
  KeyRound,
  ListChecks,
  Lock,
  PlayCircle,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  formatDateTime,
  formatNumber,
  formatScore,
  optionLabelAt,
  type ArchiveItemDto,
  type ReportCardDto,
  type ResultListItemDto,
  type ReviewDto,
  type ReviewQuestionDto,
  type AnswerGridDto,
} from '@imat/shared';
import { RichContent } from '@imat/content/react';
import {
  api,
  ApiError,
  Badge,
  Card,
  cn,
  EmptyState,
  PageHeader,
  Reveal,
  Spinner,
  t,
  useDocumentTitle,
  type MessageKey,
  AnswerGrid,
  ReportTable,
  Button,
} from '@imat/ui';
import { AnswerSplit, BarChart, LineChart, ScoreRing } from './charts';

const TZ = 'Asia/Tehran';

function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="mb-4 inline-flex items-center gap-1 text-sm text-brand-ink hover:text-brand-ink"
    >
      <ChevronLeft className="h-4 w-4" /> {label}
    </Link>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  testId,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  testId?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3">
      <Icon className="h-5 w-5 shrink-0 text-brand-ink" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{label}</p>
        <p className="tabular truncate text-lg font-semibold text-ink" data-testid={testId}>
          {value}
        </p>
      </div>
    </div>
  );
}

// ───────────── Results list + trend ─────────────

export function ResultsPage() {
  useDocumentTitle(t('nav.results'), t('app.candidateDocTitle'));
  const q = useQuery({
    queryKey: ['candidate', 'results'],
    queryFn: () => api<{ items: ResultListItemDto[] }>('/me/results'),
  });
  const items = q.data?.items ?? [];
  const sorted = [...items].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  // The trend shows the latest 12 exams; the cards below list all of them.
  const trend = sorted.slice(-12).map((i) => ({
    label: formatDateTime(i.submittedAt, TZ, { showTimeZone: false }).split(',')[0] ?? i.title,
    value: i.scorePercent,
  }));
  const best = items.length ? Math.max(...items.map((i) => i.scorePercent)) : 0;
  const avg = items.length ? items.reduce((s, i) => s + i.scorePercent, 0) / items.length : 0;
  const last = sorted.at(-1);
  const prev = sorted.at(-2);
  const delta = last && prev ? last.scorePercent - prev.scorePercent : null;

  return (
    <>
      <PageHeader title={t('nav.results')} description={t('results.description')} />
      {q.isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            mascot="results"
            title={t('candidate.resultsEmpty')}
            body={t('candidate.resultsEmptyBody')}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <Reveal variant="scale">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="results-summary">
              <MiniStat
                icon={ListChecks}
                label={t('results.list.taken')}
                value={String(items.length)}
              />
              <MiniStat
                icon={Trophy}
                label={t('results.list.best')}
                value={`${formatNumber(best, 1)}%`}
              />
              <MiniStat
                icon={Target}
                label={t('results.list.average')}
                value={`${formatNumber(avg, 1)}%`}
              />
              <MiniStat
                icon={TrendingUp}
                label={t('results.list.lastChange')}
                value={
                  delta === null ? '–' : `${delta >= 0 ? '+' : ''}${formatNumber(delta, 1)} pts`
                }
              />
            </div>
          </Reveal>

          {trend.length >= 2 ? (
            <Reveal>
              <Card className="p-5">
                <p className="mb-2 font-semibold text-ink">{t('results.trend')}</p>
                <LineChart data={trend} label={t('results.trend')} />
              </Card>
            </Reveal>
          ) : null}

          <ul className="grid gap-3 md:grid-cols-2">
            {[...items]
              .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
              .map((r, i) => (
                <Reveal as="li" key={r.examId} delay={(i % 4) * 70}>
                  <Link
                    to={`/results/${r.examId}`}
                    data-testid="result-row"
                    className="lift card flex items-center gap-4 p-4"
                  >
                    <ScoreRing percent={r.scorePercent} size={64}>
                      <span className="tabular text-sm font-bold text-ink">
                        {formatNumber(r.scorePercent, 0)}%
                      </span>
                    </ScoreRing>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{r.title}</p>
                      <p className="tabular text-xs text-ink-muted">
                        <bdi>{formatDateTime(r.submittedAt, TZ)}</bdi>
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="tabular text-sm font-semibold text-ink">
                          {formatScore(r.totalScore)}
                          <span className="font-normal text-ink-muted">
                            {' '}
                            / {formatScore(r.maxScore)}
                          </span>
                        </span>
                        {r.rank ? (
                          <Badge tone="brand">
                            #{r.rank} / {r.participants}
                          </Badge>
                        ) : null}
                        {r.answerKeyAvailable ? (
                          <Badge tone="success">
                            <KeyRound className="h-3 w-3" aria-hidden /> {t('results.list.key')}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </Link>
                </Reveal>
              ))}
          </ul>
        </div>
      )}
    </>
  );
}

// ───────────── Report card ─────────────

function NotReleased({ error }: { error: ApiError }) {
  const at = typeof error.body.releaseAt === 'string' ? error.body.releaseAt : null;
  return (
    <Card className="p-10 text-center" data-testid="not-released">
      <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-ink">
        <Lock className="h-7 w-7" aria-hidden />
      </span>
      <p className="text-lg font-semibold text-ink">{t('results.notReleased')}</p>
      <p className="mt-1 text-sm text-ink-muted">
        {at
          ? t('results.notReleasedAt', { time: formatDateTime(at, TZ) })
          : t('results.notReleasedBody')}
      </p>
    </Card>
  );
}

/** The answer-sheet picture; "Answer sheet" in the exam list links straight to it. */
function AnswerSheetCard({ examId }: { examId: string }) {
  const q = useQuery<AnswerGridDto, ApiError>({
    queryKey: ['candidate', 'sheet', examId],
    queryFn: () => api<AnswerGridDto>(`/me/results/${examId}/sheet`),
    retry: false,
  });
  const { hash } = useLocation();
  const ready = !!q.data;
  useEffect(() => {
    if (ready && hash === '#answer-sheet')
      document.getElementById('answer-sheet')?.scrollIntoView({ block: 'start' });
  }, [ready, hash]);
  if (!q.data) return null;
  return (
    <Card id="answer-sheet" className="scroll-mt-24 p-5">
      <p className="mb-3 font-semibold text-ink">{t('report.answerSheet')}</p>
      <AnswerGrid
        grid={q.data}
        questionLink={
          q.data.keyAvailable
            ? (n, children) => (
                <Link to={`/results/${examId}/review#q-${n}`} className="text-brand-ink underline">
                  {children}
                </Link>
              )
            : undefined
        }
      />
    </Card>
  );
}

export function ReportCardPage() {
  const { id } = useParams();
  const q = useQuery<ReportCardDto, ApiError>({
    queryKey: ['candidate', 'results', id],
    queryFn: () => api<ReportCardDto>(`/me/results/${id}`),
    retry: false,
  });
  useDocumentTitle(q.data?.title ?? t('nav.results'), t('app.candidateDocTitle'));
  const [view, setView] = useState<'sections' | 'topics'>('sections');
  const back = <BackLink to="/results" label={t('nav.results')} />;
  if (q.isLoading) return <Spinner />;
  if (q.error?.code === 'RESULTS_NOT_RELEASED')
    return (
      <>
        {back}
        <NotReleased error={q.error} />
      </>
    );
  if (!q.data) return <p className="text-danger-ink">{q.error?.message}</p>;
  const c = q.data;
  // Two views of the same result (CR-01 §4): per exam section, or grouped by top-level topic.
  const byTopic = view === 'topics' && c.topics.length > 0;
  const table = byTopic
    ? c.topics.map((g) => ({
        key: g.topicId,
        label: g.name,
        correct: g.correct,
        wrong: g.wrong,
        blank: g.blank,
        score: g.score,
        percent: g.percent,
        averagePercent: null as number | null,
      }))
    : c.sections.map((s) => ({
        key: s.sectionId,
        label: s.title,
        correct: s.correct,
        wrong: s.wrong,
        blank: s.blank,
        score: s.score,
        percent: s.percent,
        averagePercent: s.averagePercent,
      }));
  const max = Math.max(c.maxScore, 0.0001);
  const pct = (v: number | null) => (v === null ? 0 : Math.max(0, (v / max) * 100));

  return (
    <>
      {back}
      <div className="space-y-6" data-testid="report-card">
        {/* Hero: score, rank, release state */}
        <Reveal variant="scale">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-hero-from to-hero-to p-6 text-white shadow-pop sm:p-8">
            <div
              aria-hidden
              className="blob-a pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-3xl"
            />
            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
              <ScoreRing percent={c.scorePercent} light>
                <span className="tabular text-3xl font-bold">
                  {formatNumber(c.scorePercent, 0)}%
                </span>
                <span className="text-[11px] uppercase tracking-wide text-white/70">
                  {t('results.ofMax')}
                </span>
              </ScoreRing>
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold tracking-tight">{c.title}</h1>
                <p className="mt-1 text-sm text-white/75">
                  <bdi>{c.candidateName}</bdi> · {t('report.taken.start')}:{' '}
                  <bdi>{formatDateTime(c.startedAt, TZ)}</bdi> ·{' '}
                  {t('results.submitted', { time: formatDateTime(c.submittedAt, TZ) })}
                </p>
                <p className="tabular mt-4 text-4xl font-bold">
                  {formatScore(c.totalScore)} / {formatScore(c.maxScore)}
                </p>
                <p className="tabular mt-2 text-2xl font-bold" data-testid="imat-score" dir="ltr">
                  <span className="text-sm font-medium text-white/75">
                    {t('results.imatScore')}{' '}
                  </span>
                  {formatScore(c.imatScore)} / {formatScore(c.imatMax)}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {c.rank ? (
                    <span className="tabular inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
                      <Award className="h-4 w-4" aria-hidden /> {t('results.rank')} {c.rank.rank} /{' '}
                      {c.rank.participants}
                    </span>
                  ) : null}
                  {c.rank ? (
                    <span className="tabular rounded-full bg-white/15 px-3 py-1 text-sm">
                      {t('results.percentile', { n: formatNumber(c.rank.percentile, 1) })}
                    </span>
                  ) : null}
                  {c.rank?.status === 'PROVISIONAL' ? (
                    <span className="rounded-full bg-warning/90 px-3 py-1 text-xs font-semibold text-on-brand">
                      {t('results.provisional')}
                    </span>
                  ) : null}
                </div>
                {c.rankPending ? (
                  <p className="mt-3 text-sm text-white/80" data-testid="rank-pending">
                    {t('results.rankPending')}
                  </p>
                ) : null}
              </div>
              {c.answerKeyAvailable ? (
                <Link
                  to={`/results/${c.examId}/review`}
                  className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-brand-deep hover:bg-brand-50 sm:self-center"
                  data-testid="open-review"
                >
                  <FileText className="h-4 w-4" /> {t('results.review')}
                </Link>
              ) : null}
            </div>
          </div>
        </Reveal>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Answers */}
          <Reveal delay={60}>
            <Card className="h-full p-5">
              <p className="mb-4 font-semibold text-ink">{t('results.answers')}</p>
              <AnswerSplit
                correct={c.correct}
                wrong={c.wrong}
                blank={c.blank}
                labels={{
                  correct: t('results.correct'),
                  wrong: t('results.wrong'),
                  blank: t('results.blank'),
                }}
              />
              <p className="tabular mt-4 text-sm text-ink-muted">
                {t('results.accuracy', { n: formatNumber(c.percent, 1) })}
              </p>
            </Card>
          </Reveal>

          {/* You vs everyone */}
          <Reveal delay={120}>
            <Card className="h-full p-5">
              <p className="mb-4 font-semibold text-ink">{t('results.compare')}</p>
              <ul className="space-y-3" data-testid="compare">
                {(
                  [
                    ['results.you', c.totalScore, 'bg-brand-600'],
                    ['results.average', c.average, 'bg-accent-500'],
                    ['results.highest', c.highest, 'bg-success'],
                  ] as const
                ).map(([k, v, cls], i) => (
                  <li key={k}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-ink-muted">{t(k as MessageKey)}</span>
                      <span
                        className="tabular font-semibold text-ink"
                        data-testid={k === 'results.average' ? 'avg' : undefined}
                      >
                        {v === null ? '–' : formatScore(v)}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-surface-sunken">
                      <div
                        className={cn('bar-grow h-full rounded-full', cls)}
                        style={{
                          ['--w' as string]: `${pct(v)}%`,
                          transitionDelay: `${250 + i * 120}ms`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
                <Users className="h-4 w-4" aria-hidden />
                {t('results.participants')}:{' '}
                <span className="tabular font-medium text-ink">{c.participants}</span>
              </p>
            </Card>
          </Reveal>
        </div>

        <Reveal delay={40}>
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <p className="mr-auto font-semibold text-ink">{t('report.table')}</p>
              <Button
                variant="secondary"
                size="sm"
                className="print:hidden"
                onClick={() => window.print()}
              >
                {t('report.print')}
              </Button>
            </div>
            {c.figuresProvisional ? (
              <p className="mb-3 text-xs text-ink-muted">{t('report.provisional')}</p>
            ) : null}
            <ReportTable rows={c.table} />
          </Card>
        </Reveal>

        <AnswerSheetCard examId={c.examId} />

        {/* Best and worst of everybody, like the report card candidates know from the previous platform */}
        <Reveal delay={60}>
          <Card className="p-5" data-testid="extremes">
            <p className="mb-4 font-semibold text-ink">{t('results.extremes')}</p>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {(
                [
                  ['results.highest', c.extremes.highestScore, ''],
                  ['results.lowestScore', c.extremes.lowestScore, ''],
                  ['results.highestPercent', c.extremes.highestPercent, '%'],
                  ['results.lowestPercent', c.extremes.lowestPercent, '%'],
                ] as const
              ).map(([k, v, unit]) => (
                <div key={k} className="rounded-xl border border-line p-3">
                  <dt className="text-xs text-ink-muted">{t(k as MessageKey)}</dt>
                  <dd className="tabular mt-0.5 text-xl font-semibold text-ink">
                    {v === null ? '–' : `${formatScore(v)}${unit}`}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-start text-ink-muted">
                    <th className="py-2 font-medium">{t('results.subject')}</th>
                    <th className="py-2 text-end font-medium">{t('results.you')}</th>
                    <th className="py-2 text-end font-medium">{t('results.list.average')}</th>
                    <th className="py-2 text-end font-medium">{t('results.best')}</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {c.sections.map((s) => (
                    <tr key={s.sectionId} className="border-b border-line last:border-0">
                      <td className="py-2" dir="ltr">
                        {s.title}
                      </td>
                      <td className="py-2 text-end font-semibold">{formatNumber(s.percent, 1)}%</td>
                      <td className="py-2 text-end">
                        {s.averagePercent === null ? '–' : `${formatNumber(s.averagePercent, 1)}%`}
                      </td>
                      <td className="py-2 text-end">
                        {s.highestPercent === null ? '–' : `${formatNumber(s.highestPercent, 1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </Reveal>

        {/* By section / by topic */}
        <Reveal delay={80}>
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-ink">
                {byTopic ? t('results.byTopic') : t('results.bySubject')}
              </p>
              {c.topics.length > 0 ? (
                <div
                  role="group"
                  aria-label={t('results.bySubject')}
                  className="inline-flex rounded-lg border border-line p-0.5 text-sm"
                >
                  {(['sections', 'topics'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={view === v}
                      data-testid={`view-${v}`}
                      onClick={() => setView(v)}
                      className={
                        view === v
                          ? 'rounded-md bg-brand-600 px-3 py-1 text-on-brand'
                          : 'rounded-md px-3 py-1 text-ink-muted hover:text-ink'
                      }
                    >
                      {v === 'sections' ? t('results.viewSections') : t('results.viewTopics')}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <BarChart
              key={view}
              label={byTopic ? t('results.byTopic') : t('results.bySubject')}
              data={table.map((r) => ({
                label: r.label,
                value: r.percent,
                compare: r.averagePercent,
              }))}
            />
            {!byTopic ? (
              <p className="mt-3 text-xs text-ink-muted">{t('results.barLegend')}</p>
            ) : null}

            <div className="-mx-5 mt-5 overflow-x-auto border-t border-line">
              <table className="w-full text-sm" data-testid="section-table">
                <thead>
                  <tr className="border-b border-line text-start text-ink-muted">
                    <th className="px-5 py-2 font-medium">
                      {byTopic ? t('results.topic') : t('results.subject')}
                    </th>
                    <th className="px-3 py-2 text-end font-medium">{t('results.correct')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('results.wrong')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('results.blank')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('results.score')}</th>
                    <th className="px-5 py-2 text-end font-medium">%</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {table.map((s) => (
                    <tr key={s.key} className="border-b border-line last:border-0">
                      <td className="px-5 py-2 font-medium text-ink">{s.label}</td>
                      <td className="px-3 py-2 text-end text-success-ink">{s.correct}</td>
                      <td className="px-3 py-2 text-end text-danger-ink">{s.wrong}</td>
                      <td className="px-3 py-2 text-end text-ink-muted">{s.blank}</td>
                      <td className="px-3 py-2 text-end">{formatScore(s.score)}</td>
                      <td className="px-5 py-2 text-end font-semibold">
                        {formatNumber(s.percent, 1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </Reveal>

        <p className="text-xs text-ink-muted">
          {t('results.scoring', {
            correct: formatScore(c.scoring.correct),
            wrong: formatScore(c.scoring.wrong),
            blank: formatScore(c.scoring.blank),
          })}
        </p>
      </div>
    </>
  );
}

// ───────────── Archive ─────────────

export function ArchivePage() {
  useDocumentTitle(t('nav.archive'), t('app.candidateDocTitle'));
  const q = useQuery({
    queryKey: ['candidate', 'archive'],
    queryFn: () => api<{ items: ArchiveItemDto[] }>('/me/archive'),
  });
  const items = q.data?.items ?? [];
  return (
    <>
      <PageHeader title={t('nav.archive')} description={t('archive.description')} />
      {q.isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            mascot="empty"
            title={t('candidate.archiveEmpty')}
            body={t('candidate.archiveEmptyBody')}
          />
        </Card>
      ) : (
        <ol className="relative space-y-3 border-s-2 border-line ps-6">
          {items.map((a, i) => {
            const state = a.released ? 'released' : a.submittedAt ? 'pending' : 'progress';
            return (
              <Reveal as="li" key={a.examId} delay={(i % 6) * 60} className="relative">
                <span
                  aria-hidden
                  className={cn(
                    'absolute -start-[33px] top-5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-surface',
                    state === 'released'
                      ? 'bg-success'
                      : state === 'pending'
                        ? 'bg-warning'
                        : 'bg-brand-600',
                  )}
                />
                <div
                  className="card flex flex-wrap items-center gap-3 px-5 py-4"
                  data-testid="archive-row"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{a.title}</p>
                    <p className="tabular text-sm text-ink-muted">
                      {a.submittedAt ? formatDateTime(a.submittedAt, TZ) : t('archive.inProgress')}
                    </p>
                  </div>
                  {a.released ? (
                    <Link
                      to={`/results/${a.examId}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-ink hover:bg-brand-100"
                    >
                      {t('archive.openReport')} →
                    </Link>
                  ) : a.submittedAt ? (
                    <Badge tone="warning">
                      <Clock3 className="h-3 w-3" aria-hidden />
                      {a.resultsAt
                        ? t('archive.pendingAt', { time: formatDateTime(a.resultsAt, TZ) })
                        : t('archive.pending')}
                    </Badge>
                  ) : (
                    <Link
                      to={`/exams/${a.examId}/room`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-brand-ink"
                    >
                      <PlayCircle className="h-4 w-4" aria-hidden /> {t('archive.resume')} →
                    </Link>
                  )}
                </div>
              </Reveal>
            );
          })}
        </ol>
      )}
    </>
  );
}

// ───────────── Review ─────────────

type ReviewFilter = 'all' | ReviewQuestionDto['status'];

export function ReviewPage() {
  const { id } = useParams();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const q = useQuery<ReviewDto, ApiError>({
    queryKey: ['candidate', 'review', id],
    queryFn: () => api<ReviewDto>(`/me/results/${id}/review`),
    retry: false,
  });
  useDocumentTitle(q.data?.title ?? t('results.review'), t('app.candidateDocTitle'));
  const { hash } = useLocation();
  const loaded = !!q.data;
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [loaded, hash]);
  const counts = useMemo(() => {
    const qs = q.data?.questions ?? [];
    return {
      all: qs.length,
      correct: qs.filter((x) => x.status === 'correct').length,
      wrong: qs.filter((x) => x.status === 'wrong').length,
      blank: qs.filter((x) => x.status === 'blank').length,
    };
  }, [q.data]);
  if (q.isLoading) return <Spinner />;
  if (q.error)
    return (
      <>
        <BackLink to={`/results/${id}`} label={t('results.backToCard')} />
        <Card className="p-10 text-center" data-testid="key-locked">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-ink">
            <Lock className="h-7 w-7" aria-hidden />
          </span>
          <p className="text-ink-muted">{q.error.message}</p>
        </Card>
      </>
    );
  const r = q.data!;
  const mediaUrl = (m: string) =>
    `/api/v1/media/${m}?a=${r.media.attempt}&e=${r.media.expires}&s=${encodeURIComponent(r.media.signature)}`;
  const shown = r.questions.filter((x) => filter === 'all' || x.status === filter);
  const dot = (s: ReviewQuestionDto['status']) =>
    s === 'correct'
      ? 'bg-success text-white'
      : s === 'wrong'
        ? 'bg-danger text-white'
        : 'bg-surface-sunken text-ink-muted';

  return (
    <>
      <BackLink to={`/results/${r.examId}`} label={t('results.backToCard')} />
      <PageHeader title={t('results.reviewTitle', { title: r.title })} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-4" data-testid="review">
          {shown.map((qq) => (
            <Card
              key={qq.number}
              id={`q-${qq.number}`}
              className={cn(
                'scroll-mt-24 border-l-4 p-5',
                qq.status === 'correct'
                  ? 'border-l-success'
                  : qq.status === 'wrong'
                    ? 'border-l-danger'
                    : 'border-l-line',
              )}
              data-testid="review-question"
              data-status={qq.status}
            >
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="tabular font-semibold text-ink">
                  {t('results.questionN', { n: qq.number })}
                </span>
                <span className="text-ink-muted">· {qq.section}</span>
                <Badge
                  tone={
                    qq.status === 'correct'
                      ? 'success'
                      : qq.status === 'wrong'
                        ? 'danger'
                        : 'neutral'
                  }
                >
                  {t(`results.status.${qq.status}` as 'results.status.correct')}
                </Badge>
              </div>
              <div dir="ltr">
                <RichContent doc={qq.stem} mediaUrl={mediaUrl} />
              </div>
              <ul className="mt-3 space-y-2" dir="ltr">
                {qq.options.map((o, i) => {
                  const correct = o.id === qq.correctOptionId;
                  const chosen = o.id === qq.chosenOptionId;
                  return (
                    <li
                      key={o.id}
                      data-correct={correct}
                      data-chosen={chosen}
                      className={cn(
                        'flex items-start gap-3 rounded-lg border px-3 py-2',
                        correct && 'border-success/50 bg-success/5',
                        chosen && !correct && 'border-danger/50 bg-danger/5',
                        !correct && !chosen && 'border-line',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                          correct
                            ? 'bg-success text-white'
                            : chosen
                              ? 'bg-danger text-white'
                              : 'bg-surface-sunken text-ink-muted',
                        )}
                      >
                        {optionLabelAt(i)}
                      </span>
                      <RichContent doc={o.body} mediaUrl={mediaUrl} inline className="flex-1" />
                      {chosen ? (
                        <span className="text-xs text-ink-muted" dir="auto">
                          {t('results.yourAnswer')}
                        </span>
                      ) : null}
                      {correct ? (
                        <span className="text-xs font-medium text-success-ink" dir="auto">
                          {t('results.correctAnswer')}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {qq.explanation ? (
                <div className="mt-3 rounded-lg bg-surface-muted p-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                    {t('editor.explanation')}
                  </p>
                  <RichContent doc={qq.explanation} mediaUrl={mediaUrl} />
                </div>
              ) : null}
            </Card>
          ))}
          {shown.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">{t('results.reviewNone')}</p>
          ) : null}
        </div>

        {/* Navigator: filter and jump to a question */}
        <aside className="order-first lg:order-none">
          <Card className="space-y-4 p-4 lg:sticky lg:top-20">
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={t('results.reviewFilter')}
            >
              {(['all', 'wrong', 'blank', 'correct'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  data-testid={`review-filter-${f}`}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                    filter === f
                      ? 'bg-brand-600 text-on-brand'
                      : 'bg-surface-sunken text-ink-muted hover:text-ink',
                  )}
                >
                  {t(`results.filter.${f}` as MessageKey)}{' '}
                  <span className="tabular">{counts[f]}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-6 gap-1.5" data-testid="review-nav">
              {r.questions.map((qq) => (
                <a
                  key={qq.number}
                  href={`#q-${qq.number}`}
                  onClick={() => setFilter('all')}
                  className={cn(
                    'tabular flex h-8 items-center justify-center rounded-md text-xs font-semibold transition-transform hover:scale-110',
                    dot(qq.status),
                  )}
                  aria-label={t('results.questionN', { n: qq.number })}
                >
                  {qq.number}
                </a>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}
