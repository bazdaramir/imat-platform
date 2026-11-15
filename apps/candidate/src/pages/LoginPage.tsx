import { Globe } from 'lucide-react';
import { LoginPage, t, usePublicConfig } from '@imat/ui';
import { Brand } from '../layout/CandidateLayout';

/** Candidate sign-in with the cross-region hint (§3.2: two independent domains, no GeoDNS). */
export function CandidateLoginPage() {
  const cfg = usePublicConfig();
  const peer = cfg.data?.peerCandidateUrl;
  const host = peer ? peer.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;
  const footer = peer ? (
    <span className="inline-flex items-center gap-1.5" data-testid="cross-region-link">
      <Globe className="h-4 w-4" aria-hidden />
      {cfg.data?.region === 'IR' ? t('auth.abroad') : t('auth.inIran')}{' '}
      <a
        href={peer}
        className="font-medium text-brand-600 hover:text-brand-700"
        dir="ltr"
        rel="noopener"
      >
        {t('auth.useOther', { url: host ?? peer })}
      </a>
    </span>
  ) : undefined;
  return (
    <LoginPage
      app="candidate"
      brand={<Brand />}
      heading={t('auth.candidateHeading')}
      sub={t('auth.candidateSub')}
      footer={footer}
    />
  );
}
