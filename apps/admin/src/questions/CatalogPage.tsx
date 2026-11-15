import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { formatNumber, type SourceExamDto, type SubjectDto } from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  t,
  useDocumentTitle,
  useMe,
  useToast,
} from '@imat/ui';
import { sourceLabel, useSources, useSubjects } from './hooks';

type SubjectForm = Partial<SubjectDto>;
type SourceForm = Partial<SourceExamDto>;

/** Subjects (configurable, A3) and source exams — the two classification axes of the bank. */
export function CatalogPage() {
  useDocumentTitle(t('bank.catalog'), t('app.adminTitle'));
  const me = useMe();
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  const qc = useQueryClient();
  const toast = useToast();
  const subjects = useSubjects();
  const sources = useSources();
  const [subject, setSubject] = useState<SubjectForm | null>(null);
  const [source, setSource] = useState<SourceForm | null>(null);

  const saveSubject = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const body = {
        code: subject?.code,
        name: subject?.name,
        sortOrder: Number(subject?.sortOrder ?? 0),
        color: subject?.color || null,
      };
      return subject?.id
        ? api(`/admin/subjects/${subject.id}`, { method: 'PATCH', body })
        : api('/admin/subjects', { method: 'POST', body });
    },
    onSuccess: () => {
      setSubject(null);
      void qc.invalidateQueries({ queryKey: ['subjects'] });
    },
  });
  const saveSource = useMutation<unknown, ApiError>({
    mutationFn: () => {
      const body = {
        name: source?.name,
        year: source?.year ? Number(source.year) : null,
        notes: source?.notes || null,
      };
      return source?.id
        ? api(`/admin/source-exams/${source.id}`, { method: 'PATCH', body })
        : api('/admin/source-exams', { method: 'POST', body });
    },
    onSuccess: () => {
      setSource(null);
      void qc.invalidateQueries({ queryKey: ['source-exams'] });
    },
  });
  const delSource = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/source-exams/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['source-exams'] }),
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
      <Link
        to="/question-bank"
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('nav.questionBank')}
      </Link>
      <PageHeader title={t('bank.catalog')} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold text-ink">{t('bank.subjects')}</h2>
            {isSuper ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setSubject({ sortOrder: 100 })}
              >
                {t('common.create')}
              </Button>
            ) : null}
          </div>
          <ul className="divide-y divide-line">
            {subjects.data?.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Badge color={s.color}>{s.name}</Badge>
                <span className="font-mono text-xs text-ink-faint">{s.code}</span>
                <span className="tabular ml-auto text-ink-muted">
                  {formatNumber(s.questionCount ?? 0)}
                </span>
                {isSuper ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${t('common.edit')} ${s.name}`}
                    onClick={() => setSubject(s)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold text-ink">{t('bank.sources')}</h2>
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setSource({})}>
              {t('common.create')}
            </Button>
          </div>
          <ul className="divide-y divide-line">
            {sources.data?.length ? (
              sources.data.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="font-medium text-ink">{sourceLabel(s)}</span>
                  <span className="tabular ml-auto text-ink-muted">
                    {formatNumber(s.questionCount ?? 0)}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${t('common.edit')} ${s.name}`}
                    onClick={() => setSource(s)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {isSuper && !s.questionCount ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${t('common.delete')} ${s.name}`}
                      onClick={() => delSource.mutate(s.id)}
                    >
                      <Trash2 className="h-4 w-4 text-danger" />
                    </Button>
                  ) : null}
                </li>
              ))
            ) : (
              <li className="px-4 py-6 text-center text-sm text-ink-muted">
                {t('bank.noSources')}
              </li>
            )}
          </ul>
        </Card>
      </div>

      <Modal
        open={subject !== null}
        onClose={() => setSubject(null)}
        title={subject?.id ? t('common.edit') : t('common.create')}
        size="sm"
        footer={
          <Button loading={saveSubject.isPending} onClick={() => saveSubject.mutate()}>
            {t('common.save')}
          </Button>
        }
      >
        <div className="space-y-3">
          <Field
            label="Code"
            error={saveSubject.error?.fieldError('code') ?? saveSubject.error?.message}
          >
            {(id) => (
              <Input
                id={id}
                dir="ltr"
                value={subject?.code ?? ''}
                onChange={(e) => setSubject((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
              />
            )}
          </Field>
          <Field label={t('tags.name')}>
            {(id) => (
              <Input
                id={id}
                value={subject?.name ?? ''}
                onChange={(e) => setSubject((s) => ({ ...s, name: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t('bank.sortOrder')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                value={subject?.sortOrder ?? 0}
                onChange={(e) => setSubject((s) => ({ ...s, sortOrder: Number(e.target.value) }))}
              />
            )}
          </Field>
          <Field label={t('tags.color')} optional>
            {(id) => (
              <Input
                id={id}
                type="color"
                value={subject?.color ?? '#4f46e5'}
                onChange={(e) => setSubject((s) => ({ ...s, color: e.target.value }))}
              />
            )}
          </Field>
        </div>
      </Modal>
      <Modal
        open={source !== null}
        onClose={() => setSource(null)}
        title={source?.id ? t('common.edit') : t('bank.newSource')}
        size="sm"
        footer={
          <Button
            loading={saveSource.isPending}
            disabled={!source?.name?.trim()}
            onClick={() => saveSource.mutate()}
          >
            {t('common.save')}
          </Button>
        }
      >
        <div className="space-y-3">
          <Field label={t('bank.sourceName')} error={saveSource.error?.message}>
            {(id) => (
              <Input
                id={id}
                value={source?.name ?? ''}
                onChange={(e) => setSource((s) => ({ ...s, name: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t('bank.year')} optional>
            {(id) => (
              <Input
                id={id}
                type="number"
                value={source?.year ?? ''}
                onChange={(e) =>
                  setSource((s) => ({ ...s, year: e.target.value ? Number(e.target.value) : null }))
                }
              />
            )}
          </Field>
          <Field label={t('users.notes')} optional>
            {(id) => (
              <Input
                id={id}
                value={source?.notes ?? ''}
                onChange={(e) => setSource((s) => ({ ...s, notes: e.target.value }))}
              />
            )}
          </Field>
        </div>
      </Modal>
    </>
  );
}
