import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, LogIn } from 'lucide-react';
import {
  ADMIN_BASE_PATH,
  homePathForRole,
  PASSWORD_MIN_LENGTH,
  type MeDto,
  type Role,
} from '@imat/shared';
import { api, ApiError } from './api';
import { t } from './i18n';
import { Button, Field, Input, Spinner } from './components/primitives';
import { ThemeToggle } from './theme/theme';
import { LangSwitch } from './components/LangSwitch';
import { MascotSlot } from './components/MascotSlot';
import { useToast } from './components/Toast';

export const ME_KEY = ['me'] as const;

export function useMe() {
  return useQuery<MeDto, ApiError>({
    queryKey: ME_KEY,
    queryFn: () => api<MeDto>('/auth/me'),
    retry: false,
    // A 401 means "signed out": mounting another observer (landing page, gate) must not restart the request.
    retryOnMount: false,
    staleTime: 60_000,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      qc.clear();
      // Back to the public front page (the admin section is a separate bundle, so a full load).
      window.location.assign('/');
    },
  });
}

function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner />
    </div>
  );
}

/** Full page navigation to the other section of the same site (separate SPA bundle). */
export function ExternalRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return <FullPageSpinner />;
}

/** Only same-site paths may be used as a post-login destination (no open redirect). */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  return next;
}

const isAdminPath = (p: string) => p === '/admin' || p.startsWith(ADMIN_BASE_PATH);

/**
 * Gate for every authenticated route: session → right section for the role → forced password
 * change → content. Users of the other section are sent to their own home (same domain).
 */
export function RequireSession({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const me = useMe();
  const loc = useLocation();
  if (me.isLoading) return <FullPageSpinner />;
  if (me.error || !me.data) {
    return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  }
  if (roles && !roles.includes(me.data.user.role)) {
    return <ExternalRedirect to={homePathForRole(me.data.user.role)} />;
  }
  if (me.data.user.mustChangePassword && loc.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  // Staff must set up two-step sign-in before anything else in the panel opens.
  if (me.data.mfa?.setupRequired && loc.pathname !== '/security-setup') {
    return <Navigate to="/security-setup" replace />;
  }
  return <>{children}</>;
}

export function AuthShell({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-gradient-to-b from-brand-50 via-surface-muted to-surface-muted">
      <div className="absolute right-3 top-3 flex items-center gap-2">
        <LangSwitch />
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">{children}</div>
      </main>
      {aside ? <footer className="pb-8 text-center text-sm text-ink-muted">{aside}</footer> : null}
    </div>
  );
}

/** The full-page destination already being loaded (reset by the page load itself). */
let leavingFor: string | null = null;

/**
 * After sign-in (or when already signed in) take the user to their own section: candidates → `/`,
 * staff → `/admin/`. A `next` destination is honoured only inside that section.
 */
export function useGoToSection() {
  const navigate = useNavigate();
  const loc = useLocation();
  return (m: MeDto) => {
    const home = homePathForRole(m.user.role, m.user.mustChangePassword);
    const staff = m.user.role !== 'CANDIDATE';
    const next =
      safeNextPath(new URLSearchParams(loc.search).get('next')) ??
      safeNextPath((loc.state as { from?: string } | null)?.from);
    const target =
      !m.user.mustChangePassword && next && next !== '/login' && isAdminPath(next) === staff
        ? next
        : home;
    if (isAdminPath(target)) {
      // The sign-in answer and the "already signed in" check both end up here: a second full-page navigation would
      // cancel the first one while it is loading.
      if (leavingFor === target) return;
      leavingFor = target;
      window.location.assign(target);
    } else navigate(target, { replace: true });
  };
}

type Audience = 'candidate' | 'admin';

/** Which entrance is shown first: `?as=admin`, or a destination inside the admin section, else the candidate one. */
function initialAudience(search: string): Audience {
  const q = new URLSearchParams(search);
  if (q.get('as') === 'admin') return 'admin';
  if (q.get('as') === 'candidate') return 'candidate';
  return isAdminPath(safeNextPath(q.get('next')) ?? '') ? 'admin' : 'candidate';
}

/**
 * The sign-in form shared by the sign-in page and the front page: ONE form with two entrances, so candidates and
 * the exam team never mix. The chosen entrance is sent to the server, which refuses an account of the other kind
 * with a clear message. `candidateExtra` (e.g. "Create an account") is shown on the candidate entrance only.
 */
export function SignInForm({
  autoFocus = false,
  className,
  candidateExtra,
}: {
  autoFocus?: boolean;
  className?: string;
  candidateExtra?: ReactNode;
}) {
  const qc = useQueryClient();
  const go = useGoToSection();
  const loc = useLocation();
  const [audience, setAudience] = useState<Audience>(() => initialAudience(loc.search));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Staff with two-step sign-in: the server answers MFA_REQUIRED after the right password, then the code is asked for.
  const [totpCode, setTotpCode] = useState('');
  const [askCode, setAskCode] = useState(false);
  const login = useMutation<MeDto, ApiError>({
    mutationFn: () =>
      api<MeDto>('/auth/login', {
        method: 'POST',
        body: { username, password, app: audience, ...(askCode ? { totpCode } : {}) },
      }),
    onError: (e) => {
      if (e.code === 'MFA_REQUIRED') setAskCode(true);
    },
    onSuccess: (m) => {
      qc.setQueryData(ME_KEY, { user: m.user, region: m.region, mfa: m.mfa });
      go(m);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };
  const pick = (a: Audience) => {
    setAudience(a);
    setAskCode(false);
    setTotpCode('');
    login.reset();
  };
  const tabs: { id: Audience; label: string }[] = [
    { id: 'candidate', label: t('auth.audience.candidate') },
    { id: 'admin', label: t('auth.audience.admin') },
  ];
  return (
    <form
      onSubmit={submit}
      className={className ?? 'space-y-4'}
      noValidate
      data-testid="sign-in-form"
      data-audience={audience}
    >
      <div
        role="tablist"
        aria-label={t('auth.audience.label')}
        className="grid grid-cols-2 gap-1 rounded-xl bg-surface-sunken p-1"
      >
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={audience === x.id}
            data-testid={`audience-${x.id}`}
            onClick={() => pick(x.id)}
            className={
              audience === x.id
                ? 'rounded-lg bg-surface px-3 py-2 text-sm font-semibold text-ink shadow-sm'
                : 'rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink'
            }
          >
            {x.label}
          </button>
        ))}
      </div>
      <p
        key={audience}
        className="animate-fade-in text-sm text-ink-muted"
        data-testid="audience-hint"
      >
        {audience === 'admin' ? t('auth.audience.adminHint') : t('auth.audience.candidateHint')}
      </p>
      <Field label={t('auth.username')}>
        {(id) => (
          <Input
            id={id}
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoFocus={autoFocus}
          />
        )}
      </Field>
      <Field label={t('auth.password')}>
        {(id) => (
          <Input
            id={id}
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        )}
      </Field>
      {askCode ? (
        <Field label={t('mfa.code')} hint={t('mfa.codeHint')}>
          {(id) => (
            <Input
              id={id}
              name="totp"
              inputMode="text"
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              dir="ltr"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              autoFocus
              required
              data-testid="login-totp"
            />
          )}
        </Field>
      ) : null}
      {login.error && login.error.code !== 'MFA_REQUIRED' ? (
        <p
          role="alert"
          className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink"
          data-testid="login-error"
        >
          {login.error.message}
        </p>
      ) : null}
      <Button
        type="submit"
        className="w-full"
        size="lg"
        loading={login.isPending}
        disabled={!username || !password || (askCode && totpCode.trim().length < 6)}
        icon={<LogIn className="h-4 w-4" />}
      >
        {login.isPending ? t('auth.signingIn') : t('auth.signIn')}
      </Button>
      {audience === 'candidate' && candidateExtra ? (
        <div className="text-center text-sm text-ink-muted">{candidateExtra}</div>
      ) : null}
    </form>
  );
}

/** The sign-in page (`/login`, also the target of every "please sign in" redirect). */
export function LoginPage({
  brand,
  heading,
  sub,
  footer,
  candidateExtra,
}: {
  brand: ReactNode;
  heading: string;
  sub: string;
  footer?: ReactNode;
  candidateExtra?: ReactNode;
}) {
  const go = useGoToSection();
  const me = useMe();
  // Already signed in → straight to the right section.
  useEffect(() => {
    if (me.data) go(me.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.data]);
  return (
    <AuthShell aside={footer}>
      <div className="hero-in mb-6 flex flex-col items-center text-center">
        <MascotSlot slot="login" className="mb-4 h-28 w-auto" />
        <div className="mb-4">{brand}</div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">{heading}</h1>
        <p className="mt-1 text-sm text-ink-muted">{sub}</p>
      </div>
      <div className="scale-in card p-6" style={{ ['--d' as string]: '150ms' }}>
        <SignInForm autoFocus candidateExtra={candidateExtra} />
      </div>
    </AuthShell>
  );
}

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const mismatch = confirm.length > 0 && next !== confirm;
  const m = useMutation<MeDto, ApiError>({
    mutationFn: () =>
      api<MeDto>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: next },
      }),
    onSuccess: (me) => {
      qc.setQueryData(ME_KEY, me);
      toast.success(t('auth.passwordChanged'));
      setCurrent('');
      setNext('');
      setConfirm('');
      onDone?.();
    },
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!mismatch) m.mutate();
      }}
    >
      <Field label={t('auth.currentPassword')}>
        {(id) => (
          <Input
            id={id}
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t('auth.newPassword')}
        hint={t('auth.passwordMin', { min: PASSWORD_MIN_LENGTH })}
        error={m.error?.fieldError('newPassword')}
      >
        {(id) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t('auth.confirmPassword')}
        error={mismatch ? t('auth.passwordMismatch') : undefined}
      >
        {(id) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={confirm}
            invalid={mismatch}
            onChange={(e) => setConfirm(e.target.value)}
          />
        )}
      </Field>
      {m.error && !m.error.fieldError('newPassword') ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink">
          {m.error.message}
        </p>
      ) : null}
      <Button
        type="submit"
        className="w-full"
        loading={m.isPending}
        disabled={!current || next.length < PASSWORD_MIN_LENGTH || next !== confirm}
        icon={<KeyRound className="h-4 w-4" />}
      >
        {t('auth.changePassword')}
      </Button>
    </form>
  );
}

export function ForcedPasswordChangePage({ brand }: { brand: ReactNode }) {
  const navigate = useNavigate();
  const me = useMe();
  const logout = useLogout();
  if (me.data && !me.data.user.mustChangePassword) return <Navigate to="/" replace />;
  return (
    <AuthShell>
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-4">{brand}</div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          {t('auth.changePassword')}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">{t('auth.changePasswordRequired')}</p>
      </div>
      <div className="card p-6">
        <ChangePasswordForm onDone={() => navigate('/', { replace: true })} />
      </div>
      <div className="mt-4 text-center">
        <Button variant="ghost" size="sm" onClick={() => logout.mutate()}>
          {t('common.signOut')}
        </Button>
      </div>
    </AuthShell>
  );
}
