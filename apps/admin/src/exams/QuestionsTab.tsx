import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ExternalLink, GripVertical, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ExamDetailDto, Paginated, QuestionListItemDto, SubjectDto } from '@imat/shared';
import { RichContent } from '@imat/content/react';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  Checkbox,
  cn,
  Input,
  Modal,
  qs,
  Select,
  Spinner,
  t,
  useDebounced,
  useToast,
} from '@imat/ui';
import { mediaUrl, useSubjects } from '../questions/hooks';
import { examKey } from './common';

interface QItem {
  questionVersionId: string;
  questionId: string;
  version: number;
  latestVersion: number;
  latestVersionId: string;
  stem: unknown;
}
interface SItem {
  key: string;
  id?: string;
  subjectId: string;
  title: string;
  weight: number;
  questions: QItem[];
}

const fromExam = (e: ExamDetailDto): SItem[] =>
  e.sections.map((s) => ({
    key: s.id,
    id: s.id,
    subjectId: s.subject.id,
    title: s.title,
    weight: s.weight,
    questions: s.questions.map((q) => ({
      questionVersionId: q.questionVersionId,
      questionId: q.questionId,
      version: q.version,
      latestVersion: q.latestVersion,
      latestVersionId: q.latestVersionId,
      stem: q.stem,
    })),
  }));

const toBody = (ss: SItem[]) => ({
  sections: ss.map((s) => ({
    ...(s.id ? { id: s.id } : {}),
    subjectId: s.subjectId,
    title: s.title,
    weight: s.weight,
    questionVersionIds: s.questions.map((q) => q.questionVersionId),
  })),
});

const sensorsConfig = { activationConstraint: { distance: 4 } };

function Handle(props: Record<string, unknown>) {
  return (
    <button
      type="button"
      className="cursor-grab touch-none rounded p-1 text-ink-faint hover:bg-surface-sunken hover:text-ink active:cursor-grabbing"
      aria-label="Drag to reorder"
      {...props}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}

function QuestionRow({
  q,
  index,
  sections,
  sectionKey,
  disabled,
  onRemove,
  onMove,
  onUseLatest,
}: {
  q: QItem;
  index: number;
  sections: SItem[];
  sectionKey: string;
  disabled: boolean;
  onRemove: () => void;
  onMove: (to: string) => void;
  onUseLatest: () => void;
}) {
  const s = useSortable({ id: q.questionVersionId, disabled });
  return (
    <li
      ref={s.setNodeRef}
      style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }}
      className={cn(
        'flex items-start gap-2 rounded-lg border border-line bg-surface px-2 py-2',
        s.isDragging && 'z-10 shadow-pop',
      )}
      data-testid="exam-question"
    >
      {!disabled ? <Handle {...s.attributes} {...s.listeners} /> : null}
      <span className="tabular mt-0.5 w-6 shrink-0 text-right text-xs font-semibold text-ink-faint">
        {index}
      </span>
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-sm">
          <RichContent doc={q.stem} mediaUrl={mediaUrl} className="rich-content-compact" />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
          <span className="tabular">v{q.version}</span>
          {q.latestVersion > q.version ? (
            <span className="inline-flex items-center gap-1 text-warning">
              {t('exams.newerVersion', { version: q.latestVersion })}
              {!disabled ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-0.5 font-medium underline"
                  onClick={onUseLatest}
                >
                  <RefreshCw className="h-3 w-3" /> {t('exams.useLatest')}
                </button>
              ) : null}
            </span>
          ) : null}
          <Link
            to={`/question-bank/${q.questionId}`}
            className="inline-flex items-center gap-0.5 hover:text-ink"
            target="_blank"
          >
            <ExternalLink className="h-3 w-3" /> bank
          </Link>
        </div>
      </div>
      {!disabled ? (
        <div className="flex shrink-0 items-center gap-1">
          {sections.length > 1 ? (
            <select
              className="h-8 max-w-[9rem] rounded-md border border-line bg-surface px-1 text-xs text-ink-muted"
              value=""
              aria-label={t('exams.moveTo')}
              onChange={(e) => e.target.value && onMove(e.target.value)}
            >
              <option value="">{t('exams.moveTo')}…</option>
              {sections
                .filter((x) => x.key !== sectionKey)
                .map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.title}
                  </option>
                ))}
            </select>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onRemove} aria-label={t('common.delete')}>
            <Trash2 className="h-4 w-4 text-danger" />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function SectionCard({
  sec,
  sections,
  subjects,
  offset,
  disabled,
  update,
  onAdd,
  onRemove,
}: {
  sec: SItem;
  sections: SItem[];
  subjects: SubjectDto[];
  offset: number;
  disabled: boolean;
  update: (fn: (all: SItem[]) => SItem[]) => void;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const s = useSortable({ id: sec.key, disabled });
  const sensors = useSensors(
    useSensor(PointerSensor, sensorsConfig),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const setSec = (fn: (x: SItem) => SItem) =>
    update((all) => all.map((x) => (x.key === sec.key ? fn(x) : x)));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setSec((x) => {
      const from = x.questions.findIndex((q) => q.questionVersionId === e.active.id);
      const to = x.questions.findIndex((q) => q.questionVersionId === e.over!.id);
      return { ...x, questions: arrayMove(x.questions, from, to) };
    });
  };
  const subject = subjects.find((x) => x.id === sec.subjectId);
  return (
    <div
      ref={s.setNodeRef}
      style={{ transform: CSS.Transform.toString(s.transform), transition: s.transition }}
      className={cn(s.isDragging && 'relative z-10')}
      data-testid="exam-section"
    >
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {!disabled ? <Handle {...s.attributes} {...s.listeners} /> : null}
          <Input
            value={sec.title}
            disabled={disabled}
            onChange={(e) => setSec((x) => ({ ...x, title: e.target.value }))}
            className="h-9 max-w-xs font-semibold"
            aria-label={t('exams.sectionTitle')}
          />
          <Badge color={subject?.color}>{subject?.name}</Badge>
          <label
            className="flex items-center gap-1 text-xs text-ink-muted"
            title={t('exams.weightHint')}
          >
            {t('exams.weight')}
            <Input
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={sec.weight}
              disabled={disabled}
              onChange={(e) => setSec((x) => ({ ...x, weight: Number(e.target.value) }))}
              className="h-8 w-20 px-2 text-sm"
              data-testid="section-weight"
            />
          </label>
          <span className="tabular text-xs text-ink-faint">
            {t('exams.questionsCount', { n: sec.questions.length })}
          </span>
          <span className="flex-1" />
          {!disabled ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<Plus className="h-4 w-4" />}
                onClick={onAdd}
                data-testid="add-questions"
              >
                {t('exams.addQuestions')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={onRemove}
                aria-label={t('exams.removeSection')}
              >
                <Trash2 className="h-4 w-4 text-danger" />
              </Button>
            </>
          ) : null}
        </div>
        {sec.questions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">
            {t('exams.noQuestions')}
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext
              items={sec.questions.map((q) => q.questionVersionId)}
              strategy={verticalListSortingStrategy}
            >
              <ol className="space-y-1.5">
                {sec.questions.map((q, i) => (
                  <QuestionRow
                    key={q.questionVersionId}
                    q={q}
                    index={offset + i + 1}
                    sections={sections}
                    sectionKey={sec.key}
                    disabled={disabled}
                    onRemove={() =>
                      setSec((x) => ({ ...x, questions: x.questions.filter((y) => y !== q) }))
                    }
                    onUseLatest={() =>
                      setSec((x) => ({
                        ...x,
                        questions: x.questions.map((y) =>
                          y === q
                            ? {
                                ...y,
                                questionVersionId: y.latestVersionId,
                                version: y.latestVersion,
                              }
                            : y,
                        ),
                      }))
                    }
                    onMove={(to) =>
                      update((all) =>
                        all.map((x) =>
                          x.key === sec.key
                            ? { ...x, questions: x.questions.filter((y) => y !== q) }
                            : x.key === to
                              ? { ...x, questions: [...x.questions, q] }
                              : x,
                        ),
                      )
                    }
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </Card>
    </div>
  );
}

function QuestionPicker({
  open,
  subjectId,
  inExam,
  onClose,
  onAdd,
}: {
  open: boolean;
  subjectId: string;
  inExam: Set<string>;
  onClose: () => void;
  onAdd: (items: QItem[]) => void;
}) {
  const subjects = useSubjects();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [subject, setSubject] = useState(subjectId);
  const [chosen, setChosen] = useState<Map<string, QuestionListItemDto>>(new Map());
  useEffect(() => {
    if (open) {
      setSubject(subjectId);
      setChosen(new Map());
      setQ('');
    }
  }, [open, subjectId]);
  const list = useQuery({
    queryKey: ['questions', 'picker', dq, subject],
    queryFn: () =>
      api<Paginated<QuestionListItemDto>>(
        `/admin/questions${qs({ q: dq, subjectId: subject, pageSize: 50 })}`,
      ),
    enabled: open,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('exams.picker.title')}
      size="lg"
      footer={
        <Button
          disabled={chosen.size === 0}
          data-testid="picker-add"
          onClick={() =>
            onAdd(
              [...chosen.values()].map((x) => ({
                questionVersionId: x.currentVersionId,
                questionId: x.id,
                version: x.version,
                latestVersion: x.version,
                latestVersionId: x.currentVersionId,
                stem: x.stem,
              })),
            )
          }
        >
          {t('exams.picker.add', { n: chosen.size })}
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('bank.searchPlaceholder')}
            aria-label={t('common.search')}
          />
          <Select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="sm:w-56"
            aria-label={t('bank.subject')}
          >
            <option value="">{t('common.all')}</option>
            {subjects.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        {list.isLoading ? <Spinner /> : null}
        <ul className="divide-y divide-line rounded-lg border border-line">
          {list.data?.items.map((x) => {
            const taken = inExam.has(x.id);
            return (
              <li
                key={x.id}
                className={cn('flex items-start gap-3 px-3 py-2', taken && 'opacity-50')}
              >
                <Checkbox
                  label=""
                  disabled={taken}
                  checked={chosen.has(x.id)}
                  data-testid="picker-check"
                  onChange={(e) =>
                    setChosen((m) => {
                      const n = new Map(m);
                      if (e.target.checked) n.set(x.id, x);
                      else n.delete(x.id);
                      return n;
                    })
                  }
                />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="line-clamp-2">
                    <RichContent
                      doc={x.stem}
                      mediaUrl={mediaUrl}
                      className="rich-content-compact"
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    {x.subject.name} · v{x.version}
                    {taken ? ` · ${t('exams.picker.inExam')}` : ''}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}

export function QuestionsTab({ exam }: { exam: ExamDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const subjects = useSubjects();
  const disabled = !exam.editable.structure;
  const [sections, setSections] = useState<SItem[]>(() => fromExam(exam));
  const [picker, setPicker] = useState<string | null>(null);
  const [newSubject, setNewSubject] = useState('');
  useEffect(() => setSections(fromExam(exam)), [exam]);
  const dirty = useMemo(
    () => JSON.stringify(toBody(sections)) !== JSON.stringify(toBody(fromExam(exam))),
    [sections, exam],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, sensorsConfig),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const save = useMutation<ExamDetailDto, ApiError>({
    mutationFn: () =>
      api<ExamDetailDto>(`/admin/exams/${exam.id}/structure`, {
        method: 'PUT',
        body: toBody(sections),
      }),
    onSuccess: (e) => {
      qc.setQueryData(examKey(e.id), e);
      void qc.invalidateQueries({ queryKey: ['exams'] });
      toast.success(t('users.saved.toast'));
    },
    onError: (e) => toast.error(e.message),
  });

  const inExam = new Set(sections.flatMap((s) => s.questions.map((q) => q.questionId)));
  let offset = 0;
  const pickerSection = sections.find((s) => s.key === picker);

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        {t('exams.total', {
          questions: sections.reduce((n, s) => n + s.questions.length, 0),
          sections: sections.length,
        })}
        {!disabled ? ` · ${t('exams.dragHint')}` : ''}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={(e) => {
          if (!e.over || e.active.id === e.over.id) return;
          setSections((all) =>
            arrayMove(
              all,
              all.findIndex((s) => s.key === e.active.id),
              all.findIndex((s) => s.key === e.over!.id),
            ),
          );
        }}
      >
        <SortableContext items={sections.map((s) => s.key)} strategy={verticalListSortingStrategy}>
          <div className="space-y-3">
            {sections.map((sec) => {
              const start = offset;
              offset += sec.questions.length;
              return (
                <SectionCard
                  key={sec.key}
                  sec={sec}
                  sections={sections}
                  subjects={subjects.data ?? []}
                  offset={start}
                  disabled={disabled}
                  update={setSections}
                  onAdd={() => setPicker(sec.key)}
                  onRemove={() => setSections((all) => all.filter((x) => x.key !== sec.key))}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>

      {!disabled ? (
        <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
          <Select
            value={newSubject}
            onChange={(e) => setNewSubject(e.target.value)}
            className="sm:w-72"
            aria-label={t('bank.subject')}
            data-testid="new-section-subject"
          >
            <option value="">{t('bank.subject')}…</option>
            {subjects.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            icon={<Plus className="h-4 w-4" />}
            disabled={!newSubject}
            data-testid="add-section"
            onClick={() => {
              const subj = subjects.data!.find((s) => s.id === newSubject)!;
              setSections((all) => [
                ...all,
                {
                  key: `new-${Date.now()}`,
                  subjectId: subj.id,
                  title: subj.name,
                  weight: 1,
                  questions: [],
                },
              ]);
              setNewSubject('');
            }}
          >
            {t('exams.addSection')}
          </Button>
        </Card>
      ) : null}

      {dirty ? (
        <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 rounded-xl border border-line bg-surface/95 px-4 py-3 shadow-card backdrop-blur">
          <span className="mr-auto text-sm text-ink-muted">{t('exams.unsaved')}</span>
          <Button variant="secondary" onClick={() => setSections(fromExam(exam))}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => save.mutate()}
            data-testid="save-structure"
          >
            {t('exams.saveOrder')}
          </Button>
        </div>
      ) : null}

      <QuestionPicker
        open={picker !== null}
        subjectId={pickerSection?.subjectId ?? ''}
        inExam={inExam}
        onClose={() => setPicker(null)}
        onAdd={(items) => {
          setSections((all) =>
            all.map((s) =>
              s.key === picker ? { ...s, questions: [...s.questions, ...items] } : s,
            ),
          );
          setPicker(null);
        }}
      />
    </div>
  );
}
