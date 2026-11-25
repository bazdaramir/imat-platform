import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  api,
  Card,
  ChangePasswordForm,
  MfaCard,
  PageHeader,
  t,
  useDocumentTitle,
  useMe,
  usePublicConfig,
  UserName,
  type MessageKey,
} from '@imat/ui';

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="w-48 shrink-0 text-sm text-ink-muted">{label}</dt>
      <dd className="text-sm text-ink">{value}</dd>
    </div>
  );
}

function EasterEggsCard() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['ui-settings'],
    queryFn: () => api<{ easterEggsEnabled: boolean }>('/admin/settings/ui'),
  });
  const save = useMutation({
    mutationFn: (v: boolean) =>
      api('/admin/settings/ui', { method: 'PUT', body: { easterEggsEnabled: v } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ui-settings'] });
      void qc.invalidateQueries({ queryKey: ['public-config'] });
    },
  });
  return (
    <Card className="p-6">
      <h2 className="mb-2 font-semibold text-ink">Candidate site extras</h2>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          data-testid="easter-eggs-switch"
          className="mt-1 h-4 w-4 accent-[rgb(var(--brand-600))]"
          checked={q.data?.easterEggsEnabled ?? true}
          disabled={!q.data || save.isPending}
          onChange={(e) => save.mutate(e.target.checked)}
        />
        <span>
          Potato easter eggs on the logo (hover, five clicks, typing “potato”)
          <span className="block text-xs text-ink-muted">
            Never active in the exam room or the sign-up forms. Takes effect when the page is
            reloaded.
          </span>
        </span>
      </label>
    </Card>
  );
}

export function SettingsPage() {
  useDocumentTitle(t('nav.settings'), t('app.adminDocTitle'));
  const cfg = usePublicConfig();
  const me = useMe();
  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-2 font-semibold text-ink">{t('settings.system')}</h2>
          <dl className="divide-y divide-line">
            <Row
              label={t('common.region')}
              value={<span data-testid="settings-region">{cfg.data?.region}</span>}
            />
            <Row label="Candidate site" value={<span dir="ltr">{cfg.data?.candidateUrl}</span>} />
            <Row label="Admin panel" value={<span dir="ltr">{cfg.data?.adminUrl}</span>} />
            <Row
              label="Peer region site"
              value={<span dir="ltr">{cfg.data?.peerCandidateUrl ?? '–'}</span>}
            />
            <Row label="Default time zone" value={cfg.data?.defaultTimeZone} />
          </dl>
        </Card>
        <EasterEggsCard />
        <Card className="p-6">
          <h2 className="mb-2 font-semibold text-ink">{t('settings.account')}</h2>
          {me.data ? (
            <dl className="mb-4 divide-y divide-line">
              <Row label={t('users.name')} value={<UserName user={me.data.user} />} />
              <Row
                label={t('users.username')}
                value={<span className="font-mono">{me.data.user.username}</span>}
              />
              <Row label={t('users.role')} value={t(`role.${me.data.user.role}` as MessageKey)} />
            </dl>
          ) : null}
          <h3 className="mb-3 text-sm font-semibold text-ink">{t('auth.changePassword')}</h3>
          <ChangePasswordForm />
          <div className="mt-6 border-t border-line pt-5">
            <MfaCard />
          </div>
        </Card>
      </div>
    </>
  );
}
