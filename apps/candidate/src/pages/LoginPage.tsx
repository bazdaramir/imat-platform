import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { LoginPage, t, usePublicConfig } from '@imat/ui';
import { Brand } from '../layout/CandidateLayout';

/** The site's single sign-in page (candidates → exam section, staff → /admin), with the cross-region hint (§3.2: two independent domains, no GeoDNS). */
export function CandidateLoginPage() {
  const cfg = usePublicConfig();
  const peer = cfg.data?.peerCandidateUrl;
  const host = peer ? peer.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;
  const signUp = (
    <Link
      to="/register"
      className="font-medium text-brand-600 hover:text-brand-700"
      data-testid="create-account"
    >
      {t('auth.createAccount')}
    </Link>
  );
  const footer = peer ? (
    <span className="inline-flex flex-col items-center gap-2">
      {signUp}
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
    </span>
  ) : (
    signUp
  );
  return (
    <LoginPage
      brand={<Brand />}
      heading={t('auth.siteHeading')}
      sub={t('auth.siteSub')}
      footer={footer}
    />
  );
}
