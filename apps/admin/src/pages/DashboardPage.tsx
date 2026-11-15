import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ShieldCheck, Tags, UserCheck, Users, type LucideIcon } from 'lucide-react';
import { formatNumber, type DashboardDto } from '@imat/shared';
import { api, Card, PageHeader, t, useDocumentTitle, useMe } from '@imat/ui';

function Stat({
  label,
  value,
  icon: Icon,
  to,
}: {
  label: string;
  value?: number;
  icon: LucideIcon;
  to?: string;
}) {
  const body = (
    <Card className="flex items-center gap-4 p-5 transition-shadow hover:shadow-pop">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <p className="text-sm text-ink-muted">{label}</p>
        <p className="tabular text-2xl font-semibold text-ink">
          {value === undefined ? '–' : formatNumber(value)}
        </p>
      </div>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export function DashboardPage() {
  const me = useMe();
  useDocumentTitle(t('nav.dashboard'), t('app.adminTitle'));
  const stats = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardDto>('/admin/dashboard'),
  });
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  return (
    <>
      <PageHeader
        title={t('dashboard.welcome', { name: me.data?.user.firstName ?? '' })}
        description={isSuper ? undefined : t('dashboard.designerIntro')}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label={t('dashboard.candidates')}
          value={stats.data?.candidates}
          icon={Users}
          to={isSuper ? '/users' : undefined}
        />
        <Stat
          label={t('dashboard.activeCandidates')}
          value={stats.data?.activeCandidates}
          icon={UserCheck}
        />
        <Stat
          label={t('dashboard.admins')}
          value={stats.data?.admins}
          icon={ShieldCheck}
          to={isSuper ? '/admins' : undefined}
        />
        <Stat
          label={t('dashboard.tags')}
          value={stats.data?.tags}
          icon={Tags}
          to={isSuper ? '/tags' : undefined}
        />
      </div>
    </>
  );
}
