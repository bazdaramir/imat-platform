import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { formatNumber, type TagDto } from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Bdi,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  Field,
  Input,
  isolate,
  Modal,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  useToast,
} from '@imat/ui';
import { useTags } from './UsersPage';

const PALETTE = [
  '#2563eb',
  '#16a34a',
  '#ca8a04',
  '#dc2626',
  '#9333ea',
  '#0891b2',
  '#db2777',
  '#475569',
];

export function TagsPage() {
  useDocumentTitle(t('tags.title'), t('app.adminDocTitle'));
  const tags = useTags();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<Partial<TagDto> | null>(null);
  const [deleting, setDeleting] = useState<TagDto | null>(null);

  const save = useMutation<TagDto, ApiError>({
    mutationFn: () => {
      const body = {
        name: editing?.name ?? '',
        color: editing?.color ?? null,
        description: editing?.description || null,
      };
      return editing?.id
        ? api<TagDto>(`/admin/tags/${editing.id}`, { method: 'PATCH', body })
        : api<TagDto>('/admin/tags', { method: 'POST', body });
    },
    onSuccess: () => {
      setEditing(null);
      toast.success(t('users.saved.toast'));
      void qc.invalidateQueries({ queryKey: ['tags'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
  });
  const del = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/tags/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ['tags'] });
      void qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(e.message);
    },
  });

  return (
    <>
      <PageHeader
        title={t('tags.title')}
        actions={
          <Button
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setEditing({ color: PALETTE[0] })}
          >
            {t('tags.new')}
          </Button>
        }
      />
      <Card>
        {tags.isLoading ? (
          <div className="p-6">
            <Spinner />
          </div>
        ) : !tags.data?.length ? (
          <EmptyState title={t('tags.empty')} />
        ) : (
          <ul className="divide-y divide-line">
            {tags.data.map((tg) => (
              <li key={tg.id} className="flex items-center gap-4 px-4 py-3">
                <Badge color={tg.color}>
                  <Bdi>{tg.name}</Bdi>
                </Badge>
                <span className="hidden flex-1 truncate text-sm text-ink-muted sm:block">
                  {tg.description ? <Bdi>{tg.description}</Bdi> : null}
                </span>
                <Link
                  to={`/users?tagId=${tg.id}`}
                  className="tabular ml-auto text-sm text-brand-ink hover:text-brand-ink sm:ml-0"
                >
                  {formatNumber(tg.userCount ?? 0)} {t('tags.users').toLowerCase()}
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(tg)}
                  aria-label={`${t('common.edit')} ${tg.name}`}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleting(tg)}
                  aria-label={`${t('common.delete')} ${tg.name}`}
                >
                  <Trash2 className="h-4 w-4 text-danger-ink" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? t('common.edit') : t('tags.new')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={save.isPending}
              disabled={!editing?.name?.trim()}
              onClick={() => save.mutate()}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field
            label={t('tags.name')}
            error={
              save.error?.fieldError('name') ??
              (save.error?.issues.length ? undefined : save.error?.message)
            }
          >
            {(id) => (
              <Input
                id={id}
                value={editing?.name ?? ''}
                onChange={(e) => setEditing((x) => ({ ...x, name: e.target.value }))}
              />
            )}
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium text-ink">{t('tags.color')}</p>
            <div className="flex flex-wrap gap-2">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={editing?.color === c}
                  onClick={() => setEditing((x) => ({ ...x, color: c }))}
                  className={`h-8 w-8 rounded-full ring-offset-2 ${editing?.color === c ? 'ring-2 ring-ink' : ''}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <Field label={t('tags.description')} optional>
            {(id) => (
              <Input
                id={id}
                value={editing?.description ?? ''}
                onChange={(e) => setEditing((x) => ({ ...x, description: e.target.value }))}
              />
            )}
          </Field>
        </div>
      </Modal>

      <ConfirmModal
        open={deleting !== null}
        title={t('common.delete')}
        body={
          deleting
            ? t('tags.deleteConfirm', {
                name: isolate(deleting.name),
                count: deleting.userCount ?? 0,
              })
            : ''
        }
        confirmLabel={t('common.delete')}
        danger
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
