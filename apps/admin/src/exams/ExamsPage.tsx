import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { formatWindow, type ExamListItemDto, type ExamStatus, type Paginated } from '@imat/shared';
import {
  api,
  Button,
  Card,
  cn,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  qs,
  Spinner,
  t,
  useDebounced,
  useDocumentTitle,
  type MessageKey,
} from '@imat/ui';
import { ExamKindBadge, ExamStatusBadge } from './common';
import { NewExamModal } from './NewExamModal';

const FILTERS: (ExamStatus | '')[] = ['', 'DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED', 'ARCHIVED'];

export function ExamsPage() {
  useDocumentTitle(t('exams.title'), t('app.adminDocTitle'));
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q, 300);
  const status = (params.get('status') ?? '') as ExamStatus | '';
  const page = Number(params.get('page') ?? 1);
  const [creating, setCreating] = useState(false);

  const list = useQuery({
    queryKey: ['exams', { dq, status, page }],
    queryFn: () =>
      api<Paginated<ExamListItemDto>>(`/admin/exams${qs({ q: dq, status, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
  const set = (patch: Record<string, string | number>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === '') next.delete(k);
      else next.set(k, String(v));
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title={t('exams.title')}
        description={t('exams.description')}
        actions={
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setCreating(true)}
            data-testid="new-exam"
          >
            {t('exams.new')}
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <Input
              className="pl-9"
              value={q}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              onChange={(e) => {
                setQ(e.target.value);
                set({ q: e.target.value });
              }}
            />
          </div>
          <div className="flex flex-wrap gap-1" role="tablist">
            {FILTERS.map((f) => (
              <button
                key={f || 'all'}
                role="tab"
                aria-selected={status === f}
                onClick={() => set({ status: f })}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium',
                  status === f
                    ? 'bg-brand-50 text-brand-ink'
                    : 'text-ink-muted hover:bg-surface-sunken',
                )}
              >
                {f ? t(`exams.status.${f}` as MessageKey) : t('common.all')}
              </button>
            ))}
          </div>
        </div>
        {list.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : !list.data?.items.length ? (
          <EmptyState
            title={t('exams.empty')}
            action={
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
                {t('exams.new')}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {list.data.items.map((e) => (
              <li key={e.id}>
                <Link
                  to={`/exams/${e.id}`}
                  className="flex flex-col gap-2 px-4 py-4 transition-colors hover:bg-surface-muted sm:flex-row sm:items-center"
                  data-testid="exam-row"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{e.title}</span>
                      <ExamKindBadge kind={e.kind} />
                    </div>
                    <p className="tabular mt-1 text-sm text-ink-muted">
                      {formatWindow(e.windowStart, e.windowEnd, e.displayTz)}
                    </p>
                  </div>
                  <div className="tabular flex items-center gap-4 text-sm text-ink-muted">
                    <span>{t('exams.questionsCount', { n: e.questionCount })}</span>
                    <span>{t('exams.minutes', { n: e.durationMinutes })}</span>
                    <ExamStatusBadge status={e.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {list.data && list.data.total > 0 ? (
          <div className="border-t border-line">
            <Pagination
              page={page}
              pageSize={20}
              total={list.data.total}
              onPage={(p) => set({ page: p })}
            />
          </div>
        ) : null}
      </Card>
      <NewExamModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
