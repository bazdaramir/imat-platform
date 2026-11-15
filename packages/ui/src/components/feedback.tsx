import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Construction } from 'lucide-react';
import { t } from '../i18n';
import { Button } from './primitives';
import { MascotSlot, type MascotSlotName } from './MascotSlot';

export function EmptyState({
  title,
  body,
  action,
  mascot = 'empty',
  icon,
}: {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  mascot?: MascotSlotName | null;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {mascot ? <MascotSlot slot={mascot} className="mb-4 h-32 w-auto" /> : null}
      {icon ? <div className="mb-3 text-ink-faint">{icon}</div> : null}
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {body ? <p className="mt-1 max-w-md text-sm text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function StatusPage({
  code,
  title,
  body,
  mascot,
  homeHref = '/',
}: {
  code?: string;
  title: string;
  body: string;
  mascot: MascotSlotName;
  homeHref?: string;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <MascotSlot slot={mascot} className="mb-6 h-40 w-auto" />
      {code ? <p className="tabular text-sm font-semibold text-brand-600">{code}</p> : null}
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-ink-muted">{body}</p>
      <Link to={homeHref} className="mt-6 text-sm font-medium text-brand-600 hover:text-brand-700">
        {t('error.goHome')}
      </Link>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <StatusPage
      code="404"
      title={t('error.notFound')}
      body={t('error.notFoundBody')}
      mascot="not-found"
    />
  );
}

export function ForbiddenPage() {
  return (
    <StatusPage
      code="403"
      title={t('error.forbidden')}
      body={t('error.forbiddenBody')}
      mascot="error"
    />
  );
}

export function ComingSoon({ title, stage }: { title: string; stage: number }) {
  return (
    <div className="card">
      <EmptyState
        mascot={null}
        icon={<Construction className="h-10 w-10" aria-hidden />}
        title={`${title} — ${t('common.comingSoon', { stage })}`}
        body={t('common.comingSoonBody')}
      />
    </div>
  );
}

interface EBState {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  override state: EBState = { error: null };

  static getDerivedStateFromError(error: Error): EBState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Local console only — no external error tracking (rule 5).
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <MascotSlot slot="error" className="mb-6 h-40 w-auto" />
        <h1 className="text-2xl font-semibold text-ink">{t('error.title')}</h1>
        <p className="mt-2 max-w-md text-sm text-ink-muted">{t('error.body')}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          {t('error.reload')}
        </Button>
      </div>
    );
  }
}
