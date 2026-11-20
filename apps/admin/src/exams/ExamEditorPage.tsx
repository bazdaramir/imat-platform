import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, ArrowLeft, Lock, Rocket, Trash2, Undo2 } from 'lucide-react';
import { formatWindow, type ExamDetailDto } from '@imat/shared';
import {
  api,
  ApiError,
  Button,
  cn,
  ConfirmModal,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  useMe,
  useToast,
  type MessageKey,
} from '@imat/ui';
import { examKey, ExamKindBadge, ExamStatusBadge, useExam } from './common';
import { QuestionsTab } from './QuestionsTab';
import { SettingsTab } from './SettingsTab';
import { AccessTab } from './AccessTab';
import { MakeupTab } from './MakeupTab';
import { ResultsTab } from './ResultsTab';

const TABS = ['questions', 'settings', 'access', 'makeup', 'results'] as const;
type Tab = (typeof TABS)[number];

export function ExamEditorPage() {
  const { id } = useParams();
  const exam = useExam(id);
  const me = useMe();
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'questions') as Tab;
  const [confirmDelete, setConfirmDelete] = useState(false);
  useDocumentTitle(exam.data?.title ?? t('exams.title'), t('app.adminDocTitle'));

  const action = useMutation<
    ExamDetailDto | { ok: true },
    ApiError,
    'publish' | 'unpublish' | 'archive' | 'delete'
  >({
    mutationFn: (a) =>
      a === 'delete'
        ? api(`/admin/exams/${id}`, { method: 'DELETE' })
        : api<ExamDetailDto>(`/admin/exams/${id}/${a}`, { method: 'POST' }),
    onSuccess: (r, a) => {
      void qc.invalidateQueries({ queryKey: ['exams'] });
      if (a === 'delete') return navigate('/exams');
      qc.setQueryData(examKey(id!), r);
      if (a === 'publish') toast.success(t('exams.published'));
    },
    onError: (e) => toast.error(e.message),
  });

  if (exam.isLoading) return <Spinner />;
  if (exam.error || !exam.data) return <p className="text-danger-ink">{exam.error?.message}</p>;
  const e = exam.data;
  const tabLabel: Record<Tab, MessageKey> = {
    questions: 'exams.tab.questions',
    settings: 'exams.tab.settings',
    access: 'exams.tab.access',
    makeup: 'exams.tab.makeup',
    results: 'exams.tab.results',
  };

  return (
    <>
      <Link
        to="/exams"
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('exams.title')}
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {e.title} <ExamKindBadge kind={e.kind} /> <ExamStatusBadge status={e.status} />
          </span>
        }
        description={
          <span className="tabular" data-testid="exam-window">
            {formatWindow(e.windowStart, e.windowEnd, e.displayTz)} ·{' '}
            {t('exams.minutes', { n: e.durationMinutes })}
          </span>
        }
        actions={
          isSuper ? (
            <>
              {e.status === 'DRAFT' ? (
                <>
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="h-4 w-4" />}
                    onClick={() => setConfirmDelete(true)}
                  >
                    {t('common.delete')}
                  </Button>
                  <Button
                    icon={<Rocket className="h-4 w-4" />}
                    disabled={e.publishIssues.length > 0}
                    loading={action.isPending && action.variables === 'publish'}
                    onClick={() => action.mutate('publish')}
                    data-testid="publish"
                  >
                    {t('exams.publish')}
                  </Button>
                </>
              ) : null}
              {e.status === 'SCHEDULED' ? (
                <Button
                  variant="secondary"
                  icon={<Undo2 className="h-4 w-4" />}
                  onClick={() => action.mutate('unpublish')}
                  data-testid="unpublish"
                >
                  {t('exams.unpublish')}
                </Button>
              ) : null}
              {e.status === 'CLOSED' || e.status === 'RESULTS_PUBLISHED' ? (
                <Button
                  variant="secondary"
                  icon={<Archive className="h-4 w-4" />}
                  onClick={() => action.mutate('archive')}
                >
                  {t('exams.archive')}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      />

      {e.publishIssues.length > 0 ? (
        <div
          className="mb-4 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm"
          data-testid="publish-issues"
        >
          <p className="mb-1 flex items-center gap-1.5 font-medium text-ink">
            <AlertTriangle className="h-4 w-4 text-warning-ink" /> {t('exams.publishIssues')}
          </p>
          <ul className="list-inside list-disc text-ink-muted">
            {e.publishIssues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {!e.editable.schedule && e.status !== 'ARCHIVED' ? (
        <p className="mb-4 flex items-center gap-1.5 rounded-xl bg-surface-sunken px-4 py-3 text-sm text-ink-muted">
          <Lock className="h-4 w-4" /> {t('exams.lockedHint')}
        </p>
      ) : null}

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.filter((k) => k !== 'results' || (isSuper && e.status !== 'DRAFT')).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            data-testid={`tab-${k}`}
            onClick={() => setParams({ tab: k }, { replace: true })}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              tab === k
                ? 'border-brand-600 text-brand-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {t(tabLabel[k])}
          </button>
        ))}
      </div>

      {tab === 'questions' ? <QuestionsTab exam={e} /> : null}
      {tab === 'settings' ? <SettingsTab exam={e} /> : null}
      {tab === 'access' ? <AccessTab exam={e} /> : null}
      {tab === 'makeup' ? <MakeupTab exam={e} /> : null}
      {tab === 'results' && isSuper ? <ResultsTab exam={e} /> : null}

      <ConfirmModal
        open={confirmDelete}
        title={t('common.delete')}
        body={t('exams.deleteConfirm')}
        confirmLabel={t('common.delete')}
        danger
        loading={action.isPending}
        onConfirm={() => action.mutate('delete')}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
