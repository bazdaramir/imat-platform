import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FilePlus2,
  LayoutTemplate,
  Layers,
  Plus,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  EXAM_PRESETS,
  type PresetCode,
  type ExamCreateInput,
  ExamDetailDto,
  ExamListItemDto,
  ExamTemplateDto,
  Paginated,
} from '@imat/shared';
import { api, ApiError, Button, cn, Field, Input, Modal, Select, Spinner, t } from '@imat/ui';

type Mode = ExamCreateInput['mode'];

const MODES: {
  mode: Mode;
  icon: LucideIcon;
  title:
    'exams.create.blank' | 'exams.create.template' | 'exams.create.copy' | 'exams.create.compose';
  hint:
    | 'exams.create.blankHint'
    | 'exams.create.templateHint'
    | 'exams.create.copyHint'
    | 'exams.create.composeHint';
}[] = [
  { mode: 'copy', icon: Copy, title: 'exams.create.copy', hint: 'exams.create.copyHint' },
  {
    mode: 'template',
    icon: LayoutTemplate,
    title: 'exams.create.template',
    hint: 'exams.create.templateHint',
  },
  {
    mode: 'compose',
    icon: Layers,
    title: 'exams.create.compose',
    hint: 'exams.create.composeHint',
  },
  { mode: 'blank', icon: FilePlus2, title: 'exams.create.blank', hint: 'exams.create.blankHint' },
];

interface Picked {
  sectionId: string;
  label: string;
}

/** "Relaunch an exam in two or three clicks" (A4). */
export function NewExamModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('copy');
  const [title, setTitle] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [composeFrom, setComposeFrom] = useState('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [preset, setPreset] = useState<PresetCode | ''>('');

  const templates = useQuery({
    queryKey: ['exam-templates'],
    queryFn: () => api<ExamTemplateDto[]>('/admin/exam-templates'),
    enabled: open,
  });
  const exams = useQuery({
    queryKey: ['exams', 'all-for-picker'],
    queryFn: () => api<Paginated<ExamListItemDto>>('/admin/exams?pageSize=100'),
    enabled: open,
  });
  const composeExam = useQuery({
    queryKey: ['exam', composeFrom],
    queryFn: () => api<ExamDetailDto>(`/admin/exams/${composeFrom}`),
    enabled: open && mode === 'compose' && !!composeFrom,
  });

  const create = useMutation<ExamDetailDto, ApiError>({
    mutationFn: () => {
      const body: ExamCreateInput =
        mode === 'blank'
          ? { mode, title, ...(preset ? { preset } : {}) }
          : mode === 'template'
            ? { mode, title, templateId, ...(preset ? { preset } : {}) }
            : mode === 'copy'
              ? { mode, sourceExamId: sourceId, ...(title.trim() ? { title } : {}) }
              : {
                  mode,
                  title,
                  sectionIds: picked.map((p) => p.sectionId),
                  ...(preset ? { preset } : {}),
                };
      return api<ExamDetailDto>('/admin/exams', { method: 'POST', body });
    },
    onSuccess: (e) => {
      onClose();
      navigate(`/exams/${e.id}`);
    },
  });

  const ready =
    mode === 'copy'
      ? !!sourceId
      : mode === 'template'
        ? !!templateId && !!title.trim()
        : mode === 'compose'
          ? picked.length > 0 && !!title.trim()
          : !!title.trim();
  const move = (i: number, d: -1 | 1) =>
    setPicked((p) => {
      const n = [...p];
      [n[i], n[i + d]] = [n[i + d]!, n[i]!];
      return n;
    });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('exams.create.title')}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!ready}
            loading={create.isPending}
            onClick={() => create.mutate()}
            data-testid="create-exam"
          >
            {t('exams.create.submit')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              role="radio"
              aria-checked={mode === m.mode}
              data-testid={`mode-${m.mode}`}
              onClick={() => setMode(m.mode)}
              className={cn(
                'flex gap-3 rounded-xl border p-3 text-left transition-colors',
                mode === m.mode
                  ? 'border-brand-500 bg-brand-50'
                  : 'border-line hover:border-brand-200',
              )}
            >
              <m.icon
                className={cn(
                  'mt-0.5 h-5 w-5 shrink-0',
                  mode === m.mode ? 'text-brand-ink' : 'text-ink-faint',
                )}
              />
              <span>
                <span className="block text-sm font-semibold text-ink">{t(m.title)}</span>
                <span className="block text-xs text-ink-muted">{t(m.hint)}</span>
              </span>
            </button>
          ))}
        </div>

        {mode === 'copy' ? (
          <Field label={t('exams.create.chooseExam')}>
            {(id) => (
              <Select
                id={id}
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                data-testid="copy-source"
              >
                <option value="">—</option>
                {exams.data?.items.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        {mode === 'template' ? (
          <Field label={t('exams.create.chooseTemplate')}>
            {(id) => (
              <Select id={id} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">—</option>
                {templates.data?.map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.name} — {tp.sections.map((s) => `${s.title} ${s.questionCount}`).join(', ')}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        {mode !== 'copy' ? (
          <Field
            label={t('exams.preset')}
            hint={
              EXAM_PRESETS.find((p) => p.code === preset)?.description ?? t('exams.preset.none')
            }
          >
            {(id) => (
              <Select
                id={id}
                value={preset}
                onChange={(e) => setPreset(e.target.value as PresetCode | '')}
                data-testid="preset-select"
              >
                <option value="">{t('exams.preset.default')}</option>
                {EXAM_PRESETS.filter((p) => !p.makeupOnly).map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        <Field label={t('exams.create.examTitle')} optional={mode === 'copy'}>
          {(id) => (
            <Input
              id={id}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="IMAT Mock 3 — 1405"
              data-testid="exam-title"
            />
          )}
        </Field>

        {mode === 'compose' ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Field label={t('exams.create.sourceExam')}>
                {(id) => (
                  <Select
                    id={id}
                    value={composeFrom}
                    onChange={(e) => setComposeFrom(e.target.value)}
                    data-testid="compose-source"
                  >
                    <option value="">—</option>
                    {exams.data?.items.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.title}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {composeExam.isLoading ? <Spinner /> : null}
              <ul className="space-y-1">
                {composeExam.data?.sections.map((s) => {
                  const already = picked.some((p) => p.sectionId === s.id);
                  return (
                    <li
                      key={s.id}
                      className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"
                    >
                      <span className="flex-1">
                        {s.title} <span className="text-ink-faint">· {s.questions.length}</span>
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={already}
                        icon={<Plus className="h-3.5 w-3.5" />}
                        data-testid="compose-add"
                        onClick={() =>
                          setPicked((p) => [
                            ...p,
                            { sectionId: s.id, label: `${s.title} — ${composeExam.data!.title}` },
                          ])
                        }
                      >
                        {t('common.add')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink">
                {t('exams.create.pickedSections')}
              </p>
              {picked.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">
                  {t('exams.create.noSections')}
                </p>
              ) : (
                <ol className="space-y-1">
                  {picked.map((p, i) => (
                    <li
                      key={p.sectionId}
                      className="flex items-center gap-1 rounded-lg bg-surface-muted px-3 py-2 text-sm"
                    >
                      <span className="tabular w-5 text-ink-faint">{i + 1}.</span>
                      <span className="flex-1">{p.label}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={i === picked.length - 1}
                        onClick={() => move(i, 1)}
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setPicked((x) => x.filter((y) => y !== p))}
                        aria-label="Remove"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}

        {create.error ? (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink">
            {create.error.message}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
