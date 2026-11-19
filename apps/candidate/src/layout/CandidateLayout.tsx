import { NavLink, Outlet } from 'react-router-dom';
import {
  Archive,
  PlayCircle,
  BarChart3,
  ClipboardList,
  LogOut,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import {
  Button,
  cn,
  t,
  useLogout,
  useMe,
  usePublicConfig,
  UserName,
  type MessageKey,
} from '@imat/ui';

const NAV: { to: string; label: MessageKey; icon: LucideIcon }[] = [
  { to: '/', label: 'nav.myExams', icon: ClipboardList },
  { to: '/results', label: 'nav.results', icon: BarChart3 },
  { to: '/archive', label: 'nav.archive', icon: Archive },
  { to: '/videos', label: 'nav.videos', icon: PlayCircle },
  { to: '/profile', label: 'nav.profile', icon: UserRound },
];

export function Brand() {
  const cfg = usePublicConfig();
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-500 text-sm font-bold text-white shadow-sm">
        IM
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-ink">
          {cfg.data?.brandName ?? 'IMAT Mock'}
        </span>
        <span className="block text-xs text-ink-muted">{t('app.candidateTitle')}</span>
      </span>
    </div>
  );
}

export function CandidateLayout() {
  const me = useMe();
  const logout = useLogout();
  const cfg = usePublicConfig();
  return (
    <div className="min-h-screen pb-20 sm:pb-0">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-6 px-4 sm:px-6">
          <Brand />
          <nav className="hidden flex-1 items-center gap-1 sm:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
                  )
                }
              >
                {t(n.label)}
              </NavLink>
            ))}
          </nav>
          <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
            {cfg.data ? (
              <span
                className="tabular rounded-full bg-surface-sunken px-2 py-0.5 text-xs font-medium text-ink-muted"
                data-testid="region-badge"
              >
                {cfg.data.region}
              </span>
            ) : null}
            {me.data ? (
              <UserName
                user={me.data.user}
                className="hidden text-sm font-medium text-ink md:inline"
              />
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => logout.mutate()}
              aria-label={t('common.signOut')}
              icon={<LogOut className="h-4 w-4" />}
            >
              <span className="hidden sm:inline">{t('common.signOut')}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="page-enter">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden"
        aria-label="Bottom"
      >
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium',
                isActive ? 'text-brand-600' : 'text-ink-muted',
              )
            }
          >
            <n.icon className="h-5 w-5" aria-hidden />
            {t(n.label)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
