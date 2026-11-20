import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  BookOpenCheck,
  ClipboardList,
  CreditCard,
  FolderTree,
  Plus,
  ShieldCheck,
  Tags,
  Upload,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  formatDateTime,
  formatNumber,
  formatWindow,
  type AuditEntryDto,
  type DashboardDto,
  type ExamListItemDto,
  type Paginated,
  type QuestionCountsDto,
} from '@imat/shared';
import { api, Badge, Card, PageHeader, Reveal, t, useDocumentTitle, useMe } from '@imat/ui';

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
    <Card className="lift flex items-center gap-4 p-5">
      <span className="icon-pop flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-ink">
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

function Action({ to, icon: Icon, label }: { to: string; icon: LucideIcon; label: string }) {
  return (
    <Link
      to={to}
      className="lift flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm font-medium text-ink"
    >
      <span className="icon-pop flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600/10 text-brand-ink">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      {label}
    </Link>
  );
}

const actionLabel = (a: string) => a.replace(/[._]/g, ' ');

export function DashboardPage() {
  const me = useMe();
  useDocumentTitle(t('nav.dashboard'), t('app.adminDocTitle'));
  const isSuper = me.data?.user.role === 'SUPER_ADMIN';
  const stats = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardDto>('/admin/dashboard'),
  });
  const open = useQuery({
    queryKey: ['dashboard', 'exams', 'OPEN'],
    queryFn: () => api<Paginated<ExamListItemDto>>('/admin/exams?status=OPEN&pageSize=5'),
  });
  const soon = useQuery({
    queryKey: ['dashboard', 'exams', 'SCHEDULED'],
    queryFn: () => api<Paginated<ExamListItemDto>>('/admin/exams?status=SCHEDULED&pageSize=5'),
  });
  const bank = useQuery({
    queryKey: ['question-counts'],
    queryFn: () => api<QuestionCountsDto>('/admin/questions/counts'),
  });
  const pay = useQuery({
    queryKey: ['dashboard', 'payments'],
    queryFn: () => api<Paginated<unknown>>('/admin/payments?status=SUBMITTED&pageSize=1'),
    enabled: isSuper,
  });
  const activity = useQuery({
    queryKey: ['dashboard', 'activity'],
    queryFn: () => api<Paginated<AuditEntryDto>>('/admin/audit?pageSize=8'),
    enabled: isSuper,
  });
  const exams = [...(open.data?.items ?? []), ...(soon.data?.items ?? [])];
  const waiting = pay.data?.total ?? 0;

  return (
    <>
      <PageHeader
        title={t('dashboard.welcome', { name: me.data?.user.firstName ?? '' })}
        description={isSuper ? undefined : t('dashboard.designerIntro')}
      />

      {isSuper && waiting > 0 ? (
        <Reveal variant="fade">
          <Link
            to="/registration"
            data-testid="payments-waiting"
            className="lift mb-4 flex items-center gap-4 rounded-xl border border-warning/40 bg-warning/10 px-5 py-4"
          >
            <CreditCard className="h-6 w-6 text-warning-ink" aria-hidden />
            <div className="flex-1">
              <p className="font-semibold text-ink">
                {t('dashboard.payments')}: <span className="tabular">{formatNumber(waiting)}</span>
              </p>
              <p className="text-sm text-ink-muted">{t('dashboard.paymentsOpen')} →</p>
            </div>
          </Link>
        </Reveal>
      ) : null}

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

      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-ink-muted">
        {t('dashboard.quick')}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="quick-actions">
        <Action to="/question-bank/new" icon={Plus} label={t('dashboard.q.newQuestion')} />
        <Action to="/exams" icon={ClipboardList} label={t('dashboard.q.exams')} />
        <Action to="/topics" icon={FolderTree} label={t('dashboard.q.topics')} />
        {isSuper ? (
          <Action to="/videos" icon={Upload} label={t('dashboard.q.video')} />
        ) : (
          <Action to="/question-bank" icon={BookOpenCheck} label={t('nav.questionBank')} />
        )}
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-ink">{t('dashboard.examsNow')}</h2>
            <Link to="/exams" className="text-sm font-medium text-brand-ink hover:text-brand-ink">
              {t('dashboard.allExams')} →
            </Link>
          </div>
          {exams.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">{t('dashboard.noExams')}</p>
          ) : (
            <ul className="divide-y divide-line" data-testid="dashboard-exams">
              {exams.map((e) => (
                <li key={e.id}>
                  <Link
                    to={`/exams/${e.id}`}
                    className="flex items-center gap-3 py-2.5 text-sm hover:text-brand-ink"
                  >
                    <Badge tone={e.status === 'OPEN' ? 'success' : 'brand'}>
                      {e.status === 'OPEN' ? t('exams.status.OPEN') : t('exams.status.SCHEDULED')}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{e.title}</span>
                    <span className="tabular hidden text-xs text-ink-muted sm:block">
                      {formatWindow(e.windowStart, e.windowEnd, e.displayTz)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-ink">{t('dashboard.bank')}</h2>
            <Link
              to="/question-bank"
              className="text-sm font-medium text-brand-ink hover:text-brand-ink"
            >
              →
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            {(
              [
                ['dashboard.bank.ready', bank.data?.ready, 'READY'],
                ['dashboard.bank.draft', bank.data?.draft, 'DRAFT'],
                ['dashboard.bank.archived', bank.data?.archived, 'ARCHIVED'],
              ] as const
            ).map(([k, v, s]) => (
              <Link
                key={k}
                to={`/question-bank?status=${s}`}
                className="lift rounded-xl bg-surface-muted px-2 py-3"
              >
                <span className="tabular block text-2xl font-semibold text-ink">
                  {v === undefined ? '–' : formatNumber(v)}
                </span>
                <span className="block text-xs text-ink-muted">{t(k)}</span>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      {isSuper ? (
        <Card className="mt-4 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <Activity className="h-4 w-4 text-ink-faint" aria-hidden /> {t('dashboard.activity')}
            </h2>
            <Link to="/audit" className="text-sm font-medium text-brand-ink hover:text-brand-ink">
              {t('dashboard.activityAll')} →
            </Link>
          </div>
          {!activity.data?.items.length ? (
            <p className="py-4 text-center text-sm text-ink-muted">{t('dashboard.noActivity')}</p>
          ) : (
            <ul className="divide-y divide-line text-sm" data-testid="dashboard-activity">
              {activity.data.items.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium text-ink">{actionLabel(a.action)}</span>
                    <span className="text-ink-muted">
                      {' '}
                      · {a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : '—'}
                    </span>
                  </span>
                  <span className="tabular text-xs text-ink-faint">
                    {formatDateTime(a.at, 'Asia/Tehran', { showTimeZone: false })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </>
  );
}
