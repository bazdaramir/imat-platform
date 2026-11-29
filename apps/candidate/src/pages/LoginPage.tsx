import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, contactHref, LoginPage, t, usePublicConfig, useSite } from '@imat/ui';
import type { PublicRegistrationDto } from '@imat/shared';
import { Brand } from '../layout/CandidateLayout';

/** There is no self-service reset: the exam team sets a new password for whoever writes to it on Telegram. */
function ForgotPassword({ contact }: { contact: string | null }) {
  const [open, setOpen] = useState(false);
  const user = contact ? /t\.me\/([A-Za-z0-9_]+)\/?$/.exec(contact)?.[1] : undefined;
  const label = user ? `@${user}` : (contact?.replace(/^(mailto:|https:\/\/)/, '') ?? '');
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="forgot-help"
        onClick={() => setOpen(!open)}
        className="font-medium text-brand-ink hover:text-brand-ink"
        data-testid="forgot-password"
      >
        {t('auth.forgot')}
      </button>
      {open ? (
        <p
          id="forgot-help"
          role="status"
          className="mt-2 rounded-lg bg-surface-sunken px-3 py-2 text-ink"
          data-testid="forgot-help"
        >
          {t('auth.forgotHelp')}{' '}
          {contact ? (
            <a
              href={contact}
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="font-semibold text-brand-ink"
            >
              {label}
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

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
  // Online sign-up only while the team has it open; otherwise accounts come from the team on Telegram.
  const link = (href: string, label: string, testId?: string) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-brand-ink hover:text-brand-ink"
      data-testid={testId}
    >
      {label}
    </a>
  );
  // "@handle" inside the help text becomes the link; a text without one gets the link after it
  const help = site.content.messages.loginHelp;
  const handle = /@[A-Za-z0-9_]{5,32}/.exec(help)?.[0];
  const [before, after] = handle ? help.split(handle) : [help + ' ', ''];
  const signUp = (
    <div className="space-y-2">
      {reg.data?.open ? (
        <Link
          to="/register"
          className="font-medium text-brand-ink hover:text-brand-ink"
          data-testid="create-account"
        >
          {t('auth.createAccount')}
        </Link>
      ) : (
        <p data-testid="login-help">
          {before}
          {contact ? (
            <b dir="ltr">{link(contact, handle ?? site.content.pricing.contactCta)}</b>
          ) : (
            handle
          )}
          {after}
        </p>
      )}
      <ForgotPassword contact={contact} />
    </div>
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
