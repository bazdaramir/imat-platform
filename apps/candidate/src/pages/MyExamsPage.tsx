import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarClock, Clock, Globe, ListChecks, PlayCircle } from 'lucide-react';
import {
  formatDateTime,
  formatDurationHuman,
  formatScore,
  formatWindow,
  type CandidateExamDto,
} from '@imat/shared';
import {
  api,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
} from '@imat/ui';

/** Re-render every 30 s so "opens in / closes in" stays current. */
function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function StatusLine({ e, now }: { e: CandidateExamDto; now: number }) {
  if (e.status === 'SCHEDULED') {
    return (
      <Badge tone="brand">
        {t('candidate.exam.opensIn', {
          time: formatDurationHuman(new Date(e.windowStart).getTime() - now),
        })}
      </Badge>
    );
  }
  if (e.status === 'OPEN') {
    return (
      <Badge tone="success">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" aria-hidden />
        {t('candidate.exam.closesIn', {
          time: formatDurationHuman(new Date(e.windowEnd).getTime() - now),
        })}
      </Badge>
    );
  }
  return <Badge>{t('candidate.exam.closed')}</Badge>;
}

function RegionNotice({ e }: { e: CandidateExamDto }) {
  if (e.reason !== 'OTHER_REGION') return null;
  return (
    <p
      className="flex flex-wrap items-center gap-1.5 rounded-lg bg-accent-100 px-3 py-2 text-sm text-accent-700"
      data-testid="region-notice"
    >
      <Globe className="h-4 w-4" /> {t('candidate.exam.otherRegion')}
      {e.homeSiteUrl ? (
        <a href={e.homeSiteUrl} className="font-medium underline" dir="ltr">
          {e.homeSiteUrl.replace(/^https?:\/\//, '')}
        </a>
      ) : null}
    </p>
  );
}

export function MyExamsPage() {
  useDocumentTitle(t('nav.myExams'), t('app.candidateTitle'));
  const now = useNow();
  const q = useQuery({
    queryKey: ['candidate', 'exams'],
    queryFn: () => api<{ items: CandidateExamDto[] }>('/me/exams'),
    refetchInterval: 60_000,
  });
  return (
    <>
      <PageHeader title={t('nav.myExams')} />
      {q.isLoading ? (
        <Spinner />
      ) : !q.data?.items.length ? (
        <Card>
          <EmptyState
            mascot="empty"
            title={t('candidate.myExamsEmpty')}
            body={t('candidate.myExamsEmptyBody')}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {q.data.items.map((e) => (
            <li key={e.id}>
              <Card className="flex h-full flex-col gap-3 p-5" data-testid="candidate-exam">
                <div className="flex flex-wrap items-start gap-2">
                  <h2 className="flex-1 text-base font-semibold text-ink">{e.title}</h2>
                  {e.kind === 'MAKEUP' ? (
                    <Badge tone="accent">{t('exams.kind.MAKEUP')}</Badge>
                  ) : null}
                </div>
                <div className="space-y-1.5 text-sm text-ink-muted">
                  <p className="tabular flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 shrink-0" />{' '}
                    {formatWindow(e.windowStart, e.windowEnd, e.displayTz)}
                  </p>
                  <p className="tabular flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0" />{' '}
                    {t('exams.minutes', { n: e.durationMinutes })} ·{' '}
                    <ListChecks className="h-4 w-4 shrink-0" />{' '}
                    {t('exams.questionsCount', { n: e.questionCount })}
                  </p>
                </div>
                <RegionNotice e={e} />
                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <StatusLine e={e} now={now} />
                  <Link
                    to={`/exams/${e.id}`}
                    className="text-sm font-medium text-brand-600 hover:text-brand-700"
                  >
                    {t('candidate.exam.details')} →
                  </Link>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function ExamInfoPage() {
  const { id } = useParams();
  const now = useNow();
  const q = useQuery({
    queryKey: ['candidate', 'exam', id],
    queryFn: () => api<CandidateExamDto>(`/me/exams/${id}`),
  });
  useDocumentTitle(q.data?.title ?? t('nav.myExams'), t('app.candidateTitle'));
  if (q.isLoading) return <Spinner />;
  if (!q.data) return <p className="text-danger">{q.error?.message}</p>;
  const e = q.data;
  return (
    <>
      <Link
        to="/"
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('candidate.exam.back')}
      </Link>
      <PageHeader
        title={e.title}
        description={e.kind === 'MAKEUP' ? t('candidate.exam.makeupNote') : undefined}
      />
      <Card className="space-y-4 p-5">
        {e.description ? (
          <p className="whitespace-pre-line text-sm text-ink">{e.description}</p>
        ) : null}
        <dl className="tabular grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">{t('exams.window')}</dt>
            <dd className="font-medium text-ink">
              {formatWindow(e.windowStart, e.windowEnd, e.displayTz)}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">{t('exams.duration')}</dt>
            <dd className="font-medium text-ink">
              {t('exams.minutes', { n: e.durationMinutes })} ·{' '}
              {t('exams.questionsCount', { n: e.questionCount })}
            </dd>
          </div>
          {e.resultsReleaseAt ? (
            <div>
              <dt className="text-ink-muted">{t('exams.settings.release')}</dt>
              <dd className="font-medium text-ink">
                {formatDateTime(e.resultsReleaseAt, e.displayTz)}
              </dd>
            </div>
          ) : null}
        </dl>
        <p className="text-sm text-ink-muted">
          {t('candidate.exam.rules', {
            correct: `+${formatScore(e.scoring.correct)}`,
            wrong: formatScore(e.scoring.wrong),
            blank: formatScore(e.scoring.blank),
          })}
        </p>
        <RegionNotice e={e} />
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <StatusLine e={e} now={now} />
          <span className="flex-1" />
          {e.canStart ? (
            <span className="max-w-xs text-xs text-ink-muted">{t('candidate.exam.startNote')}</span>
          ) : null}
          {e.canStart ? (
            <Link to={`/exams/${e.id}/room`} data-testid="start-exam">
              <Button icon={<PlayCircle className="h-4 w-4" />}>{t('candidate.exam.start')}</Button>
            </Link>
          ) : (
            <Button icon={<PlayCircle className="h-4 w-4" />} disabled data-testid="start-exam">
              {t('candidate.exam.start')}
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}
