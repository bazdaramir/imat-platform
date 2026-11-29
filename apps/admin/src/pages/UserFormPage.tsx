import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, LogOut, Power, PowerOff, ShieldOff, Trash2 } from 'lucide-react';
import {
  formatDateTime,
  PASSWORD_MIN_LENGTH,
  STAFF_PASSWORD_MIN_LENGTH,
  type Region,
  type Role,
  type UserDto,
} from '@imat/shared';
import {
  api,
  ApiError,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmModal,
  Field,
  fullName,
  isolate,
  Input,
  Modal,
  PageHeader,
  SecretReveal,
  Select,
  Spinner,
  t,
  Textarea,
  useDocumentTitle,
  useMe,
  usePublicConfig,
  useToast,
  type MessageKey,
} from '@imat/ui';
import { useTags } from './UsersPage';
import { UserResultsCard } from './UserResults';

type Scope = 'candidates' | 'admins';

interface FormState {
  firstName: string;
  lastName: string;
  phone: string;
  username: string;
  role: Role;
  homeRegion: Region;
  tagIds: string[];
  /** '' = none */
  universityId: string;
  telegramUsername: string;
  notes: string;
  password: string;
  generatePassword: boolean;
  mustChangePassword: boolean;
}

const empty = (scope: Scope): FormState => ({
  firstName: '',
  lastName: '',
  phone: '',
  username: '',
  role: scope === 'admins' ? 'QUESTION_DESIGNER' : 'CANDIDATE',
  homeRegion: 'IR',
  tagIds: [],
  universityId: '',
  telegramUsername: '',
  notes: '',
  password: '',
  generatePassword: true,
  mustChangePassword: scope === 'admins',
});

/** Self-registration data (Super Admin only): the national ID is masked until someone asks to see it (audited). */
function IdentityCard({ u }: { u: UserDto }) {
  const [shown, setShown] = useState<string | null>(null);
  const reveal = useMutation<{ nationalId: string | null }, ApiError>({
    mutationFn: () => api(`/admin/users/${u.id}/national-id`, { method: 'POST' }),
    onSuccess: (r) => setShown(r.nationalId),
  });
  return (
    <Card className="mb-4 grid gap-3 p-5 sm:grid-cols-3" data-testid="identity-card">
      <div>
        <p className="text-xs uppercase tracking-wide text-ink-faint">{t('users.nationalId')}</p>
        <p className="tabular font-medium" dir="ltr" data-testid="national-id-value">
          {shown ?? u.nationalIdMasked ?? '–'}
        </p>
        {u.nationalIdMasked && shown === null ? (
          <Button
            size="sm"
            variant="ghost"
            loading={reveal.isPending}
            onClick={() => reveal.mutate()}
            data-testid="reveal-national-id"
          >
            {t('users.nationalIdReveal')}
          </Button>
        ) : null}
        <p className="text-xs text-ink-faint">{t('users.nationalIdNote')}</p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide text-ink-faint">{t('reg.university')}</p>
        <p>{u.university ?? '–'}</p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide text-ink-faint">{t('reg.email')}</p>
        <p dir="ltr">{u.email ?? '–'}</p>
      </div>
    </Card>
  );
}

export function UserFormPage({ scope }: { scope: Scope }) {
  const { id } = useParams();
  const isNew = !id;
  const base = scope === 'admins' ? '/admins' : '/users';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const cfg = usePublicConfig();
  const tz = cfg.data?.defaultTimeZone ?? 'Asia/Tehran';
  const tags = useTags();
  const universities = useQuery({
    queryKey: ['universities'],
    queryFn: () => api<{ id: string; name: string }[]>('/admin/universities'),
    enabled: scope === 'candidates',
  });
  useDocumentTitle(
    isNew ? (scope === 'admins' ? t('users.newAdmin') : t('users.new')) : t('users.edit'),
    t('app.adminDocTitle'),
  );

  const user = useQuery({
    queryKey: ['user', id],
    queryFn: () => api<UserDto>(`/admin/users/${id}`),
    enabled: !isNew,
  });
  const [form, setForm] = useState<FormState>(empty(scope));
  const [secret, setSecret] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'deactivate' | 'reset' | 'delete'>(null);
  const [chosenPassword, setChosenPassword] = useState('');

  useEffect(() => {
    if (user.data) {
      const u = user.data;
      setForm((f) => ({
        ...f,
        firstName: u.firstName,
        lastName: u.lastName,
        phone: u.phone ?? '',
        username: u.username,
        role: u.role,
        homeRegion: u.homeRegion,
        tagIds: u.tags.map((x) => x.id),
        universityId: u.universityId ?? '',
        telegramUsername: u.telegramUsername ?? '',
        notes: u.notes ?? '',
        mustChangePassword: u.mustChangePassword,
      }));
    }
  }, [user.data]);

  const up = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['users'] });
    void qc.invalidateQueries({ queryKey: ['tags'] });
    void qc.invalidateQueries({ queryKey: ['user', id] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const save = useMutation<{ user: UserDto; generatedPassword?: string } | UserDto, ApiError>({
    mutationFn: () => {
      const common = {
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone || null,
        username: form.username,
        role: form.role,
        homeRegion: form.homeRegion,
        tagIds: form.tagIds,
        notes: form.notes || null,
        universityId: form.universityId || null,
        telegramUsername: form.telegramUsername.trim() || null,
        mustChangePassword: form.mustChangePassword,
      };
      return isNew
        ? api('/admin/users', {
            method: 'POST',
            body: {
              ...common,
              ...(form.generatePassword ? { generatePassword: true } : { password: form.password }),
            },
          })
        : api(`/admin/users/${id}`, { method: 'PATCH', body: common });
    },
    onSuccess: (res) => {
      invalidate();
      if (isNew) {
        const r = res as { user: UserDto; generatedPassword?: string };
        toast.success(t('users.created.toast'));
        if (r.generatedPassword) {
          setSecret(r.generatedPassword);
          navigate(`${base}/${r.user.id}`, { replace: true });
        } else navigate(base);
      } else toast.success(t('users.saved.toast'));
    },
  });

  const action = useMutation<
    unknown,
    ApiError,
    'deactivate' | 'reactivate' | 'reset-password' | 'revoke-sessions' | 'reset-mfa'
  >({
    mutationFn: (a) =>
      api(`/admin/users/${id}/${a}`, {
        method: 'POST',
        body:
          a === 'reset-password' ? (chosenPassword ? { password: chosenPassword } : {}) : undefined,
      }),
    onSuccess: (res, a) => {
      invalidate();
      setConfirm(null);
      if (a === 'reset-password') {
        setSecret((res as { password: string }).password);
        setChosenPassword('');
      } else if (a === 'revoke-sessions')
        toast.success(t('users.sessionsRevoked', { count: (res as { revoked: number }).revoked }));
      else if (a === 'reset-mfa') toast.success(t('mfa.resetDone'));
      else toast.success(t('users.saved.toast'));
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(e.message);
    },
  });

  const remove = useMutation<unknown, ApiError>({
    mutationFn: () => api(`/admin/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate();
      setConfirm(null);
      toast.success(t('users.deleted.toast'));
      navigate(base);
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(e.message);
    },
  });

  const err = (f: string) => save.error?.fieldError(f);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  if (!isNew && user.isLoading) return <Spinner />;
  if (!isNew && user.error) return <p className="text-danger-ink">{user.error.message}</p>;
  const u = user.data;
  const self = u?.id === me.data?.user.id;
  const isCandidate = form.role === 'CANDIDATE';

  return (
    <>
      <Link
        to={base}
        className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" /> {t('common.back')}
      </Link>
      <PageHeader
        title={
          isNew ? (
            scope === 'admins' ? (
              t('users.newAdmin')
            ) : (
              t('users.new')
            )
          ) : (
            <bdi dir="auto">{fullName(form)}</bdi>
          )
        }
        description={
          u ? (
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={u.status === 'ACTIVE' ? 'success' : 'neutral'}>
                {t(`status.${u.status}` as MessageKey)}
              </Badge>
              <span className="font-mono text-xs">{u.username}</span>
              <span className="tabular text-xs">
                {t('users.lastLogin')}:{' '}
                {u.lastLoginAt ? formatDateTime(u.lastLoginAt, tz) : t('common.never')}
              </span>
            </span>
          ) : undefined
        }
        actions={
          u ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={<KeyRound className="h-4 w-4" />}
                onClick={() => setConfirm('reset')}
              >
                {t('users.resetPassword')}
              </Button>
              {u.role !== 'CANDIDATE' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<ShieldOff className="h-4 w-4" />}
                  loading={action.isPending && action.variables === 'reset-mfa'}
                  onClick={() => action.mutate('reset-mfa')}
                  data-testid="reset-mfa"
                >
                  {t('mfa.reset')}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                icon={<LogOut className="h-4 w-4" />}
                loading={action.isPending && action.variables === 'revoke-sessions'}
                onClick={() => action.mutate('revoke-sessions')}
              >
                {t('users.revokeSessions')}
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={self}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={() => setConfirm('delete')}
                data-testid="delete-user"
              >
                {t('users.delete')}
              </Button>
              {u.status === 'ACTIVE' ? (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={self}
                  icon={<PowerOff className="h-4 w-4" />}
                  onClick={() => setConfirm('deactivate')}
                >
                  {t('users.deactivate')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  icon={<Power className="h-4 w-4" />}
                  loading={action.isPending && action.variables === 'reactivate'}
                  onClick={() => action.mutate('reactivate')}
                >
                  {t('users.reactivate')}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {u && (u.nationalIdMasked || u.university || u.email) ? <IdentityCard u={u} /> : null}
      <form onSubmit={submit} noValidate>
        <Card className="grid gap-5 p-6 md:grid-cols-2">
          <Field label={t('users.firstName')} error={err('firstName')}>
            {(fid) => (
              <Input
                id={fid}
                value={form.firstName}
                onChange={(e) => up('firstName', e.target.value)}
                invalid={!!err('firstName')}
              />
            )}
          </Field>
          <Field label={t('users.lastName')} error={err('lastName')}>
            {(fid) => (
              <Input
                id={fid}
                value={form.lastName}
                onChange={(e) => up('lastName', e.target.value)}
                invalid={!!err('lastName')}
              />
            )}
          </Field>
          <Field label={t('users.username')} error={err('username')}>
            {(fid) => (
              <Input
                id={fid}
                value={form.username}
                onChange={(e) => up('username', e.target.value)}
                autoCapitalize="none"
                spellCheck={false}
                dir="ltr"
                invalid={!!err('username')}
              />
            )}
          </Field>
          <Field
            label={t('users.phone')}
            hint={t('users.phoneHint')}
            error={err('phone')}
            optional={!isCandidate}
          >
            {(fid) => (
              <Input
                id={fid}
                type="tel"
                dir="ltr"
                value={form.phone}
                onChange={(e) => up('phone', e.target.value)}
                invalid={!!err('phone')}
              />
            )}
          </Field>

          {scope === 'admins' ? (
            <Field label={t('users.role')}>
              {(fid) => (
                <Select
                  id={fid}
                  value={form.role}
                  disabled={self}
                  onChange={(e) => up('role', e.target.value as Role)}
                >
                  <option value="SUPER_ADMIN">{t('role.SUPER_ADMIN')}</option>
                  <option value="QUESTION_DESIGNER">{t('role.QUESTION_DESIGNER')}</option>
                </Select>
              )}
            </Field>
          ) : (
            <Field label={t('users.homeRegion')} hint={t('users.regionHint')}>
              {(fid) => (
                <Select
                  id={fid}
                  value={form.homeRegion}
                  onChange={(e) => up('homeRegion', e.target.value as Region)}
                >
                  <option value="IR">{t('region.IR')}</option>
                  <option value="INTL">{t('region.INTL')}</option>
                </Select>
              )}
            </Field>
          )}

          {isNew ? (
            <div className="space-y-3">
              <Checkbox
                label={t('users.generatePassword')}
                checked={form.generatePassword}
                onChange={(e) => up('generatePassword', e.target.checked)}
              />
              {!form.generatePassword ? (
                <Field
                  label={t('users.password')}
                  hint={t('auth.passwordMin', {
                    min:
                      form.role === 'CANDIDATE' ? PASSWORD_MIN_LENGTH : STAFF_PASSWORD_MIN_LENGTH,
                  })}
                  error={err('password')}
                >
                  {(fid) => (
                    <Input
                      id={fid}
                      type="text"
                      dir="ltr"
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => up('password', e.target.value)}
                      invalid={!!err('password')}
                    />
                  )}
                </Field>
              ) : null}
            </div>
          ) : null}

          <div className="md:col-span-2">
            <Checkbox
              label={t('users.mustChange')}
              checked={form.mustChangePassword}
              onChange={(e) => up('mustChangePassword', e.target.checked)}
            />
          </div>

          {scope === 'candidates' ? (
            <Field label={t('users.telegram')} error={err('telegramUsername')} optional>
              {(fid) => (
                <Input
                  id={fid}
                  dir="ltr"
                  placeholder="@username"
                  value={form.telegramUsername}
                  onChange={(e) => up('telegramUsername', e.target.value)}
                  data-testid="user-telegram"
                />
              )}
            </Field>
          ) : null}

          {scope === 'candidates' ? (
            <Field label={t('reg.university')} optional className="md:col-span-2">
              {(fid) => (
                <Select
                  id={fid}
                  value={form.universityId}
                  onChange={(e) => up('universityId', e.target.value)}
                  data-testid="user-university"
                >
                  <option value="">–</option>
                  {universities.data?.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}

          {scope === 'candidates' ? (
            <div className="md:col-span-2">
              <p className="mb-2 text-sm font-medium text-ink">{t('users.tags')}</p>
              <div className="flex flex-wrap gap-2">
                {tags.data?.length ? (
                  tags.data.map((tg) => {
                    const on = form.tagIds.includes(tg.id);
                    return (
                      <button
                        type="button"
                        key={tg.id}
                        aria-pressed={on}
                        onClick={() =>
                          up(
                            'tagIds',
                            on ? form.tagIds.filter((x) => x !== tg.id) : [...form.tagIds, tg.id],
                          )
                        }
                        className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                          on
                            ? 'border-brand-500 bg-brand-50 text-brand-ink'
                            : 'border-line text-ink-muted hover:border-brand-200'
                        }`}
                      >
                        <bdi dir="auto">{tg.name}</bdi>
                      </button>
                    );
                  })
                ) : (
                  <Link to="/tags" className="text-sm text-brand-ink">
                    {t('tags.new')}
                  </Link>
                )}
              </div>
            </div>
          ) : null}

          <Field label={t('users.notes')} optional className="md:col-span-2">
            {(fid) => (
              <Textarea id={fid} value={form.notes} onChange={(e) => up('notes', e.target.value)} />
            )}
          </Field>

          {save.error && save.error.issues.length === 0 ? (
            <p
              role="alert"
              className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink md:col-span-2"
            >
              {save.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 md:col-span-2">
            <Button variant="secondary" onClick={() => navigate(base)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {isNew ? t('common.create') : t('common.save')}
            </Button>
          </div>
        </Card>
      </form>

      {u && u.role === 'CANDIDATE' ? <UserResultsCard userId={u.id} /> : null}

      <Modal
        open={secret !== null}
        onClose={() => setSecret(null)}
        title={t('users.password')}
        size="sm"
        footer={<Button onClick={() => setSecret(null)}>{t('common.close')}</Button>}
      >
        {secret ? <SecretReveal value={secret} note={t('users.passwordOnce')} /> : null}
      </Modal>
      <ConfirmModal
        open={confirm === 'deactivate'}
        title={t('users.deactivate')}
        body={t('users.deactivateConfirm', { name: isolate(fullName(form)) })}
        confirmLabel={t('users.deactivate')}
        danger
        loading={action.isPending}
        onConfirm={() => action.mutate('deactivate')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmModal
        open={confirm === 'reset'}
        title={t('users.resetPassword')}
        body={
          <div className="space-y-3">
            <p>{t('users.resetConfirm', { name: isolate(fullName(form)) })}</p>
            <Field label={t('users.newPassword')} optional>
              {(fid) => (
                <Input
                  id={fid}
                  type="text"
                  autoComplete="off"
                  value={chosenPassword}
                  onChange={(e) => setChosenPassword(e.target.value)}
                  data-testid="chosen-password"
                />
              )}
            </Field>
          </div>
        }
        confirmLabel={t('users.resetPassword')}
        loading={action.isPending}
        onConfirm={() => action.mutate('reset-password')}
        onClose={() => {
          setConfirm(null);
          setChosenPassword('');
        }}
      />
      <ConfirmModal
        open={confirm === 'delete'}
        title={t('users.delete')}
        body={t('users.deleteConfirm', { name: isolate(fullName(form)) })}
        confirmLabel={t('users.delete')}
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
