import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import { api, ApiError } from './api';
import { AuthShell, ME_KEY, useLogout, useMe } from './auth';
import { t } from './i18n';
import { Button, Field, Input } from './components/primitives';
import { CopyButton } from './components/CopyButton';

interface SetupDto {
  secret: string;
  otpauthUrl: string;
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger-ink">
      {children}
    </p>
  );
}

/** The one-time recovery codes: shown once, to be saved somewhere safe. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone?: () => void }) {
  const text = codes.join('\n');
  const download = () => {
    const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3" data-testid="recovery-codes">
      <p className="text-sm text-ink-muted">{t('mfa.recoveryIntro')}</p>
      <ul
        className="grid grid-cols-2 gap-2 rounded-lg bg-surface-sunken p-3 font-mono text-sm"
        dir="ltr"
      >
        {codes.map((c) => (
          <li key={c} data-testid="recovery-code">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton value={text} />
        <Button
          variant="secondary"
          size="sm"
          onClick={download}
          icon={<Download className="h-4 w-4" />}
        >
          {t('mfa.download')}
        </Button>
      </div>
      {onDone ? (
        <Button className="w-full" onClick={onDone} data-testid="mfa-done">
          {t('mfa.savedThem')}
        </Button>
      ) : null}
    </div>
  );
}

/** Step by step: scan the QR code (or type the key), confirm with the first code, then keep the recovery codes. */
export function MfaSetup({ onEnabled }: { onEnabled?: () => void }) {
  const qc = useQueryClient();
  const [setup, setSetup] = useState<SetupDto | null>(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const start = useMutation<SetupDto, ApiError>({
    mutationFn: () => api<SetupDto>('/auth/mfa/setup', { method: 'POST' }),
    onSuccess: setSetup,
  });
  const enable = useMutation<{ recoveryCodes: string[] }, ApiError>({
    mutationFn: () => api('/auth/mfa/enable', { method: 'POST', body: { code } }),
    onSuccess: (r) => {
      setCodes(r.recoveryCodes);
      setSetup(null);
      setCode('');
    },
  });
  useEffect(() => {
    if (!setup) return;
    let live = true;
    QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 220 })
      .then((u) => live && setQr(u))
      .catch(() => live && setQr(''));
    return () => {
      live = false;
    };
  }, [setup]);

  const finish = () => {
    void qc.invalidateQueries({ queryKey: ME_KEY });
    onEnabled?.();
  };

  if (codes) return <RecoveryCodes codes={codes} onDone={finish} />;
  if (!setup) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">{t('mfa.intro')}</p>
        {start.error ? <Alert>{start.error.message}</Alert> : null}
        <Button
          className="w-full"
          loading={start.isPending}
          onClick={() => start.mutate()}
          icon={<ShieldCheck className="h-4 w-4" />}
          data-testid="mfa-start"
        >
          {t('mfa.start')}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        enable.mutate();
      }}
    >
      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
        <li>{t('mfa.step1')}</li>
        <li>{t('mfa.step2')}</li>
      </ol>
      <div className="flex flex-col items-center gap-2">
        {qr ? (
          <img
            src={qr}
            alt={t('mfa.qrAlt')}
            width={220}
            height={220}
            className="rounded-lg bg-white p-1"
          />
        ) : null}
        <code
          dir="ltr"
          className="break-all rounded bg-surface-sunken px-2 py-1 text-xs"
          data-testid="mfa-secret"
        >
          {setup.secret}
        </code>
        <CopyButton value={setup.secret} label={t('mfa.copyKey')} />
      </div>
      <Field label={t('mfa.code')} error={enable.error?.message}>
        {(id) => (
          <Input
            id={id}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            data-testid="mfa-code"
          />
        )}
      </Field>
      <Button
        type="submit"
        className="w-full"
        loading={enable.isPending}
        disabled={code.replace(/\s/g, '').length !== 6}
        data-testid="mfa-enable"
      >
        {t('mfa.turnOn')}
      </Button>
    </form>
  );
}

/** Settings card: status, new recovery codes, and (where the policy allows) turning it off. */
export function MfaCard() {
  const me = useMe();
  const qc = useQueryClient();
  const mfa = me.data?.mfa;
  const [mode, setMode] = useState<'idle' | 'recovery' | 'disable'>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ME_KEY });
  const regen = useMutation<{ recoveryCodes: string[] }, ApiError>({
    mutationFn: () => api('/auth/mfa/recovery-codes', { method: 'POST', body: { password, code } }),
    onSuccess: (r) => {
      setCodes(r.recoveryCodes);
      setMode('idle');
      setPassword('');
      setCode('');
      void refresh();
    },
  });
  const disable = useMutation<unknown, ApiError>({
    mutationFn: () => api('/auth/mfa/disable', { method: 'POST', body: { password, code } }),
    onSuccess: () => {
      setMode('idle');
      setPassword('');
      setCode('');
      void refresh();
    },
  });
  if (!mfa) return null;
  const active = mode === 'recovery' ? regen : disable;
  return (
    <div className="space-y-3" data-testid="mfa-card">
      <div className="flex items-center gap-2">
        <ShieldCheck
          className={mfa.enabled ? 'h-5 w-5 text-success-ink' : 'h-5 w-5 text-warning-ink'}
        />
        <h3 className="text-sm font-semibold text-ink">{t('mfa.title')}</h3>
        <span
          className={mfa.enabled ? 'text-sm text-success-ink' : 'text-sm text-warning-ink'}
          data-testid="mfa-state"
        >
          {mfa.enabled ? t('mfa.on') : t('mfa.off')}
        </span>
      </div>
      {!mfa.enabled ? <MfaSetup /> : null}
      {mfa.enabled && !codes && mode === 'idle' ? (
        <div className="space-y-2">
          <p className="text-sm text-ink-muted">
            {t('mfa.recoveryLeft', { count: mfa.recoveryCodesLeft })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMode('recovery')}
              data-testid="mfa-regen"
            >
              {t('mfa.newCodes')}
            </Button>
            {!mfa.enforced ? (
              <Button variant="secondary" size="sm" onClick={() => setMode('disable')}>
                {t('mfa.turnOff')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {codes ? <RecoveryCodes codes={codes} onDone={() => setCodes(null)} /> : null}
      {mode !== 'idle' ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            active.mutate();
          }}
        >
          <Field label={t('auth.password')}>
            {(id) => (
              <Input
                id={id}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <Field label={t('mfa.code')} error={active.error?.message}>
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>
          <div className="flex gap-2">
            <Button
              type="submit"
              loading={active.isPending}
              disabled={!password || code.length < 6}
            >
              {t('common.confirm')}
            </Button>
            <Button variant="ghost" onClick={() => setMode('idle')}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/**
 * Where staff land when the policy requires two-step sign-in and they have not set it up: nothing else in the
 * panel opens until this is done.
 */
export function MfaSetupPage({ brand }: { brand: ReactNode }) {
  const me = useMe();
  const logout = useLogout();
  if (me.data?.mfa?.enabled) {
    return <Navigate to="/" replace />;
  }
  return (
    <AuthShell>
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-4">{brand}</div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">{t('mfa.requiredTitle')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{t('mfa.requiredSub')}</p>
      </div>
      <div className="card p-6">
        <MfaSetup onEnabled={() => window.location.assign('/admin/')} />
      </div>
      <div className="mt-4 text-center">
        <Button variant="ghost" size="sm" onClick={() => logout.mutate()}>
          {t('common.signOut')}
        </Button>
      </div>
    </AuthShell>
  );
}
