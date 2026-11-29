import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, contactHref, LoginPage, t, usePublicConfig, useSite } from '@imat/ui';
import type { PublicRegistrationDto } from '@imat/shared';
import { Brand } from '../layout/CandidateLayout';

/** The site's single sign-in page (candidates → exam section, staff → /admin), with the cross-region hint (§3.2: two independent domains, no GeoDNS). */
export function CandidateLoginPage() {
  const cfg = usePublicConfig();
  const peer = cfg.data?.peerCandidateUrl;
  const host = peer ? peer.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;
  const site = useSite();
  const reg = useQuery({
    queryKey: ['public-registration'],
    queryFn: () => api<PublicRegistrationDto>('/public/registration'),
  });
  const contact = contactHref(site.contact);
  // Online sign-up only while the team has it open; otherwise accounts come from the admin.
  const signUp = reg.data?.open ? (
    <Link
      to="/register"
      className="font-medium text-brand-ink hover:text-brand-ink"
      data-testid="create-account"
    >
      {t('auth.createAccount')}
    </Link>
  ) : (
    <span data-testid="login-help">
      {site.content.messages.loginHelp}{' '}
      {contact ? (
        <a
          href={contact}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-brand-ink hover:text-brand-ink"
        >
          {site.content.pricing.contactCta}
        </a>
      ) : null}
    </span>
  );
  const footer = peer ? (
    <span className="inline-flex items-center gap-1.5" data-testid="cross-region-link">
      <Globe className="h-4 w-4" aria-hidden />
      {cfg.data?.region === 'IR' ? t('auth.abroad') : t('auth.inIran')}{' '}
      <a
        href={peer}
        className="font-medium text-brand-ink hover:text-brand-ink"
        dir="ltr"
        rel="noopener"
      >
        {t('auth.useOther', { url: host ?? peer })}
      </a>
    </span>
  ) : undefined;
  return (
    <LoginPage
      brand={<Brand />}
      heading={t('auth.siteHeading')}
      sub={t('auth.siteSub')}
      footer={footer}
      candidateExtra={signUp}
    />
  );
}
