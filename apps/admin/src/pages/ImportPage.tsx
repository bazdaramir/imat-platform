import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { formatNumber, type ImportJobDto } from '@imat/shared';
import {
  api,
  ApiError,
  API_BASE,
  Badge,
  Bdi,
  Button,
  Card,
  Checkbox,
  cn,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  useToast,
} from '@imat/ui';

export function ImportPage() {
  useDocumentTitle(t('import.title'), t('app.adminDocTitle'));
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [generate, setGenerate] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [credDownloaded, setCredDownloaded] = useState(false);

  const upload = useMutation<ImportJobDto, ApiError>({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('file', file!);
      return api<ImportJobDto>(`/admin/imports/users?generatePasswords=${generate}`, {
        method: 'POST',
        body: fd,
      });
    },
    onSuccess: (job) => {
      qc.setQueryData(['import', job.id], job);
      setJobId(job.id);
      setOnlyErrors(job.invalidRows > 0);
    },
  });

  const job = useQuery({
    queryKey: ['import', jobId],
    queryFn: () => api<ImportJobDto>(`/admin/imports/${jobId}`),
    enabled: !!jobId,
    refetchInterval: (q) =>
      q.state.data && ['QUEUED', 'RUNNING'].includes(q.state.data.status) ? 1000 : false,
  });

  const confirm = useMutation<ImportJobDto, ApiError>({
    mutationFn: () => api<ImportJobDto>(`/admin/imports/${jobId}/confirm`, { method: 'POST' }),
    onSuccess: (j) => qc.setQueryData(['import', j.id], j),
    onError: (e) => toast.error(e.message),
  });

  const reset = () => {
    setJobId(null);
    setFile(null);
    setCredDownloaded(false);
    upload.reset();
    confirm.reset();
    if (fileRef.current) fileRef.current.value = '';
    void qc.invalidateQueries({ queryKey: ['users'] });
    void qc.invalidateQueries({ queryKey: ['tags'] });
  };

  const j = job.data;
  const valid = j ? j.total - j.invalidRows : 0;
  const rows = j ? (onlyErrors ? j.rows.filter((r) => r.errors.length > 0) : j.rows) : [];
  const resultByRow = new Map(j?.results.map((r) => [r.row, r]) ?? []);

  return (
    <>
      <Link
        to="/users"
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('common.back')}
      </Link>
      <PageHeader title={t('import.title')} />

      {!j ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-6">
            <h2 className="font-semibold text-ink">{t('import.step1')}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t('import.step1Body')}</p>
            <a
              href={`${API_BASE}/admin/imports/users/template`}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-ink hover:bg-surface-sunken"
              download
            >
              <Download className="h-4 w-4" /> {t('import.downloadTemplate')}
            </a>
          </Card>
          <Card className="p-6">
            <h2 className="font-semibold text-ink">{t('import.step2')}</h2>
            <label
              className={cn(
                'mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm transition-colors',
                file
                  ? 'border-brand-500 bg-brand-50 text-brand-ink'
                  : 'border-line text-ink-muted hover:border-brand-200',
              )}
            >
              <FileSpreadsheet className="h-8 w-8" aria-hidden />
              <span>{file ? file.name : t('import.chooseFile')}</span>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.csv"
                className="sr-only"
                data-testid="import-file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <Checkbox
              className="mt-4"
              label={t('import.generate')}
              checked={generate}
              onChange={(e) => setGenerate(e.target.checked)}
            />
            {upload.error ? (
              <p
                role="alert"
                className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink"
              >
                {upload.error.message}
              </p>
            ) : null}
            <div className="mt-4 flex justify-end">
              <Button
                disabled={!file}
                loading={upload.isPending}
                icon={<Upload className="h-4 w-4" />}
                onClick={() => upload.mutate()}
              >
                {t('import.upload')}
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        <Card>
          <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
            <div className="flex-1">
              <h2 className="font-semibold text-ink">{t('import.preview')}</h2>
              <p className="tabular text-sm text-ink-muted" data-testid="import-summary">
                {t('import.summary', {
                  total: formatNumber(j.total),
                  valid: formatNumber(valid),
                  invalid: formatNumber(j.invalidRows),
                })}
              </p>
              {j.newTags.length ? (
                <p className="mt-1 text-xs text-ink-muted">
                  {t('import.newTags', { tags: j.newTags.join(', ') })}
                </p>
              ) : null}
            </div>
            <Checkbox
              label={t('import.onlyErrors')}
              checked={onlyErrors}
              onChange={(e) => setOnlyErrors(e.target.checked)}
            />
          </div>

          {j.status === 'PREVIEW' ? (
            <div className="flex flex-wrap justify-end gap-2 border-b border-line bg-surface-muted p-4">
              <Button variant="secondary" onClick={reset}>
                {t('common.cancel')}
              </Button>
              <Button
                disabled={valid === 0}
                loading={confirm.isPending}
                onClick={() => confirm.mutate()}
              >
                {t('import.confirm', { count: formatNumber(valid) })}
              </Button>
            </div>
          ) : j.status === 'QUEUED' || j.status === 'RUNNING' ? (
            <div className="border-b border-line p-4">
              <Spinner label={t('import.running', { done: '' })} />
            </div>
          ) : (
            <div className="flex flex-col gap-3 border-b border-line bg-success/5 p-4 sm:flex-row sm:items-center">
              <p className="tabular flex-1 text-sm font-medium text-ink" data-testid="import-done">
                {j.status === 'COMPLETED'
                  ? t('import.done', { ok: formatNumber(j.ok), failed: formatNumber(j.failed) })
                  : j.status}
              </p>
              {j.credentialsAvailable && !credDownloaded ? (
                <a
                  href={`${API_BASE}/admin/imports/${j.id}/credentials`}
                  onClick={() => {
                    setCredDownloaded(true);
                    setTimeout(() => void job.refetch(), 1500);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-on-brand hover:bg-brand-700"
                  download
                >
                  <Download className="h-4 w-4" /> {t('import.downloadCredentials')}
                </a>
              ) : j.generatePasswords && j.status === 'COMPLETED' ? (
                <span className="text-xs text-ink-muted">{t('import.credentialsGone')}</span>
              ) : null}
              <Button variant="secondary" onClick={reset}>
                {t('import.again')}
              </Button>
            </div>
          )}

          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="sticky top-0 border-b border-line bg-surface-muted text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5">{t('import.row')}</th>
                  <th className="px-4 py-2.5">{t('users.name')}</th>
                  <th className="px-4 py-2.5">{t('users.username')}</th>
                  <th className="px-4 py-2.5">{t('users.phone')}</th>
                  <th className="px-4 py-2.5">{t('users.telegram')}</th>
                  <th className="px-4 py-2.5">{t('users.tags')}</th>
                  <th className="px-4 py-2.5">{t('import.errors')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const result = resultByRow.get(r.row);
                  const bad = r.errors.length > 0 || (result && !result.ok);
                  return (
                    <tr
                      key={r.row}
                      className={bad ? 'bg-danger/5' : undefined}
                      data-testid={bad ? 'import-error-row' : undefined}
                    >
                      <td className="tabular px-4 py-2 text-ink-muted">{r.row}</td>
                      <td className="px-4 py-2">
                        <Bdi>
                          {r.firstName} {r.lastName}
                        </Bdi>
                      </td>
                      <td className="px-4 py-2 font-mono text-xs">{r.username}</td>
                      <td className="tabular px-4 py-2 text-ink-muted" dir="ltr">
                        {r.phone || '–'}
                      </td>
                      <td className="px-4 py-2 text-ink-muted" dir="ltr">
                        {r.telegram ? `@${r.telegram.replace(/^@/, '')}` : '–'}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          {r.tags.map((tg) => (
                            <Badge key={tg}>
                              <Bdi>{tg}</Bdi>
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        {bad ? (
                          <span className="flex items-start gap-1.5 text-danger-ink">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span>
                              {r.errors.length
                                ? r.errors.map((e) => e.message).join(' ')
                                : result?.message}
                            </span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5 text-success-ink">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {t('import.ok')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
