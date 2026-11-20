import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { formatDateTime } from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  useToast,
} from '@imat/ui';

interface SyncStatus {
  enabled: boolean;
  region: string;
  peerConfigured: boolean;
  linkHealthy: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastPushedId: number;
  pendingOutbox: number;
  lagSeconds: number | null;
  pullCompleteAt: string | null;
  clockSkewMs: number | null;
  clockOk: boolean;
  consecutiveFailures: number;
  nextRetryAt: string | null;
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 last:border-0">
      <dt className="text-sm text-ink-muted">{k}</dt>
      <dd className="tabular text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

/** Operators' view of the link between the two servers (IR side drives the sync). */
export function SyncPage() {
  useDocumentTitle(t('sync.title'), t('app.adminDocTitle'));
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['sync-status'],
    queryFn: () => api<SyncStatus>('/admin/sync/status'),
    refetchInterval: 5000,
  });
  const run = useMutation<unknown, ApiError>({
    mutationFn: () => api('/admin/sync/run', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sync-status'] }),
    onError: (e) => toast.error(e.message),
  });
  const snap = useMutation<{ queued: number }, ApiError>({
    mutationFn: () => api('/admin/sync/snapshot', { method: 'POST' }),
    onSuccess: (r) => {
      toast.success(t('sync.queued', { n: r.queued }));
      void qc.invalidateQueries({ queryKey: ['sync-status'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const s = q.data;
  if (!s) return <Spinner />;
  const lag = s.lagSeconds ?? 0;
  return (
    <>
      <PageHeader
        title={t('sync.title')}
        description={t('sync.description')}
        actions={
          s.peerConfigured ? (
            <Button
              icon={<RefreshCw className="h-4 w-4" />}
              loading={run.isPending}
              onClick={() => run.mutate()}
              data-testid="sync-run"
            >
              {t('sync.runNow')}
            </Button>
          ) : null
        }
      />
      {!s.peerConfigured ? (
        <Card className="p-6 text-sm text-ink-muted" data-testid="sync-single">
          {t('sync.single')}
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="flex items-center gap-3 p-5" data-testid="sync-health">
            {s.linkHealthy ? (
              <>
                <CheckCircle2 className="h-6 w-6 text-success-ink" aria-hidden />
                <div>
                  <p className="font-semibold text-ink">{t('sync.healthy')}</p>
                  <p className="text-sm text-ink-muted">{t('sync.healthyHint')}</p>
                </div>
              </>
            ) : (
              <>
                <AlertTriangle className="h-6 w-6 text-danger-ink" aria-hidden />
                <div>
                  <p className="font-semibold text-danger-ink">{t('sync.down')}</p>
                  <p className="text-sm text-ink-muted">{t('sync.downHint')}</p>
                </div>
              </>
            )}
          </Card>
          <Card>
            <dl>
              <Row k={t('sync.lastSuccess')}>
                {s.lastSuccessAt ? formatDateTime(s.lastSuccessAt) : '–'}
              </Row>
              <Row k={t('sync.pending')}>
                {s.pendingOutbox}{' '}
                {lag > 600 ? <Badge tone="danger">{t('sync.lagHigh')}</Badge> : null}
              </Row>
              <Row k={t('sync.lag')}>{lag}s</Row>
              <Row k={t('sync.pulled')}>
                {s.pullCompleteAt ? formatDateTime(s.pullCompleteAt) : '–'}
              </Row>
              <Row k={t('sync.skew')}>
                {s.clockSkewMs === null ? '–' : `${s.clockSkewMs} ms`}{' '}
                {s.clockOk ? null : <Badge tone="danger">{t('sync.skewHigh')}</Badge>}
              </Row>
              <Row k={t('sync.failures')}>{s.consecutiveFailures}</Row>
              {s.nextRetryAt ? (
                <Row k={t('sync.nextRetry')}>{formatDateTime(s.nextRetryAt)}</Row>
              ) : null}
              {s.lastError ? (
                <Row k={t('sync.lastError')}>
                  <span className="break-all text-danger-ink" data-testid="sync-error">
                    {s.lastError}
                  </span>
                </Row>
              ) : null}
            </dl>
          </Card>
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <p className="font-medium text-ink">{t('sync.snapshot')}</p>
              <p className="text-sm text-ink-muted">{t('sync.snapshotHint')}</p>
            </div>
            <Button
              variant="secondary"
              loading={snap.isPending}
              onClick={() => snap.mutate()}
              data-testid="sync-snapshot"
            >
              {t('sync.snapshotBtn')}
            </Button>
          </Card>
        </div>
      )}
    </>
  );
}
