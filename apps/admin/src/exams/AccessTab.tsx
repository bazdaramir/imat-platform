import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Users, X } from 'lucide-react';
import {
  formatNumber,
  type AccessMode,
  type AccessPreviewDto,
  type ExamDetailDto,
  type Paginated,
  type UserDto,
} from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Bdi,
  Button,
  Card,
  cn,
  Input,
  qs,
  t,
  useDebounced,
  useMe,
  useToast,
} from '@imat/ui';
import { useTags } from '../pages/UsersPage';
import { examKey } from './common';

interface Person {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
}

export function AccessTab({ exam }: { exam: ExamDetailDto }) {
  const me = useMe();
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  const qc = useQueryClient();
  const toast = useToast();
  const tags = useTags();
  const init = () => ({
    mode: exam.accessMode as AccessMode,
    tagIds: exam.rules.filter((r) => r.tag).map((r) => r.tag!.id),
    people: exam.rules.filter((r) => r.user).map((r) => r.user!) as Person[],
  });
  const [state, setState] = useState(init);
  useEffect(() => setState(init()), [exam]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const disabled = !isSuper || !exam.editable.access;

  const people = useQuery({
    queryKey: ['users', 'access-search', dq],
    queryFn: () =>
      api<Paginated<UserDto>>(
        `/admin/users${qs({ scope: 'candidates', q: dq, pageSize: 8, status: 'ACTIVE' })}`,
      ),
    enabled: isSuper && dq.length >= 2,
  });

  const params = {
    mode: state.mode,
    tagIds: state.tagIds.join(','),
    userIds: state.people.map((p) => p.id).join(','),
  };
  const debounced = useDebounced(params, 250);
  const preview = useQuery({
    queryKey: ['access-preview', exam.id, debounced],
    queryFn: () => api<AccessPreviewDto>(`/admin/exams/${exam.id}/access-preview${qs(debounced)}`),
    enabled: isSuper,
  });

  const dirty = useMemo(() => {
    const a = init();
    return (
      JSON.stringify([a.mode, [...a.tagIds].sort(), a.people.map((p) => p.id).sort()]) !==
      JSON.stringify([state.mode, [...state.tagIds].sort(), state.people.map((p) => p.id).sort()])
    );
  }, [state, exam]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation<ExamDetailDto, ApiError>({
    mutationFn: () =>
      api<ExamDetailDto>(`/admin/exams/${exam.id}/access`, {
        method: 'PUT',
        body: { mode: state.mode, tagIds: state.tagIds, userIds: state.people.map((p) => p.id) },
      }),
    onSuccess: (e) => {
      qc.setQueryData(examKey(e.id), e);
      toast.success(t('users.saved.toast'));
    },
    onError: (e) => toast.error(e.message),
  });

  const modes: { m: AccessMode; title: string; hint: string; Icon: typeof Ban }[] = [
    {
      m: 'OPT_OUT',
      title: t('exams.access.optOut'),
      hint: t('exams.access.optOutHint'),
      Icon: Ban,
    },
    {
      m: 'OPT_IN',
      title: t('exams.access.optIn'),
      hint: t('exams.access.optInHint'),
      Icon: CheckCircle2,
    },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        {!isSuper ? (
          <p className="rounded-lg bg-surface-sunken px-3 py-2 text-sm text-ink-muted">
            {t('exams.access.readOnly')}
          </p>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {modes.map(({ m, title, hint, Icon }) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={state.mode === m}
              disabled={disabled}
              data-testid={`access-${m}`}
              onClick={() => setState((s) => ({ ...s, mode: m }))}
              className={cn(
                'flex gap-3 rounded-xl border p-4 text-left transition-colors disabled:cursor-not-allowed',
                state.mode === m
                  ? 'border-brand-500 bg-brand-50'
                  : 'border-line bg-surface hover:border-brand-200',
              )}
            >
              <Icon
                className={cn(
                  'mt-0.5 h-5 w-5',
                  state.mode === m ? 'text-brand-600' : 'text-ink-faint',
                )}
              />
              <span>
                <span className="block font-semibold text-ink">{title}</span>
                <span className="block text-sm text-ink-muted">{hint}</span>
              </span>
            </button>
          ))}
        </div>

        <Card className="p-5">
          <p className="mb-2 text-sm font-medium text-ink">{t('exams.access.tags')}</p>
          <div className="flex flex-wrap gap-2">
            {tags.data?.map((tg) => {
              const on = state.tagIds.includes(tg.id);
              return (
                <button
                  key={tg.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  data-testid="access-tag"
                  onClick={() =>
                    setState((s) => ({
                      ...s,
                      tagIds: on ? s.tagIds.filter((x) => x !== tg.id) : [...s.tagIds, tg.id],
                    }))
                  }
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed',
                    on
                      ? 'border-brand-500 bg-brand-50 text-brand-700'
                      : 'border-line text-ink-muted hover:border-brand-200',
                  )}
                >
                  <bdi dir="auto">{tg.name}</bdi>{' '}
                  <span className="tabular text-xs text-ink-faint">{tg.userCount}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="p-5">
          <p className="mb-2 text-sm font-medium text-ink">{t('exams.access.people')}</p>
          <div className="mb-3 flex flex-wrap gap-2">
            {state.people.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 rounded-full bg-surface-sunken px-3 py-1 text-sm"
              >
                <Bdi>
                  {p.firstName} {p.lastName}
                </Bdi>
                <span className="font-mono text-xs text-ink-faint">{p.username}</span>
                {!disabled ? (
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() =>
                      setState((s) => ({ ...s, people: s.people.filter((x) => x.id !== p.id) }))
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </span>
            ))}
          </div>
          {!disabled ? (
            <>
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('exams.access.searchPeople')}
                aria-label={t('exams.access.searchPeople')}
              />
              {people.data?.items.length ? (
                <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                  {people.data.items
                    .filter((u) => !state.people.some((p) => p.id === u.id))
                    .map((u) => (
                      <li key={u.id}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-muted"
                          onClick={() => {
                            setState((s) => ({ ...s, people: [...s.people, u] }));
                            setQ('');
                          }}
                        >
                          <Bdi>
                            {u.firstName} {u.lastName}
                          </Bdi>
                          <span className="font-mono text-xs text-ink-faint">{u.username}</span>
                          {u.homeRegion === 'INTL' ? <Badge tone="accent">INTL</Badge> : null}
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </Card>

        {dirty && !disabled ? (
          <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 rounded-xl border border-line bg-surface/95 px-4 py-3 shadow-card backdrop-blur">
            <span className="mr-auto text-sm text-ink-muted">{t('exams.unsaved')}</span>
            <Button variant="secondary" onClick={() => setState(init())}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={save.isPending}
              onClick={() => save.mutate()}
              data-testid="save-access"
            >
              {t('common.save')}
            </Button>
          </div>
        ) : null}
      </div>

      {isSuper ? (
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5" data-testid="access-preview">
            <div className="flex items-center gap-2 text-brand-700">
              <Users className="h-5 w-5" />
              <p className="tabular text-lg font-semibold">
                {t('exams.access.preview', { n: formatNumber(preview.data?.eligible ?? 0) })}
              </p>
            </div>
            <p className="tabular mt-1 text-sm text-ink-muted">
              {t('exams.access.byRegion', {
                ir: formatNumber(preview.data?.byRegion.IR ?? 0),
                intl: formatNumber(preview.data?.byRegion.INTL ?? 0),
              })}
            </p>
            {exam.kind === 'MAKEUP' ? (
              <p className="mt-2 text-xs text-ink-muted">{t('exams.access.makeupNote')}</p>
            ) : null}
            <ul className="mt-3 space-y-1 text-sm">
              {preview.data?.sample.map((u) => (
                <li key={u.id} className="flex items-center gap-2">
                  <Bdi className="truncate">
                    {u.firstName} {u.lastName}
                  </Bdi>
                  {u.homeRegion === 'INTL' ? <Badge tone="accent">INTL</Badge> : null}
                </li>
              ))}
              {preview.data && preview.data.eligible > preview.data.sample.length ? (
                <li className="text-ink-faint">
                  … +{formatNumber(preview.data.eligible - preview.data.sample.length)}
                </li>
              ) : null}
            </ul>
          </Card>
        </aside>
      ) : null}
    </div>
  );
}
