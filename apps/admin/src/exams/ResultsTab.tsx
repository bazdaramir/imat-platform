import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Download, FileText, Send } from 'lucide-react';
import {
  formatDateTime,
  formatScore,
  type AdminResultsDto,
  type ExamDetailDto,
  type ExportCreateInput,
  type ExportJobDto,
} from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  ConfirmModal,
  Input,
  Pagination,
  Select,
  qs,
  Spinner,
  t,
  useDebounced,
  useToast,
} from '@imat/ui';
import { API_BASE } from '@imat/ui';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="text-xs uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="tabular mt-0.5 text-xl font-semibold text-ink">{value}</p>
    </div>
  );
}

/** Starts an export, polls until it is ready, then downloads it. */
function ExportButton({
  examId,
  input,
  label,
  testId,
}: {
  examId: string;
  input: ExportCreateInput;
  label: string;
  testId: string;
}) {
  const toast = useToast();
  const [jobId, setJobId] = useState<string | null>(null);
  const start = useMutation<ExportJobDto, ApiError>({
    mutationFn: () =>
      api<ExportJobDto>(`/admin/exams/${examId}/exports`, { method: 'POST', body: input }),
    onSuccess: (j) => setJobId(j.id),
    onError: (e) => toast.error(e.message),
  });
  const job = useQuery({
    queryKey: ['export', jobId],
    queryFn: () => api<ExportJobDto>(`/admin/exports/${jobId}`),
    enabled: !!jobId,
    refetchInterval: (q) =>
      q.state.data && ['COMPLETED', 'FAILED'].includes(q.state.data.status) ? false : 1000,
  });
  const status = job.data?.status;
  useEffect(() => {
    if (status === 'COMPLETED' && jobId) {
      window.location.assign(`${API_BASE}/admin/exports/${jobId}/download`);
      setJobId(null);
    } else if (status === 'FAILED') {
      toast.error(job.data?.error ?? t('results.admin.exportFailed'));
      setJobId(null);
    }
  }, [status, jobId, job.data?.error, toast]);
  return (
    <Button
      variant="secondary"
      size="sm"
      icon={
        input.kind === 'RESULTS_XLSX' ? (
          <Download className="h-4 w-4" />
        ) : (
          <FileText className="h-4 w-4" />
        )
      }
      loading={start.isPending || !!jobId}
      onClick={() => start.mutate()}
      data-testid={testId}
    >
      {label}
    </Button>
  );
}

export function ResultsTab({ exam }: { exam: ExamDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const dq = useDebounced(text, 300);
  /** '' = every university. */
  const [universityId, setUniversityId] = useState('');
  const [confirmRecalc, setConfirmRecalc] = useState(false);
  const filter = universityId || undefined;
  const q = useQuery({
    queryKey: ['exam-results', exam.id, page, dq, universityId],
    queryFn: () =>
      api<AdminResultsDto>(
        `/admin/exams/${exam.id}/results${qs({ page, pageSize: 50, q: dq, universityId: filter })}`,
      ),
    refetchInterval: 15_000,
  });
  const publish = useMutation<AdminResultsDto, ApiError>({
    mutationFn: () => api(`/admin/exams/${exam.id}/results/publish`, { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('results.admin.published'));
      void qc.invalidateQueries({ queryKey: ['exam-results', exam.id] });
    },
    onError: (e) => toast.error(e.message),
  });
  const recalc = useMutation<{ attempts: number; changed: number }, ApiError>({
    mutationFn: () => api(`/admin/exams/${exam.id}/recalculate`, { method: 'POST' }),
    onSuccess: (r) => {
      setConfirmRecalc(false);
      toast.success(t('results.admin.recalculated', { n: r.attempts, changed: r.changed }));
      void qc.invalidateQueries({ queryKey: ['exam-results', exam.id] });
    },
    onError: (e) => {
      setConfirmRecalc(false);
      toast.error(e.message);
    },
  });
  if (q.isLoading) return <Spinner />;
  if (!q.data) return <p className="text-danger-ink">{q.error?.message}</p>;
  const d = q.data;
  const released = d.exam.resultsPublishedAt !== null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t('results.admin.started')} value={String(d.stats.started)} />
        <Stat label={t('results.admin.submitted')} value={String(d.stats.submitted)} />
        <Stat
          label={t('results.average')}
          value={d.stats.average === null ? '–' : formatScore(d.stats.average)}
        />
        <Stat
          label={t('results.highest')}
          value={d.stats.highest === null ? '–' : formatScore(d.stats.highest)}
        />
        <Stat
          label={t('results.admin.lowest')}
          value={d.stats.lowest === null ? '–' : formatScore(d.stats.lowest)}
        />
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="mr-auto text-sm">
          <p className="font-medium text-ink">
            {t(
              `results.admin.mode.${d.exam.resultsRelease}` as 'results.admin.mode.AT_SCHEDULED_TIME',
            )}{' '}
            {released ? (
              <Badge tone="success">{t('results.admin.released')}</Badge>
            ) : (
              <Badge tone="warning">{t('results.admin.notReleased')}</Badge>
            )}
          </p>
          <p className="text-ink-muted">
            {d.exam.resultsReleaseAt && d.exam.resultsRelease === 'AT_SCHEDULED_TIME'
              ? t('results.admin.releaseAt', { time: formatDateTime(d.exam.resultsReleaseAt) })
              : null}
          </p>
        </div>
        <Button
          size="sm"
          icon={<Send className="h-4 w-4" />}
          loading={publish.isPending}
          onClick={() => publish.mutate()}
          data-testid="publish-results"
        >
          {d.exam.resultsRelease === 'MANUAL_BY_ADMIN' && !released
            ? t('results.admin.publish')
            : t('results.admin.recompute')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon={<Calculator className="h-4 w-4" />}
          loading={recalc.isPending}
          onClick={() => setConfirmRecalc(true)}
          data-testid="recalculate"
        >
          {t('results.admin.recalculate')}
        </Button>
        <ExportButton
          examId={exam.id}
          input={{ kind: 'RESULTS_XLSX', withAnswers: false, universityId: filter }}
          label={t('results.admin.excel')}
          testId="export-xlsx"
        />
        <ExportButton
          examId={exam.id}
          input={{ kind: 'RANKING_PDF', withAnswers: false, universityId: filter }}
          label={t('results.admin.rankingPdf')}
          testId="export-ranking"
        />
        <ExportButton
          examId={exam.id}
          input={{ kind: 'REPORTCARD_PDF', withAnswers: false }}
          label={t('results.admin.cardsPdf')}
          testId="export-cards"
        />
        <ExportButton
          examId={exam.id}
          input={{ kind: 'QUESTIONS_PDF', withAnswers: false }}
          label={t('results.admin.questionsPdf')}
          testId="export-questions"
        />
        <ExportButton
          examId={exam.id}
          input={{ kind: 'QUESTIONS_PDF', withAnswers: true }}
          label={t('results.admin.keyPdf')}
          testId="export-key"
        />
        <ExportButton
          examId={exam.id}
          input={{ kind: 'EXAM_JSON', withAnswers: true }}
          label={t('results.admin.examJson')}
          testId="export-json"
        />
      </Card>

      <Card>
        <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row">
          <Select
            aria-label={t('results.admin.university')}
            value={universityId}
            onChange={(e) => {
              setUniversityId(e.target.value);
              setPage(1);
            }}
            className="sm:w-72"
            data-testid="university-filter"
          >
            <option value="">{t('results.admin.allUniversities')}</option>
            {d.universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.participants})
              </option>
            ))}
          </Select>
          <Input
            value={text}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
            onChange={(e) => {
              setText(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {d.items.length === 0 ? (
          <p className="p-6 text-sm text-ink-muted">{t('results.admin.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="results-table">
              <thead>
                <tr className="border-b border-line text-left text-ink-muted">
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">{t('users.name')}</th>
                  <th className="px-3 py-2 font-medium">{t('users.username')}</th>
                  <th className="px-3 py-2 font-medium">{t('results.admin.university')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.score')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.imatScore')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.correct')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.wrong')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.blank')}</th>
                  {d.exam.sections.map((s) => (
                    <th key={s.id} className="px-3 py-2 text-right font-medium">
                      {s.title}
                    </th>
                  ))}
                  <th className="px-3 py-2 font-medium">{t('results.admin.ended')}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="tabular">
                {d.items.map((r) => {
                  const by = new Map(r.sections.map((s) => [s.sectionId, s]));
                  return (
                    <tr
                      key={r.attemptId}
                      className="border-b border-line last:border-0"
                      data-testid="result-row"
                    >
                      <td className="whitespace-nowrap px-3 py-2">
                        {r.rank ?? '–'}
                        {universityId && r.groupRank !== null ? (
                          <span className="ml-1 text-xs text-ink-muted">
                            ({t('results.admin.inGroup', { n: r.groupRank })})
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">
                        {r.firstName} {r.lastName}
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{r.username}</td>
                      <td className="px-3 py-2 text-ink-muted">{r.university ?? '–'}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {r.score === null ? '–' : formatScore(r.score)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.imatScore === null ? '–' : formatScore(r.imatScore)}
                      </td>
                      <td className="px-3 py-2 text-right">{r.correct ?? '–'}</td>
                      <td className="px-3 py-2 text-right">{r.wrong ?? '–'}</td>
                      <td className="px-3 py-2 text-right">{r.blank ?? '–'}</td>
                      {d.exam.sections.map((s) => (
                        <td key={s.id} className="px-3 py-2 text-right">
                          {by.has(s.id) ? formatScore(by.get(s.id)!.score) : '–'}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-ink-muted">
                        {r.submitReason ?? t('results.admin.inProgress')}
                      </td>
                      <td className="px-3 py-2">
                        {r.submittedAt ? (
                          <ExportButton
                            examId={exam.id}
                            input={{
                              kind: 'REPORTCARD_PDF',
                              withAnswers: false,
                              attemptId: r.attemptId,
                            }}
                            label="PDF"
                            testId={`card-${r.username}`}
                          />
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-line">
          <Pagination page={page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
        </div>
      </Card>
      <ConfirmModal
        open={confirmRecalc}
        title={t('results.admin.recalculate')}
        body={t('results.admin.recalculateConfirm')}
        confirmLabel={t('results.admin.recalculate')}
        loading={recalc.isPending}
        onConfirm={() => recalc.mutate()}
        onClose={() => setConfirmRecalc(false)}
      />
    </div>
  );
}
