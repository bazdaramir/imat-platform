import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatDateTime,
  REPORT_STATUSES,
  type AdminProblemReportDto,
  type ReportStatus,
} from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
  t,
  Textarea,
  useDocumentTitle,
  useToast,
  type MessageKey,
} from '@imat/ui';

const TZ = 'Asia/Tehran';
export const REPORTS_KEY = ['admin-reports'];

function Report({ r }: { r: AdminProblemReportDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reply, setReply] = useState(r.reply ?? '');
  const save = useMutation<unknown, ApiError, ReportStatus>({
    mutationFn: (status) =>
      api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status, reply } }),
    onSuccess: () => {
      toast.success(t('report.admin.saved'));
      void qc.invalidateQueries({ queryKey: REPORTS_KEY });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card className="space-y-3 p-4" data-testid="admin-report">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge
          tone={r.status === 'OPEN' ? 'warning' : r.status === 'ANSWERED' ? 'success' : 'neutral'}
        >
          {t(`report.problem.status.${r.status}` as MessageKey)}
        </Badge>
        <Link to={`/users/${r.userId}`} className="font-semibold text-brand-ink">
          <bdi>{r.name}</bdi>
        </Link>
        <span className="text-ink-muted">{r.username}</span>
        <Link to={`/exams/${r.examId}`} className="text-brand-ink">
          {r.examTitle}
        </Link>
        <span className="font-medium text-ink">
          {t('results.questionN', { n: r.questionNumber })}
        </span>
        <span className="tabular ml-auto text-xs text-ink-faint">
          {formatDateTime(r.createdAt, TZ)}
        </span>
      </div>
      <p className="whitespace-pre-line text-ink" dir="auto">
        {r.message}
      </p>
      <Textarea
        aria-label={t('report.problem.reply')}
        placeholder={t('report.problem.reply')}
        rows={2}
        maxLength={2000}
        dir="auto"
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        data-testid="report-reply"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={save.isPending && save.variables === 'ANSWERED'}
          disabled={!reply.trim()}
          onClick={() => save.mutate('ANSWERED')}
          data-testid="report-answer"
        >
          {t('report.admin.answer')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          loading={save.isPending && save.variables !== 'ANSWERED'}
          onClick={() => save.mutate(r.status === 'CLOSED' ? 'OPEN' : 'CLOSED')}
        >
          {r.status === 'CLOSED' ? t('report.admin.reopen') : t('report.admin.close')}
        </Button>
      </div>
    </Card>
  );
}

export function ReportsPage() {
  useDocumentTitle(t('nav.reports'), t('app.adminDocTitle'));
  const [status, setStatus] = useState<ReportStatus | ''>('');
  const q = useQuery({
    queryKey: [...REPORTS_KEY, status],
    queryFn: () =>
      api<{ items: AdminProblemReportDto[]; open: number }>(
        `/admin/reports${status ? `?status=${status}` : ''}`,
      ),
    refetchInterval: 30_000,
  });
  return (
    <>
      <PageHeader title={t('nav.reports')} description={t('report.admin.description')} />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t('report.status')}>
        {(['', ...REPORT_STATUSES] as const).map((s) => (
          <Button
            key={s || 'all'}
            size="sm"
            variant={status === s ? 'primary' : 'secondary'}
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
          >
            {s ? t(`report.problem.status.${s}` as MessageKey) : t('results.filter.all')}
          </Button>
        ))}
      </div>
      {q.isLoading ? <Spinner /> : null}
      {q.data && !q.data.items.length ? (
        <Card>
          <EmptyState mascot="empty" title={t('report.admin.empty')} />
        </Card>
      ) : null}
      <div className="space-y-3">
        {q.data?.items.map((r) => (
          <Report key={r.id + r.status} r={r} />
        ))}
      </div>
    </>
  );
}
