import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  FolderInput,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatNumber, type TopicNode } from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  Checkbox,
  cn,
  ConfirmModal,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Spinner,
  t,
  useDocumentTitle,
  useMe,
  useToast,
} from '@imat/ui';
import { useTopicTree } from './hooks';
import { TopicPicker } from './TopicPicker';

type Dialog =
  | { kind: 'create'; parent: TopicNode | null }
  | { kind: 'edit'; topic: TopicNode }
  | { kind: 'move'; topic: TopicNode }
  | { kind: 'delete'; topic: TopicNode }
  | null;

const DEFAULT_COLOR = '#4f46e5';

/** Topic tree management (CR-01 §4): create, rename, move (drag & drop), reorder, archive, delete. */
export function TopicsPage() {
  useDocumentTitle(t('topics.title'), t('app.adminDocTitle'));
  const me = useMe();
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [showArchived, setShowArchived] = useState(false);
  const tree = useTopicTree({ includeArchived: showArchived });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['topics'] });
    void qc.invalidateQueries({ queryKey: ['questions'] });
  };
  const fail = (e: ApiError) => toast.error(e.message);
  const move = useMutation<
    unknown,
    ApiError,
    { id: string; parentId: string | null; index?: number }
  >({
    mutationFn: ({ id, ...body }) => api(`/admin/topics/${id}/move`, { method: 'POST', body }),
    onSuccess: refresh,
    onError: fail,
  });
  const archive = useMutation<unknown, ApiError, { id: string; on: boolean }>({
    mutationFn: ({ id, on }) =>
      api(`/admin/topics/${id}/${on ? 'archive' : 'unarchive'}`, { method: 'POST' }),
    onSuccess: refresh,
    onError: fail,
  });

  // Visible rows (collapsed branches hidden), each with its siblings for drop calculations.
  const rows = useMemo(() => {
    const out: TopicNode[] = [];
    const walk = (nodes: TopicNode[]) => {
      for (const n of nodes) {
        out.push(n);
        if (!collapsed.has(n.id)) walk(n.children);
      }
    };
    walk(tree.roots);
    return out;
  }, [tree.roots, collapsed]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    const id = String(e.active.id);
    const dragged = tree.byId.get(id);
    if (!dragged) return;
    const [zone, targetId] = String(e.over.id).split(':') as ['before' | 'into' | 'end', string];
    const target = tree.byId.get(targetId ?? '');
    const within = (p: string) => p === dragged.path || p.startsWith(`${dragged.path}/`);
    if (zone !== 'end' && (!target || within(target.path))) return;
    const siblingsOf = (parentId: string | null) =>
      tree.flat
        .filter((n) => n.parentId === parentId && n.id !== id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'en'));
    if (zone === 'into') move.mutate({ id, parentId: target!.id });
    else if (zone === 'end') move.mutate({ id, parentId: null });
    else {
      const parentId = target!.parentId;
      const index = siblingsOf(parentId).findIndex((s) => s.id === target!.id);
      move.mutate({ id, parentId, index: Math.max(0, index) });
    }
  };

  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  return (
    <>
      <PageHeader
        title={t('topics.title')}
        description={t('topics.description')}
        actions={
          isSuper ? (
            <Button
              icon={<Plus className="h-4 w-4" />}
              data-testid="topic-new-root"
              onClick={() => setDialog({ kind: 'create', parent: null })}
            >
              {t('topics.newTop')}
            </Button>
          ) : null
        }
      />
      <div className="mb-3 flex items-center gap-4 text-sm">
        <Checkbox
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
          label={t('topics.showArchived')}
        />
        {isSuper ? <span className="text-ink-faint">{t('topics.dragHint')}</span> : null}
      </div>

      {tree.isLoading ? (
        <Spinner />
      ) : !rows.length ? (
        <EmptyState title={t('topics.empty')} />
      ) : (
        <Card className="overflow-hidden">
          <DndContext sensors={sensors} onDragEnd={onDragEnd}>
            <ul data-testid="topic-tree" className="divide-y divide-line">
              {rows.map((n) => (
                <TopicRow
                  key={n.id}
                  node={n}
                  isSuper={isSuper}
                  collapsed={collapsed.has(n.id)}
                  onToggle={() => toggle(n.id)}
                  onOpen={() => navigate(`/question-bank?topicId=${n.id}`)}
                  onAdd={() => setDialog({ kind: 'create', parent: n })}
                  onEdit={() => setDialog({ kind: 'edit', topic: n })}
                  onMove={() => setDialog({ kind: 'move', topic: n })}
                  onDelete={() => setDialog({ kind: 'delete', topic: n })}
                  onArchive={() => archive.mutate({ id: n.id, on: !n.archived })}
                />
              ))}
              {isSuper ? <EndZone /> : null}
            </ul>
          </DndContext>
        </Card>
      )}

      <EditDialog dialog={dialog} onClose={() => setDialog(null)} onDone={refresh} />
      <MoveDialog
        topic={dialog?.kind === 'move' ? dialog.topic : null}
        onClose={() => setDialog(null)}
        onMove={(id, parentId) => {
          move.mutate({ id, parentId }, { onSuccess: () => setDialog(null) });
        }}
        loading={move.isPending}
      />
      <DeleteDialog
        topic={dialog?.kind === 'delete' ? dialog.topic : null}
        onClose={() => setDialog(null)}
        onDone={refresh}
      />
    </>
  );
}

function EndZone() {
  const d = useDroppable({ id: 'end:' });
  return (
    <li
      ref={d.setNodeRef}
      aria-hidden
      className={cn('h-6 transition-colors', d.isOver && 'bg-brand-100')}
    />
  );
}

function TopicRow({
  node: n,
  isSuper,
  collapsed,
  onToggle,
  onOpen,
  onAdd,
  onEdit,
  onMove,
  onDelete,
  onArchive,
}: {
  node: TopicNode;
  isSuper: boolean;
  collapsed: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onAdd: () => void;
  onEdit: () => void;
  onMove: () => void;
  onDelete: () => void;
  onArchive: () => void;
}) {
  const drag = useDraggable({ id: n.id, disabled: !isSuper });
  const before = useDroppable({ id: `before:${n.id}` });
  const into = useDroppable({ id: `into:${n.id}` });
  const canDelete = n.ownQuestions === 0 && n.children.length === 0;
  return (
    <li
      ref={drag.setNodeRef}
      data-testid="topic-row"
      data-topic-name={n.name}
      className={cn('relative', drag.isDragging && 'opacity-40')}
    >
      <div
        ref={before.setNodeRef}
        className={cn('absolute inset-x-0 top-0 z-10 h-2', before.isOver && 'bg-brand-400')}
        aria-hidden
      />
      <div
        ref={into.setNodeRef}
        className={cn(
          'flex items-center gap-2 py-2 pe-3 text-sm',
          into.isOver && 'bg-brand-50 ring-1 ring-inset ring-brand-400',
          n.archived && 'text-ink-faint',
        )}
        style={{ paddingInlineStart: 12 + n.depth * 24 }}
      >
        {isSuper ? (
          <button
            type="button"
            aria-label={`${t('topics.drag')} ${n.name}`}
            className="cursor-grab touch-none rounded p-1 text-ink-faint hover:bg-surface-sunken"
            {...drag.attributes}
            {...drag.listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? t('topics.expand') : t('topics.collapse')}
          className={cn('rounded p-1 hover:bg-surface-sunken', !n.children.length && 'invisible')}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 truncate text-left font-medium hover:underline"
        >
          {n.color ? <Badge color={n.color}>{n.name}</Badge> : n.name}
        </button>
        {n.archived ? <Badge>{t('topics.archived')}</Badge> : null}
        <span
          className="tabular ms-auto whitespace-nowrap text-ink-muted"
          title={t('topics.countHint')}
          data-testid="topic-count"
        >
          {formatNumber(n.questionCount)}
        </span>
        {isSuper ? (
          <div className="flex items-center">
            <IconBtn
              label={`${t('topics.addChild')} ${n.name}`}
              onClick={onAdd}
              testId="topic-add-child"
            >
              <Plus className="h-4 w-4" />
            </IconBtn>
            <IconBtn label={`${t('common.edit')} ${n.name}`} onClick={onEdit} testId="topic-edit">
              <Pencil className="h-4 w-4" />
            </IconBtn>
            <IconBtn label={`${t('topics.moveTo')} ${n.name}`} onClick={onMove} testId="topic-move">
              <FolderInput className="h-4 w-4" />
            </IconBtn>
            <IconBtn
              label={`${n.archived ? t('topics.unarchive') : t('topics.archive')} ${n.name}`}
              onClick={onArchive}
              testId="topic-archive"
            >
              {n.archived ? (
                <ArchiveRestore className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
            </IconBtn>
            <IconBtn
              label={`${t('common.delete')} ${n.name}`}
              onClick={onDelete}
              testId="topic-delete"
              disabled={!canDelete}
              title={canDelete ? undefined : t('topics.deleteBlocked')}
            >
              <Trash2 className={cn('h-4 w-4', canDelete && 'text-danger-ink')} />
            </IconBtn>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function IconBtn({
  label,
  onClick,
  children,
  testId,
  disabled,
  title,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  testId: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={label}
      title={title ?? label}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function EditDialog({
  dialog,
  onClose,
  onDone,
}: {
  dialog: Dialog;
  onClose: () => void;
  onDone: () => void;
}) {
  const open = dialog?.kind === 'create' || dialog?.kind === 'edit';
  const edit = dialog?.kind === 'edit' ? dialog.topic : null;
  const parent = dialog?.kind === 'create' ? dialog.parent : null;
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [key, setKey] = useState<unknown>(null);
  // Reset the form whenever a different dialog opens.
  if (open && key !== dialog) {
    setKey(dialog);
    setName(edit?.name ?? '');
    setColor(edit?.color ?? null);
  }
  const save = useMutation<unknown, ApiError>({
    mutationFn: () =>
      edit
        ? api(`/admin/topics/${edit.id}`, { method: 'PATCH', body: { name, color } })
        : api('/admin/topics', {
            method: 'POST',
            body: { name, parentId: parent?.id ?? null, color },
          }),
    onSuccess: () => {
      onDone();
      onClose();
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        edit
          ? t('topics.rename')
          : parent
            ? `${t('topics.addChild')} — ${parent.name}`
            : t('topics.newTop')
      }
      size="sm"
      footer={
        <Button
          loading={save.isPending}
          disabled={!name.trim()}
          data-testid="topic-save"
          onClick={() => save.mutate()}
        >
          {t('common.save')}
        </Button>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save.mutate();
        }}
      >
        <Field label={t('tags.name')} error={save.error?.fieldError('name') ?? save.error?.message}>
          {(id) => (
            <Input
              id={id}
              autoFocus
              value={name}
              maxLength={120}
              data-testid="topic-name"
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('tags.color')} optional>
          {(id) => (
            <div className="flex items-center gap-2">
              <Input
                id={id}
                type="color"
                value={color ?? DEFAULT_COLOR}
                onChange={(e) => setColor(e.target.value)}
                className="w-20"
              />
              {color ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setColor(null)}>
                  {t('topics.noColor')}
                </Button>
              ) : null}
            </div>
          )}
        </Field>
      </form>
    </Modal>
  );
}

function MoveDialog({
  topic,
  onClose,
  onMove,
  loading,
}: {
  topic: TopicNode | null;
  onClose: () => void;
  onMove: (id: string, parentId: string | null) => void;
  loading: boolean;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  if (topic && key !== topic.id) {
    setKey(topic.id);
    setTarget(topic.parentId);
  }
  return (
    <Modal
      open={topic !== null}
      onClose={onClose}
      title={topic ? `${t('topics.moveTo')} — ${topic.name}` : ''}
      size="sm"
      footer={
        <Button
          loading={loading}
          data-testid="topic-move-confirm"
          disabled={!topic || target === topic.parentId}
          onClick={() => topic && onMove(topic.id, target)}
        >
          {t('topics.move')}
        </Button>
      }
    >
      <div className="min-h-72">
        <Field label={t('topics.newParent')}>
          {() => (
            <TopicPicker
              value={target}
              onChange={setTarget}
              emptyLabel={t('topics.topLevel')}
              disabledPrefix={topic?.path}
              data-testid="topic-move-target"
            />
          )}
        </Field>
      </div>
    </Modal>
  );
}

function DeleteDialog({
  topic,
  onClose,
  onDone,
}: {
  topic: TopicNode | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const del = useMutation<unknown, ApiError, string>({
    mutationFn: (id) => api(`/admin/topics/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => {
      toast.error(e.message);
      onClose();
    },
  });
  return (
    <ConfirmModal
      open={topic !== null}
      title={t('topics.deleteTitle')}
      body={topic ? t('topics.deleteBody', { name: topic.name }) : ''}
      confirmLabel={t('common.delete')}
      danger
      loading={del.isPending}
      onClose={onClose}
      onConfirm={() => topic && del.mutate(topic.id)}
    />
  );
}
