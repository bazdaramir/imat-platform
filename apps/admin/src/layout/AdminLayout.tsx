import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpenCheck,
  Clapperboard,
  FolderTree,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  FileText,
  MessageSquareWarning,
  Settings,
  ShieldCheck,
  RefreshCcw,
  Tags,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@imat/shared';
import {
  api,
  Badge,
  Button,
  cn,
  t,
  useLogout,
  useMe,
  usePublicConfig,
  UserName,
  type MessageKey,
  ExamAbadLogo,
  ThemeToggle,
} from '@imat/ui';

interface NavItem {
  to: string;
  label: MessageKey;
  icon: LucideIcon;
  roles: Role[];
  stage?: number;
}

const ALL: Role[] = ['SUPER_ADMIN', 'QUESTION_DESIGNER'];
const SUPER: Role[] = ['SUPER_ADMIN'];

export const NAV: NavItem[] = [
  { to: '/', label: 'nav.dashboard', icon: LayoutDashboard, roles: ALL },
  { to: '/question-bank', label: 'nav.questionBank', icon: BookOpenCheck, roles: ALL },
  { to: '/topics', label: 'nav.topics', icon: FolderTree, roles: ALL },
  { to: '/exams', label: 'nav.exams', icon: ClipboardList, roles: ALL },
  { to: '/users', label: 'nav.users', icon: Users, roles: SUPER },
  { to: '/site', label: 'nav.siteContent', icon: FileText, roles: SUPER },
  { to: '/reports', label: 'nav.reports', icon: MessageSquareWarning, roles: SUPER },
  { to: '/registration', label: 'nav.registration', icon: CreditCard, roles: SUPER },
  { to: '/tags', label: 'nav.tags', icon: Tags, roles: SUPER },
  { to: '/videos', label: 'nav.videos', icon: Clapperboard, roles: SUPER },
  { to: '/admins', label: 'nav.admins', icon: ShieldCheck, roles: SUPER },
  { to: '/sync', label: 'nav.sync', icon: RefreshCcw, roles: SUPER },
  { to: '/audit', label: 'nav.audit', icon: ScrollText, roles: SUPER },
  { to: '/settings', label: 'nav.settings', icon: Settings, roles: ALL },
];

export function Brand({ compact }: { compact?: boolean }) {
  const cfg = usePublicConfig();
  return (
    <div className="flex items-center gap-2.5">
      <ExamAbadLogo href="/" name={compact ? '' : (cfg.data?.brandName ?? 'Exam Abad')} />
      {!compact ? <span className="text-xs text-ink-muted">{t('app.adminTitle')}</span> : null}
    </div>
  );
}

function RegionBadge() {
  const cfg = usePublicConfig();
  const region = cfg.data?.region;
  if (!region) return null;
  return (
    <Badge tone={region === 'IR' ? 'brand' : 'accent'} className="tabular">
      <span data-testid="region-badge">{region}</span>
    </Badge>
  );
}

export function AdminLayout() {
  const me = useMe();
  const logout = useLogout();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const role = me.data?.user.role;
  const items = NAV.filter((n) => role && n.roles.includes(role));
  // payments waiting for the exam team (same query key as the dashboard card, so it is fetched once)
  const waiting = useQuery({
    queryKey: ['dashboard', 'payments'],
    queryFn: () => api<{ total: number }>('/admin/payments?status=SUBMITTED&pageSize=1'),
    enabled: role === 'SUPER_ADMIN',
    refetchInterval: 30_000,
  });
  const pending = waiting.data?.total ?? 0;
  const reports = useQuery({
    queryKey: ['admin-reports', 'OPEN'],
    queryFn: () => api<{ open: number }>('/admin/reports?status=OPEN'),
    enabled: role === 'SUPER_ADMIN',
    refetchInterval: 60_000,
  });
  const openReports = reports.data?.open ?? 0;

  useEffect(() => setOpen(false), [loc.pathname]);

  const nav = (
    <nav className="flex flex-col gap-0.5 p-3" aria-label="Main">
      {items.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/'}
          className={({ isActive }) =>
            cn(
              'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-brand-50 text-brand-ink'
                : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
            )
          }
        >
          <n.icon className="h-4 w-4 shrink-0" aria-hidden />
          <span className="flex-1">{t(n.label)}</span>
          {n.to === '/registration' && pending > 0 ? (
            <span
              className="tabular rounded-full bg-warning px-2 py-0.5 text-xs font-semibold text-black"
              data-testid="pending-payments-badge"
              title={t('reg.admin.waitingTitle', { n: pending })}
            >
              {pending}
            </span>
          ) : null}
          {n.to === '/reports' && openReports > 0 ? (
            <span
              className="tabular rounded-full bg-warning px-2 py-0.5 text-xs font-semibold text-black"
              data-testid="open-reports-badge"
            >
              {openReports}
            </span>
          ) : null}
          {n.stage ? (
            <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
              S{n.stage}
            </span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center border-b border-line px-5">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
      </aside>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 flex w-72 animate-fade-in flex-col bg-surface shadow-pop">
            <div className="flex h-16 items-center justify-between border-b border-line px-5">
              <Brand />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto">{nav}</div>
          </aside>
        </div>
      ) : null}

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
        <Button
          variant="ghost"
          size="sm"
          className="lg:hidden"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <div className="lg:hidden">
          <Brand compact />
        </div>
        <div className="flex-1" />
        <RegionBadge />
        {me.data ? (
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <UserName user={me.data.user} className="block text-sm font-medium text-ink" />
              <span className="block text-xs text-ink-muted">
                {t(`role.${me.data.user.role}` as MessageKey)}
              </span>
            </div>
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => logout.mutate()}
              icon={<LogOut className="h-4 w-4" />}
            >
              <span className="hidden sm:inline">{t('common.signOut')}</span>
            </Button>
          </div>
        ) : null}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="page-enter">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
