import { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { api, contactHref, t, useDocumentTitle, useSite } from '@imat/ui';
import type { PublicRegistrationDto } from '@imat/shared';
import { LIGHT_ISLAND, DARK_ISLAND } from '../assets/hero/island/layers';
import { ExamAbadHero } from '../components/ui/exam-abad-hero';
import type { IslandLayers } from '../components/ui/hero-island';
import { ScrollProgress, StickyNav } from '../components/landing/chrome';
import { Marquee } from '../components/landing/marquee';
import { HowItWorks } from '../components/landing/how-it-works';
import { ExamRoomDemo } from '../components/landing/exam-room-demo';
import { ReportCardDemo } from '../components/landing/report-card-demo';
import { FormatStats, Features } from '../components/landing/format-and-features';
import { Faq, FinalCta, Footer, Pricing } from '../components/landing/closing';

const landingLinks = () => [
  { label: t('landing.nav.how'), href: '#how' },
  { label: t('landing.nav.room'), href: '#exam-room' },
  { label: t('landing.nav.results'), href: '#results' },
  { label: t('landing.nav.pricing'), href: '#pricing' },
  { label: t('landing.nav.faq'), href: '#faq' },
];

/** Public landing page for the candidate app ("/"). */
const HERO_ISLAND = { light: LIGHT_ISLAND, dark: DARK_ISLAND };

export function LandingPage({
  logoHref = '/',
  ctaHref: ctaOverride,
  loginHref = '/login',
  heroPhoto,
  heroIsland = HERO_ISLAND,
}: {
  logoHref?: string;
  ctaHref?: string;
  loginHref?: string;
  heroPhoto?: { light: string; dark: string; alt?: string };
  heroIsland?: { light: IslandLayers; dark: IslandLayers; alt?: string };
}) {
  useDocumentTitle('', t('landing.docTitle'));
  const links = landingLinks();
  const reg = useQuery({
    queryKey: ['public-registration'],
    queryFn: () => api<PublicRegistrationDto>('/public/registration'),
  });
  const site = useSite();
  const text = site.content;
  const contactUrl = contactHref(site.contact);
  // an address such as /#pricing (the closed sign-up page lands there): the section exists only after render
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  // Accounts are made by the team on Telegram unless online registration is opened.
  const open = reg.data?.open ?? false;
  const ctaHref = ctaOverride ?? (open ? '/register' : (contactUrl ?? '#pricing'));
  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="landing"
        className="min-h-screen overflow-x-clip bg-bg text-fg selection:bg-accent selection:text-accent-fg"
      >
        <ScrollProgress />
        <StickyNav
          links={links}
          ctaLabel={text.hero.ctaLabel}
          ctaHref={ctaHref}
          loginHref={loginHref}
        />
        <main>
          <ExamAbadHero
            title={text.hero.title}
            description={text.hero.description}
            ctaLabel={text.hero.ctaLabel}
            navItems={links.slice(0, 4)}
            logoHref={logoHref}
            ctaHref={ctaHref}
            loginHref={loginHref}
            photo={heroPhoto}
            island={{ alt: t('landing.hero.alt'), ...heroIsland }}
          />
          <Marquee items={text.marquee.items} />
          <HowItWorks content={text.howItWorks} />
          <ExamRoomDemo content={text.examRoom} />
          <FormatStats />
          <ReportCardDemo content={text.results} />
          <Features content={text.features} />
          <Pricing
            content={text.pricing}
            contactUrl={contactUrl}
            showPrices={site.flags.showPrices}
            plans={reg.data?.plans}
          />
          <Faq content={text.faq} />
          <FinalCta content={text.finalCta} ctaHref={ctaHref} />
        </main>
        <Footer links={links} note={text.footer.note} contact={site.contact} />
      </div>
    </MotionConfig>
  );
}
