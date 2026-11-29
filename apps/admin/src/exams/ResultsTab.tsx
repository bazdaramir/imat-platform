import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Download, FileText, Send } from 'lucide-react';
import {
  formatDateTime,
  formatScore,
  type AdminResultsDto,
  type RankingSort,
  type RecalculationDto,
  RANKING_SORTS,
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
  /** No tag picked = everybody. */
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [sort, setSort] = useState<RankingSort>('score');
  const [confirmRecalc, setConfirmRecalc] = useState(false);
  const filter = tagIds.length ? tagIds : undefined;
  const q = useQuery({
    queryKey: ['exam-results', exam.id, page, dq, tagIds, sort],
    queryFn: () =>
      api<AdminResultsDto>(
        `/admin/exams/${exam.id}/results${qs({ page, pageSize: 50, q: dq, tagIds: tagIds.join(',') || undefined, sort })}`,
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
  // Recalculation runs on the worker: start it, then follow its progress.
  const job = useQuery({
    queryKey: ['recalculation', exam.id],
    queryFn: () => api<RecalculationDto>(`/admin/exams/${exam.id}/recalculate`),
    refetchInterval: (query) =>
      ['QUEUED', 'RUNNING'].includes(query.state.data?.state ?? '') ? 1000 : false,
  });
  const running = job.data?.state === 'QUEUED' || job.data?.state === 'RUNNING';
  const [following, setFollowing] = useState(false);
  const recalc = useMutation<RecalculationDto, ApiError>({
    mutationFn: () => api(`/admin/exams/${exam.id}/recalculate`, { method: 'POST' }),
    onSuccess: (state) => {
      setConfirmRecalc(false);
      setFollowing(true);
      qc.setQueryData(['recalculation', exam.id], state);
      void qc.invalidateQueries({ queryKey: ['recalculation', exam.id] });
    },
    onError: (e) => {
      setConfirmRecalc(false);
      toast.error(e.message);
    },
  });
  const finished = job.data?.state;
  useEffect(() => {
    if (!following || (finished !== 'DONE' && finished !== 'FAILED')) return;
    setFollowing(false);
    if (finished === 'DONE')
      toast.success(
        t('results.admin.recalculated', {
          n: job.data!.done,
          changed: job.data!.changed ?? 0,
        }),
      );
    else toast.error(t('results.admin.recalculateFailed'));
    void qc.invalidateQueries({ queryKey: ['exam-results', exam.id] });
  }, [following, finished, job.data, qc, exam.id, toast]);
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
          loading={recalc.isPending || running}
          onClick={() => setConfirmRecalc(true)}
          data-testid="recalculate"
        >
          {running && job.data?.total
            ? t('results.admin.recalculating', { done: job.data.done, total: job.data.total })
            : t('results.admin.recalculate')}
        </Button>
        <ExportButton
          examId={exam.id}
          input={{ kind: 'RESULTS_XLSX', withAnswers: false, tagIds: filter, sort }}
          label={t('results.admin.excel')}
          testId="export-xlsx"
        />
        <ExportButton
          examId={exam.id}
          input={{ kind: 'RANKING_PDF', withAnswers: false, tagIds: filter, sort }}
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
        <div className="space-y-2 border-b border-line p-3">
          {d.tags.length ? (
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label={t('results.admin.tagFilter')}
              data-testid="tag-filter"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
                {t('results.admin.tagFilter')}
              </span>
              {d.tags.map((tg) => {
                const on = tagIds.includes(tg.id);
                return (
                  <button
                    key={tg.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setTagIds(on ? tagIds.filter((x) => x !== tg.id) : [...tagIds, tg.id]);
                      setPage(1);
                    }}
                    className={`rounded-full border px-3 py-1 text-sm ${
                      on
                        ? 'border-brand-500 bg-brand-50 text-brand-ink'
                        : 'border-line text-ink-muted hover:border-brand-200'
                    }`}
                  >
                    <bdi>{tg.name}</bdi> ({tg.participants})
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              aria-label={t('results.admin.sort')}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as RankingSort);
                setPage(1);
              }}
              className="sm:w-56"
              data-testid="ranking-sort"
            >
              {RANKING_SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`results.admin.sort.${s}` as 'results.admin.sort.score')}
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
                  <th className="px-3 py-2 font-medium">{t('users.tags')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.score')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('results.imatScore')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('report.percent')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('report.standing')}</th>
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
                        {filter && r.groupRank !== null ? (
                          <span className="ml-1 text-xs text-ink-muted">
                            ({t('results.admin.inGroup', { n: r.groupRank })})
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">
                        {r.firstName} {r.lastName}
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{r.username}</td>
                      <td className="px-3 py-2 text-ink-muted">
                        <bdi>{r.tags.map((x) => x.name).join(', ') || '–'}</bdi>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {r.score === null ? '–' : formatScore(r.score)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.imatScore === null ? '–' : formatScore(r.imatScore)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.percent === null ? '–' : `${r.percent}%`}
                      </td>
                      <td className="px-3 py-2 text-right">{r.standing ?? '–'}</td>
                      <td className="px-3 py-2 text-right">{r.correct ?? '–'}</td>
                      <td className="px-3 py-2 text-right">{r.wrong ?? '–'}</td>
                      <td className="px-3 py-2 text-right">{r.blank ?? '–'}</td>
                      {d.exam.sections.map((s) => (
                        <td key={s.id} className="px-3 py-2 text-right">
                          {by.has(s.id) ? formatScore(by.get(s.id)!.score) : '–'}
                          {r.subjectPercents[s.id] !== undefined ? (
                            <span className="block text-xs text-ink-muted">
                              {r.subjectPercents[s.id]}%
                            </span>
                          ) : null}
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
