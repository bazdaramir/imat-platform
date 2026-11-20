import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock } from 'lucide-react';
import {
  formatDateTime,
  utcToZonedWallTime,
  zonedWallTimeToUtc,
  type ExamDetailDto,
} from '@imat/shared';
import { api, ApiError, Button, Card, Field, Input, Select, t, useToast } from '@imat/ui';
import { examKey } from './common';

/**
 * Two-region fairness (CR6): is the exam copied to the international server, and extra time for one
 * region after an outage. The results release of every region moves to the latest end.
 */
export function RegionsCard({ exam }: { exam: ExamDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [region, setRegion] = useState<'INTL' | 'IR'>('INTL');
  const [until, setUntil] = useState(
    utcToZonedWallTime(new Date(new Date(exam.windowEnd).getTime() + 3600_000), exam.displayTz),
  );
  const [reason, setReason] = useState('');
  const save = useMutation<ExamDetailDto, ApiError>({
    mutationFn: () =>
      api<ExamDetailDto>(`/admin/exams/${exam.id}/region-overrides`, {
        method: 'POST',
        body: {
          region,
          windowEnd: zonedWallTimeToUtc(until, exam.displayTz).toISOString(),
          reason,
        },
      }),
    onSuccess: (e) => {
      qc.setQueryData(examKey(e.id), e);
      setReason('');
      toast.success(t('regions.saved'));
    },
  });
  if (exam.status === 'DRAFT') return null;
  return (
    <Card className="space-y-4 p-5" data-testid="regions-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-ink">{t('regions.title')}</p>
        {exam.syncedToIntl === null ? null : exam.syncedToIntl ? (
          <span
            className="inline-flex items-center gap-1 text-sm text-success-ink"
            data-testid="synced-yes"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden /> {t('regions.synced')}
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 text-sm text-warning-ink"
            data-testid="synced-no"
          >
            <Clock className="h-4 w-4" aria-hidden /> {t('regions.pending')}
          </span>
        )}
      </div>
      {exam.regionOverrides.length ? (
        <ul className="space-y-1 text-sm">
          {exam.regionOverrides.map((o) => (
            <li key={o.region} className="tabular" data-testid="region-override">
              <b>{o.region}</b>: {t('regions.until')} {formatDateTime(o.windowEnd, exam.displayTz)}{' '}
              — {o.reason}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-ink-muted">{t('regions.hint')}</p>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={t('regions.region')}>
          {(id) => (
            <Select
              id={id}
              value={region}
              onChange={(e) => setRegion(e.target.value as 'INTL' | 'IR')}
              data-testid="region-select"
            >
              <option value="INTL">INTL</option>
              <option value="IR">IR</option>
            </Select>
          )}
        </Field>
        <Field label={t('regions.newEnd')} error={save.error?.fieldError('windowEnd')}>
          {(id) => (
            <Input
              id={id}
              type="datetime-local"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              data-testid="region-until"
            />
          )}
        </Field>
        <Field label={t('regions.reason')} error={save.error?.fieldError('reason')}>
          {(id) => (
            <Input
              id={id}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              data-testid="region-reason"
            />
          )}
        </Field>
      </div>
      {save.error && save.error.issues.length === 0 ? (
        <p className="text-sm text-danger-ink">{save.error.message}</p>
      ) : null}
      <Button
        variant="secondary"
        loading={save.isPending}
        onClick={() => save.mutate()}
        data-testid="region-save"
      >
        {t('regions.extend')}
      </Button>
    </Card>
  );
}
