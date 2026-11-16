import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  formatDurationHuman,
  RANKING_POLICIES,
  utcToZonedWallTime,
  zonedWallTimeToUtc,
  type ExamDetailDto,
  type RankingPolicy,
} from '@imat/shared';
import {
  api,
  ApiError,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  Select,
  t,
  Textarea,
  useToast,
  type MessageKey,
} from '@imat/ui';
import { examKey, TIME_ZONES } from './common';

interface Form {
  title: string;
  description: string;
  windowStart: string;
  windowEnd: string;
  durationMinutes: string;
  displayTz: string;
  resultsReleaseAt: string;
  scoreCorrect: string;
  scoreWrong: string;
  scoreBlank: string;
  graceSeconds: string;
  autoMakeup: boolean;
  makeupUntil: string;
  rankingPolicy: RankingPolicy;
}

const toForm = (e: ExamDetailDto): Form => ({
  title: e.title,
  description: e.description ?? '',
  windowStart: utcToZonedWallTime(e.windowStart, e.displayTz),
  windowEnd: utcToZonedWallTime(e.windowEnd, e.displayTz),
  durationMinutes: String(e.durationMinutes),
  displayTz: e.displayTz,
  resultsReleaseAt: e.resultsReleaseAt ? utcToZonedWallTime(e.resultsReleaseAt, e.displayTz) : '',
  scoreCorrect: String(e.scoreCorrect),
  scoreWrong: String(e.scoreWrong),
  scoreBlank: String(e.scoreBlank),
  graceSeconds: String(e.graceSeconds),
  autoMakeup: e.autoMakeup,
  makeupUntil: e.makeupUntil ? utcToZonedWallTime(e.makeupUntil, e.displayTz) : '',
  rankingPolicy: e.rankingPolicy,
});

/** Form → API payload (wall times are interpreted in the exam's display time zone). */
function toPayload(f: Form): Record<string, unknown> {
  const at = (wall: string) => (wall ? zonedWallTimeToUtc(wall, f.displayTz).toISOString() : null);
  return {
    title: f.title,
    description: f.description || null,
    windowStart: at(f.windowStart),
    windowEnd: at(f.windowEnd),
    durationMinutes: Number(f.durationMinutes),
    displayTz: f.displayTz,
    resultsReleaseAt: at(f.resultsReleaseAt),
    scoreCorrect: Number(f.scoreCorrect),
    scoreWrong: Number(f.scoreWrong),
    scoreBlank: Number(f.scoreBlank),
    graceSeconds: Number(f.graceSeconds),
    autoMakeup: f.autoMakeup,
    makeupUntil: at(f.makeupUntil),
    rankingPolicy: f.rankingPolicy,
  };
}

const LATE = new Set([
  'title',
  'description',
  'resultsReleaseAt',
  'autoMakeup',
  'makeupUntil',
  'rankingPolicy',
  'windowEnd',
]);

export function SettingsTab({ exam }: { exam: ExamDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState<Form>(() => toForm(exam));
  useEffect(() => setF(toForm(exam)), [exam]);
  const up = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const locked = (k: keyof Form) =>
    exam.status === 'ARCHIVED' ||
    (!exam.editable.schedule && !LATE.has(k)) ||
    (k === 'windowEnd' && !exam.editable.schedule && exam.status !== 'OPEN');
  const isMain = exam.kind === 'MAIN';

  const changes = useMemo(() => {
    const now = toPayload(f);
    const before = toPayload(toForm(exam));
    return Object.fromEntries(
      Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])),
    );
  }, [f, exam]);

  const save = useMutation<ExamDetailDto, ApiError>({
    mutationFn: () =>
      api<ExamDetailDto>(`/admin/exams/${exam.id}`, { method: 'PATCH', body: changes }),
    onSuccess: (e) => {
      qc.setQueryData(examKey(e.id), e);
      void qc.invalidateQueries({ queryKey: ['exams'] });
      toast.success(t('users.saved.toast'));
    },
  });
  const err = (k: string) => save.error?.fieldError(k);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const windowMs =
    f.windowStart && f.windowEnd
      ? zonedWallTimeToUtc(f.windowEnd, f.displayTz).getTime() -
        zonedWallTimeToUtc(f.windowStart, f.displayTz).getTime()
      : 0;
  const zones = TIME_ZONES.includes(f.displayTz) ? TIME_ZONES : [f.displayTz, ...TIME_ZONES];

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Card className="grid gap-4 p-5 md:grid-cols-2">
        <Field label={t('exams.create.examTitle')} error={err('title')} className="md:col-span-2">
          {(id) => (
            <Input
              id={id}
              value={f.title}
              disabled={locked('title')}
              onChange={(e) => up('title', e.target.value)}
            />
          )}
        </Field>
        <Field label={t('tags.description')} optional className="md:col-span-2">
          {(id) => (
            <Textarea
              id={id}
              value={f.description}
              disabled={locked('description')}
              onChange={(e) => up('description', e.target.value)}
            />
          )}
        </Field>
      </Card>

      <Card className="grid gap-4 p-5 md:grid-cols-2">
        <Field label={t('exams.settings.windowStart')} error={err('windowStart')}>
          {(id) => (
            <Input
              id={id}
              type="datetime-local"
              value={f.windowStart}
              disabled={locked('windowStart')}
              onChange={(e) => up('windowStart', e.target.value)}
              data-testid="window-start"
            />
          )}
        </Field>
        <Field
          label={t('exams.settings.windowEnd')}
          error={err('windowEnd')}
          hint={windowMs > 0 ? formatDurationHuman(windowMs) : undefined}
        >
          {(id) => (
            <Input
              id={id}
              type="datetime-local"
              value={f.windowEnd}
              disabled={locked('windowEnd')}
              onChange={(e) => up('windowEnd', e.target.value)}
              data-testid="window-end"
            />
          )}
        </Field>
        <Field
          label={t('exams.settings.duration')}
          hint={t('exams.settings.durationHint')}
          error={err('durationMinutes')}
        >
          {(id) => (
            <Input
              id={id}
              type="number"
              min={1}
              max={600}
              value={f.durationMinutes}
              disabled={locked('durationMinutes')}
              onChange={(e) => up('durationMinutes', e.target.value)}
            />
          )}
        </Field>
        <Field label={t('exams.settings.timeZone')}>
          {(id) => (
            <Select
              id={id}
              value={f.displayTz}
              disabled={locked('displayTz')}
              onChange={(e) => up('displayTz', e.target.value)}
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {isMain ? (
          <Field
            label={t('exams.settings.release')}
            hint={t('exams.settings.releaseHint')}
            error={err('resultsReleaseAt')}
          >
            {(id) => (
              <Input
                id={id}
                type="datetime-local"
                value={f.resultsReleaseAt}
                disabled={locked('resultsReleaseAt')}
                onChange={(e) => up('resultsReleaseAt', e.target.value)}
                data-testid="results-release"
              />
            )}
          </Field>
        ) : (
          <p className="self-end text-sm text-ink-muted md:col-span-2">
            {t('exams.settings.makeupRelease')}
          </p>
        )}
      </Card>

      <Card className="grid gap-4 p-5 md:grid-cols-4">
        <p className="text-sm font-medium text-ink md:col-span-4">{t('exams.settings.scoring')}</p>
        {(['scoreCorrect', 'scoreWrong', 'scoreBlank'] as const).map((k) => (
          <Field
            key={k}
            label={t(`exams.settings.${k.replace('score', '').toLowerCase()}` as MessageKey)}
            error={err(k)}
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                step="0.01"
                value={f[k]}
                disabled={locked(k)}
                onChange={(e) => up(k, e.target.value)}
              />
            )}
          </Field>
        ))}
        <Field label={t('exams.settings.grace')} error={err('graceSeconds')}>
          {(id) => (
            <Input
              id={id}
              type="number"
              min={0}
              max={300}
              value={f.graceSeconds}
              disabled={locked('graceSeconds')}
              onChange={(e) => up('graceSeconds', e.target.value)}
            />
          )}
        </Field>
      </Card>

      <Card className="grid gap-4 p-5 md:grid-cols-2">
        {isMain ? (
          <>
            <div className="md:col-span-2">
              <Checkbox
                label={t('exams.settings.autoMakeup')}
                checked={f.autoMakeup}
                disabled={locked('autoMakeup')}
                onChange={(e) => up('autoMakeup', e.target.checked)}
              />
            </div>
            {f.autoMakeup ? (
              <Field label={t('exams.settings.makeupUntil')} error={err('makeupUntil')}>
                {(id) => (
                  <Input
                    id={id}
                    type="datetime-local"
                    value={f.makeupUntil}
                    disabled={locked('makeupUntil')}
                    onChange={(e) => up('makeupUntil', e.target.value)}
                  />
                )}
              </Field>
            ) : null}
          </>
        ) : null}
        <Field label={t('exams.settings.ranking')} className="md:col-span-2">
          {(id) => (
            <Select
              id={id}
              value={f.rankingPolicy}
              disabled={locked('rankingPolicy')}
              onChange={(e) => up('rankingPolicy', e.target.value as RankingPolicy)}
            >
              {RANKING_POLICIES.map((p) => (
                <option key={p} value={p}>
                  {t(`exams.settings.ranking.${p}` as MessageKey)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Card>

      {save.error && save.error.issues.length === 0 ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {save.error.message}
        </p>
      ) : null}
      {Object.keys(changes).length ? (
        <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 rounded-xl border border-line bg-surface/95 px-4 py-3 shadow-card backdrop-blur">
          <span className="mr-auto text-sm text-ink-muted">{t('exams.unsaved')}</span>
          <Button variant="secondary" onClick={() => setF(toForm(exam))}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending} data-testid="save-settings">
            {t('common.save')}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
