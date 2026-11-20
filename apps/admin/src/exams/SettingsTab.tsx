import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ANSWER_KEY_RELEASE_MODES,
  EXAM_PRESETS,
  formatDurationHuman,
  NAVIGATION_MODES,
  RANKING_POLICIES,
  RESULTS_RELEASE_MODES,
  validateModeSettings,
  type AnswerKeyReleaseSetting,
  type NavigationSetting,
  type PresetCode,
  type ResultsReleaseSetting,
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
  useMe,
  useToast,
  type MessageKey,
} from '@imat/ui';
import { examKey, TIME_ZONES } from './common';
import { RegionsCard } from './RegionsCard';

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
  presetCode: PresetCode | '';
  resultsRelease: ResultsReleaseSetting;
  answerKeyRelease: AnswerKeyReleaseSetting;
  rankingEnabled: boolean;
  navigation: NavigationSetting;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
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
  presetCode: e.presetCode ?? '',
  resultsRelease: e.resultsRelease,
  answerKeyRelease: e.answerKeyRelease,
  rankingEnabled: e.rankingEnabled,
  navigation: e.navigation,
  shuffleQuestions: e.shuffleQuestions,
  shuffleOptions: e.shuffleOptions,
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
    presetCode: f.presetCode || null,
    resultsRelease: f.resultsRelease,
    answerKeyRelease: f.answerKeyRelease,
    rankingEnabled: f.rankingEnabled,
    navigation: f.navigation,
    shuffleQuestions: f.shuffleQuestions,
    shuffleOptions: f.shuffleOptions,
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
  'answerKeyRelease',
  'rankingEnabled',
]);

export function SettingsTab({ exam }: { exam: ExamDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const isSuper = useMe().data?.user.role === 'SUPER_ADMIN';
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
        {f.resultsRelease === 'AT_SCHEDULED_TIME' ? (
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
            {f.resultsRelease === 'INSTANT_AFTER_SUBMIT'
              ? t('exams.settings.makeupRelease')
              : t('exams.mode.manualHint')}
          </p>
        )}
      </Card>

      <Card className="grid gap-4 p-5 md:grid-cols-2" data-testid="mode-card">
        <div className="md:col-span-2">
          <p className="font-medium text-ink">{t('exams.mode.title')}</p>
          <p className="text-sm text-ink-muted">{t('exams.mode.hint')}</p>
        </div>
        <Field
          label={t('exams.preset')}
          hint={t('exams.preset.applyHint')}
          className="md:col-span-2"
        >
          {(id) => (
            <Select
              id={id}
              value={f.presetCode}
              disabled={locked('resultsRelease')}
              data-testid="preset-apply"
              onChange={(e) => {
                const p = EXAM_PRESETS.find((x) => x.code === e.target.value);
                if (!p) return up('presetCode', '');
                setF((x) => ({
                  ...x,
                  presetCode: p.code,
                  resultsRelease: p.settings.resultsRelease,
                  answerKeyRelease: p.settings.answerKeyRelease,
                  rankingEnabled: p.settings.rankingEnabled,
                  navigation: p.settings.navigation,
                  shuffleQuestions: p.settings.shuffleQuestions,
                  shuffleOptions: p.settings.shuffleOptions,
                  scoreCorrect: String(p.settings.scoreCorrect),
                  scoreWrong: String(p.settings.scoreWrong),
                  scoreBlank: String(p.settings.scoreBlank),
                  resultsReleaseAt:
                    p.settings.resultsRelease === 'AT_SCHEDULED_TIME'
                      ? x.resultsReleaseAt || x.windowEnd
                      : '',
                }));
              }}
            >
              <option value="">{t('exams.preset.custom')}</option>
              {EXAM_PRESETS.filter((p) => !p.makeupOnly || exam.kind === 'MAKEUP').map((p) => (
                <option key={p.code} value={p.code}>
                  {p.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('exams.mode.resultsRelease')}>
          {(id) => (
            <Select
              id={id}
              value={f.resultsRelease}
              disabled={locked('resultsRelease')}
              data-testid="results-release-mode"
              onChange={(e) => {
                const v = e.target.value as ResultsReleaseSetting;
                setF((x) => ({
                  ...x,
                  resultsRelease: v,
                  presetCode: '',
                  rankingEnabled: v === 'INSTANT_AFTER_SUBMIT' ? false : x.rankingEnabled,
                  resultsReleaseAt:
                    v === 'AT_SCHEDULED_TIME' ? x.resultsReleaseAt || x.windowEnd : '',
                }));
              }}
            >
              {RESULTS_RELEASE_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`exams.mode.release.${m}` as MessageKey)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('exams.mode.answerKey')}>
          {(id) => (
            <Select
              id={id}
              value={f.answerKeyRelease}
              disabled={locked('answerKeyRelease')}
              data-testid="answer-key-mode"
              onChange={(e) => {
                up('answerKeyRelease', e.target.value as AnswerKeyReleaseSetting);
                up('presetCode', '');
              }}
            >
              {ANSWER_KEY_RELEASE_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`exams.mode.key.${m}` as MessageKey)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('exams.mode.navigation')}>
          {(id) => (
            <Select
              id={id}
              value={f.navigation}
              disabled={locked('navigation')}
              onChange={(e) => {
                up('navigation', e.target.value as NavigationSetting);
                up('presetCode', '');
              }}
            >
              {NAVIGATION_MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`exams.mode.nav.${m}` as MessageKey)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="space-y-2 self-end">
          <Checkbox
            label={t('exams.mode.ranking')}
            checked={f.rankingEnabled}
            disabled={locked('rankingEnabled') || f.resultsRelease === 'INSTANT_AFTER_SUBMIT'}
            onChange={(e) => up('rankingEnabled', e.target.checked)}
            data-testid="ranking-enabled"
          />
          <Checkbox
            label={t('exams.mode.shuffleQuestions')}
            checked={f.shuffleQuestions}
            disabled={locked('shuffleQuestions')}
            onChange={(e) => up('shuffleQuestions', e.target.checked)}
          />
          <Checkbox
            label={t('exams.mode.shuffleOptions')}
            checked={f.shuffleOptions}
            disabled={locked('shuffleOptions')}
            onChange={(e) => up('shuffleOptions', e.target.checked)}
          />
        </div>
        {validateModeSettings(f) ? (
          <p role="alert" className="text-sm text-danger-ink md:col-span-2">
            {validateModeSettings(f)}
          </p>
        ) : null}
        {err('rankingEnabled') ? (
          <p className="text-sm text-danger-ink md:col-span-2">{err('rankingEnabled')}</p>
        ) : null}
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

      {isSuper ? <RegionsCard exam={exam} /> : null}

      {save.error && save.error.issues.length === 0 ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink">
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
