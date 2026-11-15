import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Eye, History, Plus, Trash2 } from 'lucide-react';
import {
  formatDateTime,
  OPTION_LABEL_VALUES,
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
} from '@imat/ui';
import { RichEditor } from './RichEditor';
import { mediaUrl, sourceLabel, useSources, useSubjects } from './hooks';

type Label = (typeof OPTION_LABEL_VALUES)[number];

interface Draft {
  subjectId: string;
  sourceExamId: string;
  status: QuestionStatus;
  difficulty: string;
  tags: string[];
  stem: ContentDoc;
  options: Record<Label, ContentDoc>;
  correctLabel: Label;
  explanation: ContentDoc;
}

const blankOptions = (): Record<Label, ContentDoc> =>
  Object.fromEntries(OPTION_LABEL_VALUES.map((l) => [l, emptyDoc()])) as Record<Label, ContentDoc>;

function fromDetail(q: QuestionDetailDto): Draft {
  const v = q.currentVersion;
  const options = blankOptions();
  for (const o of v.options) options[o.label as Label] = sanitizeDoc(o.body);
  return {
    subjectId: q.subject.id,
    sourceExamId: q.sourceExam?.id ?? '',
    status: q.status,
    difficulty: q.difficulty ? String(q.difficulty) : '',
    tags: q.tags,
    stem: sanitizeDoc(v.stem),
    options,
    correctLabel: v.correctLabel as Label,
    explanation: v.explanation ? sanitizeDoc(v.explanation) : emptyDoc(),
  };
}

function QuestionPreview({
  d,
}: {
  d: Pick<Draft, 'stem' | 'options' | 'correctLabel' | 'explanation'>;
}) {
  return (
    <div className="space-y-4" data-testid="question-preview">
      <RichContent doc={d.stem} mediaUrl={mediaUrl} className="text-[15px]" />
      <ol className="space-y-2">
        {OPTION_LABEL_VALUES.map((l) => (
          <li
            key={l}
            className={cn(
              'flex items-start gap-3 rounded-lg border px-3 py-2',
              d.correctLabel === l ? 'border-success/40 bg-success/5' : 'border-line',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                d.correctLabel === l ? 'bg-success text-white' : 'bg-surface-sunken text-ink-muted',
              )}
            >
              {l}
            </span>
            <RichContent doc={d.options[l]} mediaUrl={mediaUrl} inline className="flex-1" />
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
          className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700"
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
  const subjects = useSubjects();
  const sources = useSources();
  useDocumentTitle(isNew ? t('bank.new') : t('bank.edit'), t('app.adminTitle'));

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

  useEffect(() => {
    if (isNew && !draft && subjects.data) {
      setDraft({
        subjectId: subjects.data[0]?.id ?? '',
        sourceExamId: '',
        status: 'DRAFT',
        difficulty: '',
        tags: [],
        stem: emptyDoc(),
        options: blankOptions(),
        correctLabel: 'A',
        explanation: emptyDoc(),
      });
    }
  }, [isNew, draft, subjects.data]);
  useEffect(() => {
    if (detail.data) {
      setDraft(fromDetail(detail.data));
      setEditorKey((k) => k + 1);
    }
  }, [detail.data]);

  const up = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  const save = useMutation<QuestionDetailDto, ApiError>({
    mutationFn: () => {
      const d = draft!;
      const body = {
        subjectId: d.subjectId,
        sourceExamId: d.sourceExamId || null,
        status: d.status,
        difficulty: d.difficulty ? Number(d.difficulty) : null,
        tags: d.tags,
        stem: d.stem,
        options: OPTION_LABEL_VALUES.map((label) => ({ label, body: d.options[label] })),
        correctLabel: d.correctLabel,
        explanation: d.explanation,
        ...(isNew ? {} : { baseVersion: detail.data?.version }),
      };
      return isNew
        ? api<QuestionDetailDto>('/admin/questions', { method: 'POST', body })
        : api<QuestionDetailDto>(`/admin/questions/${id}`, { method: 'PUT', body });
    },
    onSuccess: (q) => {
      void qc.invalidateQueries({ queryKey: ['questions'] });
      void qc.invalidateQueries({ queryKey: ['question-tags'] });
      qc.setQueryData(['question', q.id], q);
      toast.success(isNew ? t('bank.created') : t('bank.saved', { version: q.version }));
      if (isNew) navigate(`/question-bank/${q.id}`, { replace: true });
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
    const options = blankOptions();
    for (const o of version.data.options) options[o.label as Label] = sanitizeDoc(o.body);
    return {
      stem: sanitizeDoc(version.data.stem),
      options,
      correctLabel: version.data.correctLabel as Label,
      explanation: version.data.explanation ? sanitizeDoc(version.data.explanation) : emptyDoc(),
    };
  }, [version.data]);

  const issue = (path: string) => save.error?.issues.find((i) => i.path === path)?.message;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  if (!isNew && detail.isLoading) return <Spinner />;
  if (!isNew && detail.error) return <p className="text-danger">{detail.error.message}</p>;
  if (!draft) return <Spinner />;
  const q = detail.data;

  return (
    <>
      <Link
        to="/question-bank"
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('nav.questionBank')}
      </Link>
      <PageHeader
        title={isNew ? t('bank.new') : t('bank.edit')}
        description={
          q ? (
            <span className="tabular">
              v{q.version} · {t('bank.updated')} {formatDateTime(q.updatedAt, tz)}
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
            <Field label={t('bank.subject')} error={issue('subjectId')}>
              {(fid) => (
                <Select
                  id={fid}
                  value={draft.subjectId}
                  onChange={(e) => up('subjectId', e.target.value)}
                >
                  {subjects.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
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
            {issue('stem') ? <p className="text-xs text-danger">{issue('stem')}</p> : null}
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-ink">{t('editor.options')}</p>
              <p className="text-xs text-ink-muted">{t('editor.correctHint')}</p>
            </div>
            {OPTION_LABEL_VALUES.map((l) => {
              const correct = draft.correctLabel === l;
              return (
                <div key={l} className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => up('correctLabel', l)}
                    aria-pressed={correct}
                    aria-label={t('editor.markCorrect', { label: l })}
                    data-testid={`correct-${l}`}
                    className={cn(
                      'mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors',
                      correct
                        ? 'border-success bg-success text-white'
                        : 'border-line text-ink-muted hover:border-success hover:text-success',
                    )}
                  >
                    {correct ? <Check className="h-4 w-4" /> : l}
                  </button>
                  <div className="flex-1">
                    <RichEditor
                      key={`opt-${l}-${editorKey}`}
                      initial={draft.options[l]}
                      onChange={(d) =>
                        setDraft((x) => (x ? { ...x, options: { ...x.options, [l]: d } } : x))
                      }
                      placeholder={t('editor.optionPlaceholder', { label: l })}
                      compact
                      invalid={!!issue(`options.${l}`)}
                      testId={`option-${l}-editor`}
                    />
                    {issue(`options.${l}`) ? (
                      <p className="mt-1 text-xs text-danger">{issue(`options.${l}`)}</p>
                    ) : null}
                  </div>
                </div>
              );
            })}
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

          {save.error && save.error.issues.length === 0 ? (
            <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              {save.error.message}
            </p>
          ) : null}

          <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-line bg-surface-muted/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
            <Button variant="secondary" onClick={() => navigate('/question-bank')}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending} data-testid="save-question">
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
                        className="font-medium text-brand-600 hover:text-brand-700"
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
