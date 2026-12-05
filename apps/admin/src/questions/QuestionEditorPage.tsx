import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Eye,
  History,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_OPTIONS,
  formatDateTime,
  MAX_OPTIONS,
  MIN_OPTIONS,
  optionLabelAt,
  type QuestionDetailDto,
  type QuestionStatus,
  type QuestionVersionDto,
  type SourceExamDto,
} from '@imat/shared';
import { emptyDoc, sanitizeDoc, type ContentDoc } from '@imat/content';
import { RichContent } from '@imat/content/react';
import {
  api,
  ApiError,
  Badge,
  Bdi,
  Button,
  Card,
  cn,
  ConfirmModal,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  t,
  useDocumentTitle,
  usePublicConfig,
  useToast,
  type MessageKey,
  Checkbox,
} from '@imat/ui';
import { RichEditor } from './RichEditor';
import { mediaUrl, sourceLabel, useSources } from './hooks';
import { getLastTopic, setLastTopic, useTopics } from '../topics/hooks';
import { TopicPicker } from '../topics/TopicPicker';

interface DraftOption {
  /** Stable id (client-generated for new options, server ids for saved ones). */
  id: string;
  body: ContentDoc;
}

const newId = () => crypto.randomUUID();

/** Removes a leading "A." / "B)" the admin pasted from a printed exam; null if there is none. */
const LABEL_PREFIX = /^\s*\(?[A-Ga-g][.):]\s+/;
export function stripLeadingLabel(doc: ContentDoc): ContentDoc | null {
  const first = doc.content[0];
  if (first?.type !== 'paragraph') return null;
  const run = first.content?.[0];
  if (run?.type !== 'text' || !LABEL_PREFIX.test(run.text)) return null;
  const text = run.text.replace(LABEL_PREFIX, '');
  const rest = first.content!.slice(1);
  const content = text ? [{ ...run, text }, ...rest] : rest;
  return {
    ...doc,
    content: [{ ...first, content: content.length ? content : undefined }, ...doc.content.slice(1)],
  } as ContentDoc;
}

interface Draft {
  topicId: string;
  sourceExamId: string;
  status: QuestionStatus;
  difficulty: string;
  tags: string[];
  stem: ContentDoc;
  options: DraftOption[];
  correctOptionId: string;
  explanation: ContentDoc;
}

const blankOptions = (n = DEFAULT_OPTIONS): DraftOption[] =>
  Array.from({ length: n }, () => ({ id: newId(), body: emptyDoc() }));

const toDraftOptions = (opts: { id: string; body: unknown }[]): DraftOption[] =>
  opts.map((o) => ({ id: o.id, body: sanitizeDoc(o.body) }));

function fromDetail(q: QuestionDetailDto): Draft {
  const v = q.currentVersion;
  return {
    topicId: q.topic.id,
    sourceExamId: q.sourceExam?.id ?? '',
    status: q.status,
    difficulty: q.difficulty ? String(q.difficulty) : '',
    tags: q.tags,
    stem: sanitizeDoc(v.stem),
    options: toDraftOptions(v.options),
    correctOptionId: v.correctOptionId,
    explanation: v.explanation ? sanitizeDoc(v.explanation) : emptyDoc(),
  };
}

function QuestionPreview({
  d,
}: {
  d: Pick<Draft, 'stem' | 'options' | 'correctOptionId' | 'explanation'>;
}) {
  return (
    <div className="space-y-4" data-testid="question-preview">
      <RichContent doc={d.stem} mediaUrl={mediaUrl} className="text-[15px]" />
      <ol className="space-y-2">
        {d.options.map((o, i) => (
          <li
            key={o.id}
            className={cn(
              'flex items-start gap-3 rounded-lg border px-3 py-2',
              d.correctOptionId === o.id ? 'border-success/40 bg-success/5' : 'border-line',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                d.correctOptionId === o.id
                  ? 'bg-success text-white'
                  : 'bg-surface-sunken text-ink-muted',
              )}
            >
              {optionLabelAt(i)}.
            </span>
            <RichContent doc={o.body} mediaUrl={mediaUrl} inline className="flex-1" />
          </li>
        ))}
      </ol>
      {d.explanation &&
      d.explanation.content.some((b) => b.type !== 'paragraph' || b.content?.length) ? (
        <div className="rounded-lg bg-surface-muted p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">
            {t('editor.explanation')}
          </p>
          <RichContent doc={d.explanation} mediaUrl={mediaUrl} />
        </div>
      ) : null}
    </div>
  );
}

function TagInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const tag = text.trim().slice(0, 40);
    if (tag && !value.some((v) => v.toLowerCase() === tag.toLowerCase())) onChange([...value, tag]);
    setText('');
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5">
      {value.map((tg) => (
        <span
          key={tg}
          className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-ink"
        >
          <Bdi>{tg}</Bdi>
          <button
            type="button"
            aria-label={`Remove ${tg}`}
            onClick={() => onChange(value.filter((v) => v !== tg))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={add}
        placeholder={value.length ? '' : t('bank.tagsPlaceholder')}
        className="min-w-[8rem] flex-1 bg-transparent text-sm outline-none"
        aria-label={t('bank.tags')}
        dir="auto"
      />
    </div>
  );
}

function NewSourceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (s: SourceExamDto) => void;
}) {
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const m = useMutation<SourceExamDto, ApiError>({
    mutationFn: () =>
      api('/admin/source-exams', {
        method: 'POST',
        body: { name, year: year ? Number(year) : null },
      }),
    onSuccess: (s) => {
      onCreated(s);
      setName('');
      setYear('');
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('bank.newSource')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={m.isPending} disabled={!name.trim()} onClick={() => m.mutate()}>
            {t('common.create')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('bank.sourceName')} error={m.error?.message}>
          {(id) => (
            <Input
              id={id}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="IMAT"
            />
          )}
        </Field>
        <Field label={t('bank.year')} optional>
          {(id) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="2024"
            />
          )}
        </Field>
      </div>
    </Modal>
  );
}

export function QuestionEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const cfg = usePublicConfig();
  const tz = cfg.data?.defaultTimeZone ?? 'Asia/Tehran';
  const topics = useTopics();
  const sources = useSources();
  useDocumentTitle(isNew ? t('bank.new') : t('bank.edit'), t('app.adminDocTitle'));

  const detail = useQuery({
    queryKey: ['question', id],
    queryFn: () => api<QuestionDetailDto>(`/admin/questions/${id}`),
    enabled: !isNew,
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [showPreview, setShowPreview] = useState(true);
  const [newSource, setNewSource] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  // "Saved" = what the server has; everything else is unsaved work (backed up locally, see below).
  const [baseline, setBaseline] = useState('');
  const [backup, setBackup] = useState<{ draft: Draft; at: number } | null>(null);
  const [backedUpAt, setBackedUpAt] = useState<number | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const after = useRef<'stay' | 'new'>('stay');
  const backupKey = `imat.question-draft.${id ?? 'new'}`;
  const dirty = draft !== null && JSON.stringify(draft) !== baseline;

  useEffect(() => {
    // Moving from an existing question to "new" starts from a blank page.
    if (isNew) setDraft(null);
  }, [isNew]);
  useEffect(() => {
    if (isNew && !draft && topics.data) {
      const options = blankOptions();
      // "Remember last topic": the last one chosen here, if it still exists and is not archived.
      const live = topics.data.filter((x) => !x.archived);
      const last = getLastTopic();
      const start =
        live.find((x) => x.id === last) ?? live.find((x) => x.parentId === null) ?? live[0];
      setDraft({
        topicId: start?.id ?? '',
        sourceExamId: '',
        status: 'DRAFT',
        difficulty: '',
        tags: [],
        stem: emptyDoc(),
        options,
        correctOptionId: options[0]!.id,
        explanation: emptyDoc(),
      });
      setEditorKey((k) => k + 1);
    }
  }, [isNew, draft, topics.data]);
  // Baseline of a brand-new blank draft (so an untouched blank page is not "unsaved").
  useEffect(() => {
    if (isNew && draft && baseline === '') setBaseline(JSON.stringify(draft));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, draft === null]);
  useEffect(() => {
    if (detail.data) {
      const d = fromDetail(detail.data);
      setDraft(d);
      setBaseline(JSON.stringify(d));
      setEditorKey((k) => k + 1);
    }
  }, [detail.data]);

  useEffect(() => {
    // Offer an unsaved copy from an earlier visit (only once the saved state is known).
    if (!draft || baseline === '') return;
    try {
      const raw = localStorage.getItem(backupKey);
      if (!raw) return;
      const b = JSON.parse(raw) as { draft: Draft; at: number };
      if (JSON.stringify(b.draft) !== baseline) setBackup(b);
      else localStorage.removeItem(backupKey);
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseline, backupKey]);
  useEffect(() => {
    if (!dirty || !draft) return;
    const h = window.setTimeout(() => {
      try {
        const at = Date.now();
        localStorage.setItem(backupKey, JSON.stringify({ draft, at }));
        setBackedUpAt(at);
      } catch {
        /* storage full or unavailable: the editor still works */
      }
    }, 1500);
    return () => window.clearTimeout(h);
  }, [draft, dirty, backupKey]);
  const clearBackup = () => {
    try {
      localStorage.removeItem(backupKey);
    } catch {
      /* ignore */
    }
    setBackup(null);
    setBackedUpAt(null);
  };
  // Closing the tab or reloading with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const up = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  /** Saving a change also corrects the exams that use the question (client request: live correction). */
  const [applyToExams, setApplyToExams] = useState(true);

  const save = useMutation<QuestionDetailDto, ApiError, QuestionStatus | undefined>({
    mutationFn: (statusOverride) => {
      const d = draft!;
      const body = {
        topicId: d.topicId,
        sourceExamId: d.sourceExamId || null,
        status: statusOverride ?? d.status,
        difficulty: d.difficulty ? Number(d.difficulty) : null,
        tags: d.tags,
        stem: d.stem,
        options: d.options.map((o) => ({ id: o.id, body: o.body })),
        correctOptionId: d.correctOptionId,
        explanation: d.explanation,
        ...(isNew ? {} : { baseVersion: detail.data?.version, applyToExams }),
      };
      return isNew
        ? api<QuestionDetailDto>('/admin/questions', { method: 'POST', body })
        : api<QuestionDetailDto>(`/admin/questions/${id}`, { method: 'PUT', body });
    },
    onSuccess: (q) => {
      void qc.invalidateQueries({ queryKey: ['questions'] });
      void qc.invalidateQueries({ queryKey: ['question-tags'] });
      qc.setQueryData(['question', q.id], q);
      void qc.invalidateQueries({ queryKey: ['question-counts'] });
      clearBackup();
      toast.success(isNew ? t('bank.created') : t('bank.saved', { version: q.version }));
      if (after.current === 'new') {
        after.current = 'stay';
        setDraft(null);
        setBaseline('');
        setEditorKey((k) => k + 1);
        navigate('/question-bank/new', { replace: true });
      } else if (isNew) {
        setBaseline(JSON.stringify(draft));
        navigate(`/question-bank/${q.id}`, { replace: true });
      }
    },
  });

  const del = useMutation<unknown, ApiError>({
    mutationFn: () => api(`/admin/questions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['questions'] });
      navigate('/question-bank');
    },
    onError: (e) => toast.error(e.message),
  });

  const version = useQuery({
    queryKey: ['question', id, 'version', viewVersion],
    queryFn: () => api<QuestionVersionDto>(`/admin/questions/${id}/versions/${viewVersion}`),
    enabled: viewVersion !== null,
  });
  const versionDraft = useMemo(() => {
    if (!version.data) return null;
    return {
      stem: sanitizeDoc(version.data.stem),
      options: toDraftOptions(version.data.options),
      correctOptionId: version.data.correctOptionId,
      explanation: version.data.explanation ? sanitizeDoc(version.data.explanation) : emptyDoc(),
    };
  }, [version.data]);

  const issue = (path: string) => save.error?.issues.find((i) => i.path === path)?.message;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    after.current = 'stay';
    save.mutate(undefined);
  };
  // Ctrl+S (Cmd+S on a Mac) = Save & new, from anywhere in the editor: saves and opens a blank question.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (draft && !save.isPending) {
          after.current = 'new';
          save.mutate(undefined);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const leave = (to: string) => (dirty ? setLeaveTo(to) : navigate(to));
  const archived = (detail.data?.status ?? draft?.status) === 'ARCHIVED';
  const setCount = (n: number) => {
    if (!draft || n === draft.options.length) return;
    if (n > draft.options.length) {
      up('options', [
        ...draft.options,
        ...Array.from({ length: n - draft.options.length }, () => ({
          id: newId(),
          body: emptyDoc(),
        })),
      ]);
      return;
    }
    const cut = draft.options.slice(n);
    const hasText = cut.some((o) => JSON.stringify(o.body) !== JSON.stringify(emptyDoc()));
    if (hasText && !window.confirm(t('editor.optionCountCut', { n: cut.length }))) return;
    const next = draft.options.slice(0, n);
    setDraft({
      ...draft,
      options: next,
      correctOptionId: next.some((o) => o.id === draft.correctOptionId)
        ? draft.correctOptionId
        : next[0]!.id,
    });
    setEditorKey((k) => k + 1);
  };

  if (!isNew && detail.isLoading) return <Spinner />;
  if (!isNew && detail.error) return <p className="text-danger-ink">{detail.error.message}</p>;
  if (!draft) return <Spinner />;
  const q = detail.data;

  return (
    <>
      <button
        type="button"
        onClick={() => leave('/question-bank')}
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
        data-testid="editor-back"
      >
        <ArrowLeft className="h-4 w-4" /> {t('nav.questionBank')}
      </button>
      {archived ? (
        <p
          className="mb-4 rounded-lg border border-line bg-surface-sunken px-4 py-2 text-sm text-ink-muted"
          data-testid="archived-banner"
        >
          {t('editor.archivedBanner')}
        </p>
      ) : null}
      {backup ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
          data-testid="restore-banner"
        >
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">
              {t('editor.restoreTitle', {
                time: formatDateTime(new Date(backup.at), tz, { showTimeZone: false }),
              })}
            </p>
            <p className="text-ink-muted">{t('editor.restoreBody')}</p>
          </div>
          <Button
            size="sm"
            data-testid="restore-draft"
            onClick={() => {
              setDraft(backup.draft);
              setEditorKey((k) => k + 1);
              setBackup(null);
            }}
          >
            {t('editor.restore')}
          </Button>
          <Button size="sm" variant="ghost" data-testid="discard-draft" onClick={clearBackup}>
            {t('editor.discard')}
          </Button>
        </div>
      ) : null}
      <PageHeader
        title={isNew ? t('bank.new') : t('bank.edit')}
        description={
          q ? (
            <span className="tabular">
              v{q.version} · {t('bank.updated')} {formatDateTime(q.updatedAt, tz)} ·{' '}
              <span
                data-testid="save-state"
                className={dirty ? 'font-medium text-warning-ink' : 'text-ink-muted'}
              >
                {dirty
                  ? backedUpAt
                    ? t('editor.localSaved', {
                        time: formatDateTime(new Date(backedUpAt), tz, { showTimeZone: false }),
                      })
                    : t('editor.unsaved')
                  : t('editor.allSaved')}
              </span>
            </span>
          ) : (
            t('bank.editorHint')
          )
        }
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Eye className="h-4 w-4" />}
              onClick={() => setShowPreview((v) => !v)}
              className="hidden xl:inline-flex"
            >
              {showPreview ? t('bank.hidePreview') : t('bank.showPreview')}
            </Button>
            {q ? (
              <Button
                variant="secondary"
                icon={
                  archived ? (
                    <ArchiveRestore className="h-4 w-4" />
                  ) : (
                    <Archive className="h-4 w-4" />
                  )
                }
                loading={save.isPending}
                data-testid="archive-question"
                onClick={() => {
                  after.current = 'stay';
                  save.mutate(archived ? 'READY' : 'ARCHIVED');
                }}
              >
                {archived ? t('editor.restoreQuestion') : t('editor.archive')}
              </Button>
            ) : null}
            {q ? (
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => setConfirmDelete(true)}
              >
                {t('common.delete')}
              </Button>
            ) : null}
          </>
        }
      />

      <form
        onSubmit={submit}
        noValidate
        className={cn('grid gap-6', showPreview && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]')}
      >
        <div className="space-y-6">
          <Card className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t('bank.topic')} error={issue('topicId')}>
              {() => (
                <TopicPicker
                  value={draft.topicId || null}
                  onChange={(id) => {
                    up('topicId', id ?? '');
                    if (id) setLastTopic(id);
                  }}
                  placeholder={t('topics.choose')}
                  data-testid="editor-topic"
                />
              )}
            </Field>
            <Field label={t('bank.source')} optional>
              {(fid) => (
                <div className="flex gap-1.5">
                  <Select
                    id={fid}
                    value={draft.sourceExamId}
                    onChange={(e) => up('sourceExamId', e.target.value)}
                  >
                    <option value="">{t('common.none')}</option>
                    {sources.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {sourceLabel(s)}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="secondary"
                    aria-label={t('bank.newSource')}
                    onClick={() => setNewSource(true)}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </Field>
            <Field label={t('bank.status')}>
              {(fid) => (
                <Select
                  id={fid}
                  value={draft.status}
                  onChange={(e) => up('status', e.target.value as QuestionStatus)}
                >
                  {(['DRAFT', 'READY', 'ARCHIVED'] as const).map((s) => (
                    <option key={s} value={s}>
                      {t(`qstatus.${s}` as MessageKey)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t('bank.difficulty')} optional>
              {(fid) => (
                <Select
                  id={fid}
                  value={draft.difficulty}
                  onChange={(e) => up('difficulty', e.target.value)}
                >
                  <option value="">–</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="mb-1.5 text-sm font-medium text-ink">{t('bank.tags')}</p>
              <TagInput value={draft.tags} onChange={(v) => up('tags', v)} />
            </div>
          </Card>

          <Card className="space-y-2 p-5">
            <p className="text-sm font-medium text-ink">{t('editor.stem')}</p>
            <RichEditor
              key={`stem-${editorKey}`}
              initial={draft.stem}
              onChange={(d) => up('stem', d)}
              placeholder={t('editor.stemPlaceholder')}
              invalid={!!issue('stem')}
              testId="stem-editor"
            />
            {issue('stem') ? <p className="text-xs text-danger-ink">{issue('stem')}</p> : null}
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-ink">{t('editor.options')}</p>
              <p className="text-xs text-ink-muted">
                {t('editor.labelsAuto')} {t('editor.correctHint')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="option-count">
              <span className="text-ink-muted">{t('editor.optionCount')}</span>
              <div
                role="group"
                aria-label={t('editor.optionCount')}
                className="inline-flex rounded-lg border border-line p-0.5"
              >
                {Array.from(
                  { length: MAX_OPTIONS - MIN_OPTIONS + 1 },
                  (_, i) => MIN_OPTIONS + i,
                ).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={draft.options.length === n}
                    data-testid={`option-count-${n}`}
                    onClick={() => setCount(n)}
                    className={cn(
                      'tabular h-7 min-w-8 rounded-md px-2 text-sm font-medium transition-colors',
                      draft.options.length === n
                        ? 'bg-brand-600 text-on-brand'
                        : 'text-ink-muted hover:bg-surface-sunken',
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <span className="text-xs text-ink-faint">{t('editor.optionCountHint')}</span>
            </div>
            {draft.options.map((opt, idx) => {
              const l = optionLabelAt(idx);
              const correct = draft.correctOptionId === opt.id;
              const stripped = stripLeadingLabel(opt.body);
              const setOptions = (next: DraftOption[]) => up('options', next);
              const move = (to: number) => {
                const next = [...draft.options];
                const [item] = next.splice(idx, 1);
                next.splice(to, 0, item!);
                setOptions(next);
              };
              return (
                <div key={opt.id} className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => up('correctOptionId', opt.id)}
                    aria-pressed={correct}
                    aria-label={t('editor.markCorrect', { label: l })}
                    data-testid={`correct-${l}`}
                    className={cn(
                      'mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors',
                      correct
                        ? 'border-success bg-success text-white'
                        : 'border-line text-ink-muted hover:border-success hover:text-success-ink',
                    )}
                  >
                    {correct ? <Check className="h-4 w-4" /> : l}
                  </button>
                  <div className="flex-1">
                    <RichEditor
                      key={`opt-${opt.id}-${editorKey}`}
                      initial={opt.body}
                      onChange={(d) =>
                        setDraft((x) =>
                          x
                            ? {
                                ...x,
                                options: x.options.map((o) =>
                                  o.id === opt.id ? { ...o, body: d } : o,
                                ),
                              }
                            : x,
                        )
                      }
                      placeholder={t('editor.optionPlaceholder', { label: l })}
                      compact
                      invalid={!!issue(`options.${idx}`)}
                      testId={`option-${l}-editor`}
                    />
                    {issue(`options.${idx}`) ? (
                      <p className="mt-1 text-xs text-danger-ink">{issue(`options.${idx}`)}</p>
                    ) : null}
                    {stripped ? (
                      <button
                        type="button"
                        className="mt-1 text-xs font-medium text-brand-ink hover:text-brand-ink"
                        data-testid={`strip-label-${l}`}
                        onClick={() => {
                          setOptions(
                            draft.options.map((o) =>
                              o.id === opt.id ? { ...o, body: stripped } : o,
                            ),
                          );
                          setEditorKey((k) => k + 1);
                        }}
                      >
                        {t('editor.stripLabel')}
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-1 flex shrink-0 flex-col gap-0.5">
                    <button
                      type="button"
                      aria-label={t('editor.moveUp')}
                      disabled={idx === 0}
                      onClick={() => {
                        move(idx - 1);
                        setEditorKey((k) => k + 1);
                      }}
                      className="rounded p-1 text-ink-faint hover:bg-surface-sunken disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('editor.moveDown')}
                      disabled={idx === draft.options.length - 1}
                      onClick={() => {
                        move(idx + 1);
                        setEditorKey((k) => k + 1);
                      }}
                      className="rounded p-1 text-ink-faint hover:bg-surface-sunken disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('editor.removeOption', { label: l })}
                      data-testid={`remove-option-${l}`}
                      disabled={draft.options.length <= MIN_OPTIONS}
                      onClick={() => {
                        const next = draft.options.filter((o) => o.id !== opt.id);
                        setDraft({
                          ...draft,
                          options: next,
                          correctOptionId: correct ? next[0]!.id : draft.correctOptionId,
                        });
                      }}
                      className="rounded p-1 text-ink-faint hover:bg-danger/10 hover:text-danger-ink disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              disabled={draft.options.length >= MAX_OPTIONS}
              data-testid="add-option"
              onClick={() => up('options', [...draft.options, { id: newId(), body: emptyDoc() }])}
            >
              {t('editor.addOption', { n: draft.options.length, max: MAX_OPTIONS })}
            </Button>
          </Card>

          <Card className="space-y-2 p-5">
            <p className="text-sm font-medium text-ink">
              {t('editor.explanation')}{' '}
              <span className="font-normal text-ink-faint">({t('common.optional')})</span>
            </p>
            <RichEditor
              key={`exp-${editorKey}`}
              initial={draft.explanation}
              onChange={(d) => up('explanation', d)}
              placeholder={t('editor.explanationPlaceholder')}
              testId="explanation-editor"
            />
          </Card>

          {!isNew ? (
            <Card className="p-4" data-testid="apply-to-exams">
              <Checkbox
                label={t('editor.applyToExams')}
                checked={applyToExams}
                onChange={(e) => setApplyToExams(e.target.checked)}
              />
              <p className="mt-1 text-xs text-ink-muted">{t('editor.applyToExamsHint')}</p>
            </Card>
          ) : null}

          {save.error && save.error.issues.length === 0 ? (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink">
              {save.error.message}
            </p>
          ) : null}

          <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-line bg-surface-muted/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
            <span className="mr-auto hidden items-center text-xs text-ink-faint sm:flex">
              {t('editor.saveShortcut')}
            </span>
            <Button variant="secondary" onClick={() => leave('/question-bank')}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="secondary"
              loading={save.isPending && after.current === 'new'}
              data-testid="save-and-new"
              aria-keyshortcuts="Control+S"
              title={t('editor.saveShortcut')}
              onClick={() => {
                after.current = 'new';
                save.mutate(undefined);
              }}
            >
              {t('editor.saveAndNew')}
            </Button>
            <Button
              type="submit"
              loading={save.isPending && after.current === 'stay'}
              data-testid="save-question"
            >
              {isNew ? t('common.create') : t('common.save')}
            </Button>
          </div>
        </div>

        {showPreview ? (
          <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
            <Card className="p-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                {t('bank.candidateView')}
              </p>
              <QuestionPreview d={draft} />
            </Card>
            {q && q.versions.length > 0 ? (
              <Card className="p-5">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                  <History className="h-3.5 w-3.5" /> {t('bank.versions')}
                </p>
                <ul className="space-y-1 text-sm">
                  {q.versions.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        className="font-medium text-brand-ink hover:text-brand-ink"
                        onClick={() => setViewVersion(v.version)}
                      >
                        v{v.version}
                      </button>
                      {v.version === q.version ? (
                        <Badge tone="success">{t('bank.current')}</Badge>
                      ) : null}
                      <span className="tabular ml-auto text-xs text-ink-muted">
                        {formatDateTime(v.createdAt, tz, { showTimeZone: false })} ·{' '}
                        <Bdi>
                          {v.createdBy.firstName} {v.createdBy.lastName}
                        </Bdi>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </aside>
        ) : null}
      </form>

      <NewSourceModal
        open={newSource}
        onClose={() => setNewSource(false)}
        onCreated={(s) => {
          void qc.invalidateQueries({ queryKey: ['source-exams'] });
          up('sourceExamId', s.id);
          setNewSource(false);
        }}
      />
      <Modal
        open={viewVersion !== null}
        onClose={() => setViewVersion(null)}
        title={`v${viewVersion ?? ''}`}
        size="lg"
      >
        {versionDraft ? <QuestionPreview d={versionDraft} /> : <Spinner />}
      </Modal>
      <ConfirmModal
        open={leaveTo !== null}
        title={t('editor.leaveTitle')}
        body={t('editor.leaveBody')}
        confirmLabel={t('editor.leave')}
        onClose={() => setLeaveTo(null)}
        onConfirm={() => {
          const to = leaveTo!;
          setLeaveTo(null);
          navigate(to);
        }}
      />
      <ConfirmModal
        open={confirmDelete}
        title={t('common.delete')}
        body={t('bank.deleteConfirm')}
        confirmLabel={t('common.delete')}
        danger
        loading={del.isPending}
        onConfirm={() => del.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
