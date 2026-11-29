import { Link, useParams } from 'react-router-dom';
import { AnswerSheet } from './AnswerSheet';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import {
  formatDateTime,
  type AdminUserResultDto,
  type ReportCardDto,
  type UserDto,
} from '@imat/shared';
import {
  api,
  Badge,
  Card,
  fullName,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  usePublicConfig,
  ReportTable,
} from '@imat/ui';

/** Every result of one candidate, released or not (Super Admin only). */
export function UserResultsCard({ userId }: { userId: string }) {
  const tz = usePublicConfig().data?.defaultTimeZone ?? 'Asia/Tehran';
  const q = useQuery({
    queryKey: ['user-results', userId],
    queryFn: () => api<{ items: AdminUserResultDto[] }>(`/admin/users/${userId}/results`),
  });
  return (
    <Card className="mt-4 p-6" data-testid="user-results">
      <h2 className="mb-3 text-base font-semibold text-ink">{t('users.results')}</h2>
      {q.isLoading ? <Spinner /> : null}
      {q.error ? <p className="text-danger-ink">{q.error.message}</p> : null}
      {q.data && q.data.items.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('users.results.empty')}</p>
      ) : null}
      {q.data && q.data.items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-faint">
                <th className="py-2 pr-3">{t('users.results.exam')}</th>
                <th className="py-2 pr-3">{t('users.results.submitted')}</th>
                <th className="py-2 pr-3">{t('users.results.score')}</th>
                <th className="py-2 pr-3">{t('users.results.cwb')}</th>
                <th className="py-2 pr-3">{t('users.results.visibility')}</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((r) => (
                <tr key={r.examId} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3 font-medium text-ink">
                    <bdi dir="auto">{r.title}</bdi>
                  </td>
                  <td className="tabular py-2 pr-3 text-ink-muted">
                    {r.submittedAt ? formatDateTime(r.submittedAt, tz) : '—'}
                  </td>
                  <td className="tabular py-2 pr-3">
                    {r.totalScore !== null ? `${r.totalScore} / ${r.maxScore}` : '—'}
                    {r.scorePercent !== null ? (
                      <span className="ml-1 text-ink-muted">({r.scorePercent}%)</span>
                    ) : null}
                  </td>
                  <td className="tabular py-2 pr-3 text-ink-muted">
                    {r.correct !== null ? `${r.correct} / ${r.wrong} / ${r.blank}` : '—'}
                  </td>
                  <td className="py-2 pr-3">
                    {r.submittedAt === null ? (
                      <Badge tone="neutral">{t('users.results.inProgress')}</Badge>
                    ) : r.releasedToCandidate ? (
                      <Badge tone="success">{t('users.results.released')}</Badge>
                    ) : (
                      <Badge tone="warning">{t('users.results.hidden')}</Badge>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {r.submittedAt ? (
                      <Link
                        to={`/users/${userId}/results/${r.examId}`}
                        className="font-medium text-brand-ink"
                        data-testid={`report-card-${r.examId}`}
                      >
                        {t('users.results.reportCard')}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}

/** One candidate's full report card, ignoring the release setting (Super Admin only). */
export function UserReportCardPage() {
  const { id, examId } = useParams();
  const tz = usePublicConfig().data?.defaultTimeZone ?? 'Asia/Tehran';
  const user = useQuery({
    queryKey: ['user', id],
    queryFn: () => api<UserDto>(`/admin/users/${id}`),
  });
  const card = useQuery({
    queryKey: ['user-report-card', id, examId],
    queryFn: () => api<ReportCardDto>(`/admin/users/${id}/results/${examId}`),
  });
  useDocumentTitle(t('users.results.reportCard'), t('app.adminDocTitle'));
  const c = card.data;
  return (
    <>
      <Link
        to={`/users/${id}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('common.back')}
      </Link>
      {card.isLoading ? <Spinner /> : null}
      {card.error ? <p className="text-danger-ink">{card.error.message}</p> : null}
      {c ? (
        <div data-testid="admin-report-card">
          <PageHeader
            title={<bdi dir="auto">{c.title}</bdi>}
            description={
              <span>
                {user.data ? <bdi dir="auto">{fullName(user.data)}</bdi> : null} ·{' '}
                <span className="tabular">{formatDateTime(c.submittedAt, tz)}</span>
              </span>
            }
          />
          <Card className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={t('users.results.score')} value={`${c.totalScore} / ${c.maxScore}`} />
            <Stat label={t('results.imatScore')} value={String(c.imatScore)} />
            <Stat label={t('users.results.scorePercent')} value={`${c.scorePercent}%`} />
            <Stat label={t('users.results.cwb')} value={`${c.correct} / ${c.wrong} / ${c.blank}`} />
            <Stat
              label={t('users.results.rank')}
              value={c.rank ? `${c.rank.rank} / ${c.rank.participants}` : '—'}
            />
            <Stat
              label={t('users.results.average')}
              value={c.average !== null ? String(c.average) : '—'}
            />
            <Stat
              label={t('users.results.highest')}
              value={c.highest !== null ? String(c.highest) : '—'}
            />
            <Stat
              label={t('results.lowestScore')}
              value={c.extremes.lowestScore !== null ? String(c.extremes.lowestScore) : '—'}
            />
          </Card>
          <Card className="mt-4 p-6">
            <h2 className="mb-3 text-base font-semibold text-ink">{t('report.table')}</h2>
            <ReportTable rows={c.table} />
          </Card>
          <Card className="mt-4 p-6">
            <h2 className="mb-3 text-base font-semibold text-ink">{t('users.results.sections')}</h2>
            <Breakdown
              rows={c.sections.map((s) => ({
                key: s.sectionId,
                name: s.title,
                correct: s.correct,
                wrong: s.wrong,
                blank: s.blank,
                score: s.score,
                percent: s.percent,
              }))}
            />
          </Card>
          {c.topics.length ? (
            <Card className="mt-4 p-6">
              <h2 className="mb-3 text-base font-semibold text-ink">{t('users.results.topics')}</h2>
              <Breakdown
                rows={c.topics.map((s) => ({
                  key: s.topicId,
                  name: s.name,
                  correct: s.correct,
                  wrong: s.wrong,
                  blank: s.blank,
                  score: s.score,
                  percent: s.percent,
                }))}
              />
            </Card>
          ) : null}
          <AnswerSheet userId={id!} examId={examId!} />
        </div>
      ) : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="tabular mt-1 text-xl font-semibold text-ink">{value}</p>
    </div>
  );
}

function Breakdown({
  rows,
}: {
  rows: {
    key: string;
    name: string;
    correct: number;
    wrong: number;
    blank: number;
    score: number;
    percent: number;
  }[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-faint">
            <th className="py-2 pr-3">{t('users.results.name')}</th>
            <th className="py-2 pr-3">{t('users.results.correct')}</th>
            <th className="py-2 pr-3">{t('users.results.wrong')}</th>
            <th className="py-2 pr-3">{t('users.results.blank')}</th>
            <th className="py-2 pr-3">{t('users.results.score')}</th>
            <th className="py-2">%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="tabular border-b border-line last:border-0">
              <td className="py-2 pr-3 font-medium text-ink">
                <bdi dir="auto">{r.name}</bdi>
              </td>
              <td className="py-2 pr-3">{r.correct}</td>
              <td className="py-2 pr-3">{r.wrong}</td>
              <td className="py-2 pr-3">{r.blank}</td>
              <td className="py-2 pr-3">{r.score}</td>
              <td className="py-2">{r.percent}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
