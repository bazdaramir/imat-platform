import type { ReactNode } from 'react';
import {
  Badge,
  Bdi,
  Card,
  ChangePasswordForm,
  Checkbox,
  PageHeader,
  t,
  useDocumentTitle,
  useMe,
  UserName,
  usePotatoEnabled,
  type MessageKey,
} from '@imat/ui';

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-right text-sm text-ink">{value}</dd>
    </div>
  );
}

export function ProfilePage() {
  const [potato, setPotato] = usePotatoEnabled();
  useDocumentTitle(t('nav.profile'), t('app.candidateTitle'));
  const me = useMe();
  const u = me.data?.user;
  return (
    <>
      <PageHeader title={t('candidate.profile')} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-6">
          {u ? (
            <dl className="divide-y divide-line">
              <Row label={t('users.name')} value={<UserName user={u} />} />
              <Row
                label={t('users.username')}
                value={<span className="font-mono">{u.username}</span>}
              />
              <Row
                label={t('users.homeRegion')}
                value={t(`region.${u.homeRegion}` as MessageKey)}
              />
              <Row
                label={t('users.tags')}
                value={
                  u.tags.length ? (
                    <span className="flex flex-wrap justify-end gap-1">
                      {u.tags.map((tg) => (
                        <Badge key={tg.id} color={tg.color}>
                          <Bdi>{tg.name}</Bdi>
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    '–'
                  )
                }
              />
            </dl>
          ) : null}
        </Card>
        <Card className="p-6">
          <h2 className="mb-4 font-semibold text-ink">{t('auth.changePassword')}</h2>
          <ChangePasswordForm />
        </Card>
        <Card className="p-6">
          <h2 className="mb-3 font-semibold text-ink">{t('candidate.potato.title')}</h2>
          <Checkbox
            label={t('candidate.potato.show')}
            checked={potato}
            data-testid="potato-toggle"
            onChange={(e) => setPotato(e.target.checked)}
          />
          <p className="mt-2 text-sm text-ink-muted">{t('candidate.potato.hint')}</p>
        </Card>
      </div>
    </>
  );
}
