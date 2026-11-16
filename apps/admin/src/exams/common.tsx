import { useQuery } from '@tanstack/react-query';
import type { ExamDetailDto, ExamKind, ExamStatus } from '@imat/shared';
import { api, Badge, t, type MessageKey } from '@imat/ui';

export const examKey = (id: string) => ['exam', id] as const;

export function useExam(id: string | undefined) {
  return useQuery({
    queryKey: examKey(id ?? ''),
    queryFn: () => api<ExamDetailDto>(`/admin/exams/${id}`),
    enabled: !!id,
  });
}

const TONE: Record<ExamStatus, 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'accent'> =
  {
    DRAFT: 'warning',
    SCHEDULED: 'brand',
    OPEN: 'success',
    CLOSED: 'neutral',
    RESULTS_PUBLISHED: 'accent',
    ARCHIVED: 'neutral',
  };

export function ExamStatusBadge({ status }: { status: ExamStatus }) {
  return (
    <Badge tone={TONE[status]} className="whitespace-nowrap">
      {status === 'OPEN' ? (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" aria-hidden />
      ) : null}
      {t(`exams.status.${status}` as MessageKey)}
    </Badge>
  );
}

export function ExamKindBadge({ kind }: { kind: ExamKind }) {
  return kind === 'MAKEUP' ? <Badge tone="accent">{t('exams.kind.MAKEUP')}</Badge> : null;
}

/** Time zones offered in the editor (the exam's own zone is always included). */
export const TIME_ZONES = ['Asia/Tehran', 'Europe/Rome', 'Europe/Istanbul', 'Europe/London', 'UTC'];
