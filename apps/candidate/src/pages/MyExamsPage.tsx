import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Clock,
  Globe,
  ListChecks,
  PlayCircle,
  Search,
} from 'lucide-react';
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
  Input,
  PageHeader,
  Reveal,
  Spinner,
  t,
  useDocumentTitle,
} from '@imat/ui';
import { TakenExams } from '../reports/TakenExams';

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

const FINISHED_PREVIEW = 6;

function ExamCard({ e, now }: { e: CandidateExamDto; now: number }) {
  return (
    <Card className="lift flex h-full flex-col gap-3 p-5" data-testid="candidate-exam">
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="flex-1 text-base font-semibold text-ink">{e.title}</h3>
        {e.kind === 'MAKEUP' ? <Badge tone="accent">{t('exams.kind.MAKEUP')}</Badge> : null}
      </div>
      <div className="space-y-1.5 text-sm text-ink-muted">
        <p className="tabular flex items-center gap-2">
          <CalendarClock className="h-4 w-4 shrink-0" />{' '}
          <bdi>{formatWindow(e.windowStart, e.windowEnd, e.displayTz)}</bdi>
        </p>
        <p className="tabular flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0" /> {t('exams.minutes', { n: e.durationMinutes })} ·{' '}
          <ListChecks className="h-4 w-4 shrink-0" />{' '}
          {t('exams.questionsCount', { n: e.questionCount })}
        </p>
      </div>
      <RegionNotice e={e} />
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <StatusLine e={e} now={now} />
        <Link
          to={`/exams/${e.id}`}
          className="text-sm font-medium text-brand-ink hover:text-brand-ink"
        >
          {t('candidate.exam.details')} →
        </Link>
      </div>
    </Card>
  );
}

function Group({
  title,
  count,
  tone,
  children,
}: {
  title: string;
  count: number;
  tone?: 'live';
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="mt-8 first:mt-0" aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
        {tone === 'live' ? (
          <span className="h-2 w-2 animate-pulse rounded-full bg-success" aria-hidden />
        ) : null}
        {title}
        <span className="tabular rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-medium normal-case tracking-normal">
          {count}
        </span>
      </h2>
      {children}
    </section>
  );
}

export function MyExamsPage() {
  useDocumentTitle(t('nav.myExams'), t('app.candidateDocTitle'));
  const now = useNow();
  const [filter, setFilter] = useState('');
  const [showAll, setShowAll] = useState(false);
  const q = useQuery({
    queryKey: ['candidate', 'exams'],
    queryFn: () => api<{ items: CandidateExamDto[] }>('/me/exams'),
    refetchInterval: 60_000,
  });
  const items = q.data?.items ?? [];
  const needle = filter.trim().toLowerCase();
  const hit = (e: CandidateExamDto) => !needle || e.title.toLowerCase().includes(needle);
  const byStart = (a: CandidateExamDto, b: CandidateExamDto) =>
    new Date(a.windowStart).getTime() - new Date(b.windowStart).getTime();
  const open = items.filter((e) => e.status === 'OPEN').sort(byStart);
  const upcoming = items.filter((e) => e.status === 'SCHEDULED').sort(byStart);
  const done = items
    .filter((e) => e.status !== 'OPEN' && e.status !== 'SCHEDULED')
    .sort((a, b) => byStart(b, a));
  const next = open[0] ?? upcoming[0];
  const doneShown = (needle || showAll ? done.filter(hit) : done).slice(
    0,
    needle || showAll ? undefined : FINISHED_PREVIEW,
  );

  return (
    <>
      <PageHeader title={t('nav.myExams')} />
      {q.isLoading ? (
        <Spinner />
      ) : !items.length ? (
        <Card>
          <EmptyState
            mascot="empty"
            title={t('candidate.myExamsEmpty')}
            body={t('candidate.myExamsEmptyBody')}
          />
          <div className="px-4 pb-4">
            <TakenExams />
          </div>
        </Card>
      ) : (
        <>
          {next && !needle ? (
            <Reveal variant="scale">
              <div
                className="mb-8 overflow-hidden rounded-2xl bg-gradient-to-br from-hero-from to-hero-to p-6 text-white shadow-pop"
                data-testid="next-exam"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-white/70">
                  {t('candidate.exams.nextUp')}
                </p>
                <h2 className="mt-1 text-2xl font-bold">{next.title}</h2>
                <p className="tabular mt-2 text-sm text-white/80">
                  <bdi>{formatWindow(next.windowStart, next.windowEnd, next.displayTz)}</bdi> ·{' '}
                  {t('exams.minutes', { n: next.durationMinutes })} ·{' '}
                  {t('exams.questionsCount', { n: next.questionCount })}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link
                    to={`/exams/${next.id}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-brand-deep hover:bg-brand-50"
                  >
                    {t('candidate.exams.openExam')} <ArrowRight className="h-4 w-4" />
                  </Link>
                  <span className="inline-flex rounded-full bg-surface px-1.5 py-1">
                    <StatusLine e={next} now={now} />
                  </span>
                </div>
              </div>
            </Reveal>
          ) : null}

          {items.length > 6 ? (
            <div className="relative mb-6 max-w-md">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
                aria-hidden
              />
              <Input
                className="ps-9"
                placeholder={t('candidate.exams.search')}
                aria-label={t('candidate.exams.search')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
          ) : null}

          <Group title={t('candidate.exams.openNow')} count={open.filter(hit).length} tone="live">
            <ul className="grid gap-3 md:grid-cols-2">
              {open.filter(hit).map((e) => (
                <li key={e.id}>
                  <ExamCard e={e} now={now} />
                </li>
              ))}
            </ul>
          </Group>
          <Group title={t('candidate.exams.upcoming')} count={upcoming.filter(hit).length}>
            <ul className="grid gap-3 md:grid-cols-2">
              {upcoming.filter(hit).map((e) => (
                <li key={e.id}>
                  <ExamCard e={e} now={now} />
                </li>
              ))}
            </ul>
          </Group>
          <Group title={t('candidate.exams.finished')} count={done.filter(hit).length}>
            <ul className="grid gap-3 md:grid-cols-2">
              {doneShown.map((e) => (
                <li key={e.id}>
                  <ExamCard e={e} now={now} />
                </li>
              ))}
            </ul>
            {!needle && done.length > FINISHED_PREVIEW ? (
              <div className="mt-4 text-center">
                <Button
                  variant="secondary"
                  data-testid="finished-toggle"
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll
                    ? t('candidate.exams.showLess')
                    : t('candidate.exams.showAll', { n: done.length })}
                </Button>
              </div>
            ) : null}
          </Group>
          {needle ? null : <TakenExams />}
          {needle && !open.some(hit) && !upcoming.some(hit) && !done.some(hit) ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              {t('candidate.exams.noMatch')}
            </p>
          ) : null}
        </>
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
  useDocumentTitle(q.data?.title ?? t('nav.myExams'), t('app.candidateDocTitle'));
  if (q.isLoading) return <Spinner />;
  if (!q.data) return <p className="text-danger-ink">{q.error?.message}</p>;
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
              <bdi>{formatWindow(e.windowStart, e.windowEnd, e.displayTz)}</bdi>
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
                <bdi>{formatDateTime(e.resultsReleaseAt, e.displayTz)}</bdi>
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
