import { MotionConfig } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { api, useDocumentTitle } from '@imat/ui';
import type { PublicRegistrationDto } from '@imat/shared';
import { ExamAbadHero } from '../components/ui/exam-abad-hero';
import { ScrollProgress, StickyNav } from '../components/landing/chrome';
import { Marquee } from '../components/landing/marquee';
import { HowItWorks } from '../components/landing/how-it-works';
import { ExamRoomDemo } from '../components/landing/exam-room-demo';
import { ReportCardDemo } from '../components/landing/report-card-demo';
import { FormatStats, Features } from '../components/landing/format-and-features';
import { Faq, FinalCta, Footer, Pricing } from '../components/landing/closing';

export const LANDING_LINKS = [
  { label: 'How it works', href: '#how' },
  { label: 'Exam room', href: '#exam-room' },
  { label: 'Results', href: '#results' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
];

const HERO_PHOTO = {
  light: '/assets/hero/hero-light.webp',
  dark: '/assets/hero/hero-dark.webp',
  alt: 'A potato in a graduation cap studies on a floating island above the clouds at sunrise',
};

/** Public landing page for the candidate app ("/"). */
export function LandingPage({
  logoHref = '/',
  ctaHref = '/register',
  loginHref = '/login',
  heroPhoto = HERO_PHOTO,
}: {
  logoHref?: string;
  ctaHref?: string;
  loginHref?: string;
  heroPhoto?: { light: string; dark: string; alt?: string };
}) {
  useDocumentTitle('', 'Exam Abad — IMAT mock exams online');
  const reg = useQuery({
    queryKey: ['public-registration'],
    queryFn: () => api<PublicRegistrationDto>('/public/registration'),
  });
  const open = reg.data?.open ?? true;
  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="landing"
        className="min-h-screen overflow-x-clip bg-bg text-fg selection:bg-accent selection:text-accent-fg"
      >
        <ScrollProgress />
        <StickyNav links={LANDING_LINKS} ctaHref={ctaHref} loginHref={loginHref} />
        <main>
          <ExamAbadHero
            navItems={LANDING_LINKS.slice(0, 4)}
            logoHref={logoHref}
            ctaHref={ctaHref}
            loginHref={loginHref}
            photo={heroPhoto}
          />
          <Marquee />
          <HowItWorks />
          <ExamRoomDemo />
          <FormatStats />
          <ReportCardDemo />
          <Features />
          <Pricing
            ctaHref={ctaHref}
            open={open}
            plans={reg.data?.plans}
            otherRegionUrl={reg.data?.reason === 'OTHER_REGION' ? reg.data.peerUrl : null}
          />
          <Faq />
          <FinalCta ctaHref={ctaHref} />
        </main>
        <Footer links={LANDING_LINKS} />
      </div>
    </MotionConfig>
  );
}
