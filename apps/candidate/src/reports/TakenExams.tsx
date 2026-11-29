import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, Grid3x3 } from 'lucide-react';
import { formatDateTime, type ArchiveItemDto } from '@imat/shared';
import { api, Card, t } from '@imat/ui';
import { ReportProblemButton } from './ReportProblem';

const TZ = 'Asia/Tehran';
const link =
  'inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-sunken';

/** The exams this candidate finished (CR-03 §6.5): title, start, end, report card, answer sheet, report a problem. */
export function TakenExams() {
  const q = useQuery({
    queryKey: ['candidate', 'archive'],
    queryFn: () => api<{ items: ArchiveItemDto[] }>('/me/archive'),
  });
  const items = (q.data?.items ?? []).filter((x) => x.submittedAt);
  if (!items.length) return null;
  return (
    <section className="mt-8" aria-label={t('report.taken.title')} data-testid="taken-exams">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">
        {t('report.taken.title')}
      </h2>
      <Card className="divide-y divide-line">
        {items.map((e) => (
          <div
            key={e.examId}
            className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center"
            data-testid="taken-exam"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{e.title}</p>
              <p className="tabular mt-0.5 text-xs text-ink-muted">
                {t('report.taken.start')}: <bdi>{formatDateTime(e.windowStart, TZ)}</bdi> ·{' '}
                {t('report.taken.end')}: <bdi>{formatDateTime(e.windowEnd, TZ)}</bdi>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {e.released ? (
                <>
                  <Link to={`/results/${e.examId}`} className={link} data-testid="open-report-card">
                    <ClipboardCheck className="h-4 w-4" aria-hidden />
                    {t('results.backToCard')}
                  </Link>
                  <Link
                    to={`/results/${e.examId}#answer-sheet`}
                    className={link}
                    data-testid="open-answer-sheet"
                  >
                    <Grid3x3 className="h-4 w-4" aria-hidden />
                    {t('report.answerSheet')}
                  </Link>
                </>
              ) : (
                <span className="text-sm text-ink-muted">
                  {e.resultsAt
                    ? t('archive.pendingAt', { time: formatDateTime(e.resultsAt, TZ) })
                    : t('archive.pending')}
                </span>
              )}
              <ReportProblemButton examId={e.examId} title={e.title} />
            </div>
          </div>
        ))}
      </Card>
    </section>
  );
}
