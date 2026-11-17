import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, FileText, Lock } from 'lucide-react';
import {
  formatDateTime,
  formatNumber,
  formatScore,
  optionLabelAt,
  type ArchiveItemDto,
  type ReportCardDto,
  type ResultListItemDto,
  type ReviewDto,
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
  Spinner,
  t,
  useDocumentTitle,
} from '@imat/ui';
import { BarChart, LineChart } from './charts';

const TZ = 'Asia/Tehran';

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'bad' }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{label}</p>
      <p
        className={cn(
          'tabular mt-1 text-2xl font-semibold',
          tone === 'ok' && 'text-success',
          tone === 'bad' && 'text-danger',
          !tone && 'text-ink',
        )}
      >
        {value}
      </p>
    </div>
  );
}

// ───────────── Results list + trend ─────────────

export function ResultsPage() {
  useDocumentTitle(t('nav.results'), t('app.candidateTitle'));
  const q = useQuery({
    queryKey: ['candidate', 'results'],
    queryFn: () => api<{ items: ResultListItemDto[] }>('/me/results'),
  });
  const items = q.data?.items ?? [];
  const trend = [...items]
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .map((i) => ({ label: i.title, value: i.scorePercent }));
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
        <div className="space-y-4">
          {trend.length >= 2 ? (
            <Card className="p-5">
              <p className="mb-2 font-semibold text-ink">{t('results.trend')}</p>
              <LineChart data={trend} label={t('results.trend')} />
            </Card>
          ) : null}
          <Card>
            <ul className="divide-y divide-line">
              {items.map((r) => (
                <li key={r.examId}>
                  <Link
                    to={`/results/${r.examId}`}
                    data-testid="result-row"
                    className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-surface-muted"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{r.title}</p>
                      <p className="tabular text-sm text-ink-muted">
                        {formatDateTime(r.submittedAt, TZ)}
                      </p>
                    </div>
                    <p className="tabular text-sm text-ink-muted">
                      {r.rank ? `#${r.rank} / ${r.participants}` : null}
                    </p>
                    <p className="tabular text-lg font-semibold text-ink">
                      {formatScore(r.totalScore)}
                      <span className="text-sm font-normal text-ink-muted">
                        {' '}
                        / {formatScore(r.maxScore)}
                      </span>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}

// ───────────── Report card ─────────────

function NotReleased({ error }: { error: ApiError }) {
  const at = typeof error.body.releaseAt === 'string' ? error.body.releaseAt : null;
  return (
    <Card className="p-8 text-center" data-testid="not-released">
      <Lock className="mx-auto mb-3 h-8 w-8 text-ink-faint" aria-hidden />
      <p className="font-semibold text-ink">{t('results.notReleased')}</p>
      <p className="mt-1 text-sm text-ink-muted">
        {at
          ? t('results.notReleasedAt', { time: formatDateTime(at, TZ) })
          : t('results.notReleasedBody')}
      </p>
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
  useDocumentTitle(q.data?.title ?? t('nav.results'), t('app.candidateTitle'));
  const [view, setView] = useState<'sections' | 'topics'>('sections');
  const back = (
    <Link
      to="/results"
      className="mb-4 inline-flex items-center gap-1 text-sm text-brand-600 hover:text-brand-700"
    >
      <ChevronLeft className="h-4 w-4" /> {t('nav.results')}
    </Link>
  );
  if (q.isLoading) return <Spinner />;
  if (q.error?.code === 'RESULTS_NOT_RELEASED')
    return (
      <>
        {back}
        <NotReleased error={q.error} />
      </>
    );
  if (!q.data) return <p className="text-danger">{q.error?.message}</p>;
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
  return (
    <>
      {back}
      <PageHeader
        title={c.title}
        description={t('results.submitted', { time: formatDateTime(c.submittedAt, TZ) })}
        actions={
          c.answerKeyAvailable ? (
            <Link
              to={`/results/${c.examId}/review`}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700"
              data-testid="open-review"
            >
              <FileText className="h-4 w-4" /> {t('results.review')}
            </Link>
          ) : null
        }
      />
      <div className="space-y-4" data-testid="report-card">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat
            label={t('results.score')}
            value={`${formatScore(c.totalScore)} / ${formatScore(c.maxScore)}`}
          />
          <Stat label={t('results.correct')} value={String(c.correct)} tone="ok" />
          <Stat
            label={t('results.wrong')}
            value={String(c.wrong)}
            tone={c.wrong ? 'bad' : undefined}
          />
          <Stat label={t('results.blank')} value={String(c.blank)} />
          <Stat
            label={t('results.rank')}
            value={c.rank ? `${c.rank.rank} / ${c.rank.participants}` : '–'}
          />
        </div>
        <Card className="grid gap-4 p-5 sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-faint">{t('results.average')}</p>
            <p className="tabular text-lg font-semibold" data-testid="avg">
              {c.average === null ? '–' : formatScore(c.average)}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-faint">{t('results.highest')}</p>
            <p className="tabular text-lg font-semibold">
              {c.highest === null ? '–' : formatScore(c.highest)}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-ink-faint">
              {t('results.participants')}
            </p>
            <p className="tabular text-lg font-semibold">{c.participants}</p>
          </div>
          {c.rankPending ? (
            <p className="text-sm text-ink-muted sm:col-span-3" data-testid="rank-pending">
              {t('results.rankPending')}
            </p>
          ) : null}
          {c.rank ? (
            <p className="tabular text-sm text-ink-muted sm:col-span-3">
              {t('results.percentile', { n: formatNumber(c.rank.percentile, 1) })}
              {c.rank.status === 'PROVISIONAL' ? ` ${t('results.provisional')}` : ''}
            </p>
          ) : null}
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
                        ? 'rounded-md bg-brand-600 px-3 py-1 text-white'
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
            label={byTopic ? t('results.byTopic') : t('results.bySubject')}
            data={table.map((r) => ({
              label: r.label,
              value: r.percent,
              compare: r.averagePercent,
            }))}
          />
          {!byTopic ? (
            <p className="mt-2 text-xs text-ink-muted">{t('results.barLegend')}</p>
          ) : null}
        </Card>
        <Card className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="section-table">
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                <th className="px-4 py-2 font-medium">
                  {byTopic ? t('results.topic') : t('results.subject')}
                </th>
                <th className="px-4 py-2 text-right font-medium">{t('results.correct')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('results.wrong')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('results.blank')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('results.score')}</th>
                <th className="px-4 py-2 text-right font-medium">%</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {table.map((s) => (
                <tr key={s.key} className="border-b border-line last:border-0">
                  <td className="px-4 py-2 font-medium text-ink">{s.label}</td>
                  <td className="px-4 py-2 text-right">{s.correct}</td>
                  <td className="px-4 py-2 text-right">{s.wrong}</td>
                  <td className="px-4 py-2 text-right">{s.blank}</td>
                  <td className="px-4 py-2 text-right">{formatScore(s.score)}</td>
                  <td className="px-4 py-2 text-right">{formatNumber(s.percent, 1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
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
  useDocumentTitle(t('nav.archive'), t('app.candidateTitle'));
  const q = useQuery({
    queryKey: ['candidate', 'archive'],
    queryFn: () => api<{ items: ArchiveItemDto[] }>('/me/archive'),
  });
  const items = q.data?.items ?? [];
  return (
    <>
      <PageHeader title={t('nav.archive')} description={t('archive.description')} />
      <Card>
        {q.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            mascot="empty"
            title={t('candidate.archiveEmpty')}
            body={t('candidate.archiveEmptyBody')}
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((a) => (
              <li
                key={a.examId}
                className="flex flex-wrap items-center gap-3 px-5 py-4"
                data-testid="archive-row"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{a.title}</p>
                  <p className="tabular text-sm text-ink-muted">
                    {a.submittedAt ? formatDateTime(a.submittedAt, TZ) : t('archive.inProgress')}
                  </p>
                </div>
                {a.released ? (
                  <Link
                    to={`/results/${a.examId}`}
                    className="text-sm font-medium text-brand-600 hover:text-brand-700"
                  >
                    {t('archive.openReport')} →
                  </Link>
                ) : a.submittedAt ? (
                  <Badge tone="warning">
                    {a.resultsAt
                      ? t('archive.pendingAt', { time: formatDateTime(a.resultsAt, TZ) })
                      : t('archive.pending')}
                  </Badge>
                ) : (
                  <Link
                    to={`/exams/${a.examId}/room`}
                    className="text-sm font-medium text-brand-600"
                  >
                    {t('archive.resume')} →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

// ───────────── Review ─────────────

export function ReviewPage() {
  const { id } = useParams();
  const q = useQuery<ReviewDto, ApiError>({
    queryKey: ['candidate', 'review', id],
    queryFn: () => api<ReviewDto>(`/me/results/${id}/review`),
    retry: false,
  });
  useDocumentTitle(q.data?.title ?? t('results.review'), t('app.candidateTitle'));
  if (q.isLoading) return <Spinner />;
  if (q.error)
    return (
      <>
        <Link to={`/results/${id}`} className="text-sm text-brand-600">
          ← {t('results.backToCard')}
        </Link>
        <Card className="mt-4 p-8 text-center" data-testid="key-locked">
          <Lock className="mx-auto mb-3 h-8 w-8 text-ink-faint" aria-hidden />
          <p className="text-ink-muted">{q.error.message}</p>
        </Card>
      </>
    );
  const r = q.data!;
  const mediaUrl = (m: string) =>
    `/api/v1/media/${m}?a=${r.media.attempt}&e=${r.media.expires}&s=${encodeURIComponent(r.media.signature)}`;
  return (
    <>
      <Link
        to={`/results/${r.examId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-brand-600"
      >
        <ChevronLeft className="h-4 w-4" /> {t('results.backToCard')}
      </Link>
      <PageHeader title={t('results.reviewTitle', { title: r.title })} />
      <div className="space-y-4" data-testid="review">
        {r.questions.map((qq) => (
          <Card
            key={qq.number}
            className="p-5"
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
                  qq.status === 'correct' ? 'success' : qq.status === 'wrong' ? 'danger' : 'neutral'
                }
              >
                {t(`results.status.${qq.status}` as 'results.status.correct')}
              </Badge>
            </div>
            <RichContent doc={qq.stem} mediaUrl={mediaUrl} />
            <ul className="mt-3 space-y-2">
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
                      <span className="text-xs text-ink-muted">{t('results.yourAnswer')}</span>
                    ) : null}
                    {correct ? (
                      <span className="text-xs font-medium text-success">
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
      </div>
    </>
  );
}
