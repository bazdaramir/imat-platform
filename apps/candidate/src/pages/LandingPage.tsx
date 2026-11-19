import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Globe,
  Lock,
  MonitorPlay,
  PlayCircle,
  ShieldCheck,
  Timer,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { formatNumber, type PublicRegistrationDto } from '@imat/shared';
import {
  api,
  Button,
  MascotSlot,
  Reveal,
  SignInForm,
  t,
  useDocumentTitle,
  usePublicConfig,
  type MessageKey,
  WalkingPotato,
} from '@imat/ui';
import { Brand } from '../layout/CandidateLayout';
import { LandingCta, LandingPreview } from './LandingPreview';

const BULLETS: { icon: LucideIcon; key: MessageKey }[] = [
  { icon: Timer, key: 'landing.bullet.room' },
  { icon: BarChart3, key: 'landing.bullet.results' },
  { icon: Globe, key: 'landing.bullet.abroad' },
];

const STEPS: { icon: LucideIcon; n: number; title: MessageKey; body: MessageKey }[] = [
  { icon: UserPlus, n: 1, title: 'landing.how.1.title', body: 'landing.how.1.body' },
  { icon: ClipboardCheck, n: 2, title: 'landing.how.2.title', body: 'landing.how.2.body' },
  { icon: BarChart3, n: 3, title: 'landing.how.3.title', body: 'landing.how.3.body' },
];

const FEATURES: { icon: LucideIcon; title: MessageKey; body: MessageKey }[] = [
  { icon: Timer, title: 'landing.feat.room.title', body: 'landing.feat.room.body' },
  { icon: Users, title: 'landing.feat.fair.title', body: 'landing.feat.fair.body' },
  { icon: BarChart3, title: 'landing.feat.results.title', body: 'landing.feat.results.body' },
  { icon: CheckCircle2, title: 'landing.feat.review.title', body: 'landing.feat.review.body' },
  { icon: MonitorPlay, title: 'landing.feat.video.title', body: 'landing.feat.video.body' },
  { icon: Lock, title: 'landing.feat.private.title', body: 'landing.feat.private.body' },
];

const FAQ: { q: MessageKey; a: MessageKey }[] = [
  { q: 'landing.faq.1.q', a: 'landing.faq.1.a' },
  { q: 'landing.faq.2.q', a: 'landing.faq.2.a' },
  { q: 'landing.faq.3.q', a: 'landing.faq.3.a' },
  { q: 'landing.faq.4.q', a: 'landing.faq.4.a' },
  { q: 'landing.faq.5.q', a: 'landing.faq.5.a' },
];

const NAV: { href: string; key: MessageKey }[] = [
  { href: '#preview', key: 'landing.nav.preview' },
  { href: '#how', key: 'landing.nav.how' },
  { href: '#features', key: 'landing.nav.features' },
  { href: '#plans', key: 'landing.nav.plans' },
  { href: '#faq', key: 'landing.nav.faq' },
];

/**
 * The public front page (`/` when nobody is signed in). It carries the site's one sign-in — candidates and
 * staff use the same form — and the way to create an account. Signed-in candidates never see it.
 */
export function LandingPage() {
  useDocumentTitle('', t('app.candidateTitle'));
  const cfg = usePublicConfig();
  const reg = useQuery({
    queryKey: ['public-registration'],
    queryFn: () => api<PublicRegistrationDto>('/public/registration'),
    retry: false,
  });
  const peer = cfg.data?.peerCandidateUrl ?? null;
  const peerHost = peer ? peer.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;
  const open = reg.data?.open ?? true; // optimistic until we know; the sign-up page checks again
  // Only visitors who are not signed in get here (see CandidateShell), so there is no signed-in variant.
  // (Reading the session again here would make its failed request restart on every mount.)

  return (
    <div className="min-h-screen bg-surface-muted text-ink" data-testid="landing">
      <header className="header-in sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link to="/" aria-label={cfg.data?.brandName ?? 'Home'}>
            <Brand />
          </Link>
          <nav aria-label="Sections" className="ml-6 hidden items-center gap-5 text-sm md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="text-ink-muted hover:text-ink">
                {t(n.key)}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <>
              <Link to="/login" className="hidden sm:block" data-testid="landing-login-link">
                <Button size="sm" variant="ghost">
                  {t('auth.signIn')}
                </Button>
              </Link>
              {open ? (
                <Link to="/register" data-testid="landing-register-top">
                  <Button size="sm">{t('landing.cta.register')}</Button>
                </Link>
              ) : null}
            </>
          </div>
        </div>
      </header>

      <main>
        {/* Hero + the site's single sign-in */}
        <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 to-surface-muted">
          <div
            aria-hidden
            className="blob-a pointer-events-none absolute -left-24 top-8 h-72 w-72 rounded-full bg-brand-200/60 blur-3xl"
          />
          <div
            aria-hidden
            className="blob-b pointer-events-none absolute -right-16 bottom-0 h-80 w-80 rounded-full bg-accent-100/80 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-12 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:py-20">
            <div>
              <span className="hero-in inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> {t('landing.eyebrow')}
              </span>
              <h1 className="hero-in mt-4 text-3xl font-bold tracking-tight text-ink sm:text-4xl lg:text-5xl">
                {t('landing.title')}
              </h1>
              <p
                className="hero-in mt-4 max-w-xl text-lg text-ink-muted"
                style={{ ['--d' as string]: '160ms' }}
              >
                {t('landing.lead')}
              </p>
              <div
                className="hero-in mt-6 flex flex-wrap gap-3"
                style={{ ['--d' as string]: '260ms' }}
              >
                {open ? (
                  <Link to="/register" data-testid="landing-register">
                    <Button size="lg" icon={<ArrowRight className="h-4 w-4" />}>
                      {t('landing.cta.register')}
                    </Button>
                  </Link>
                ) : null}
                <a href="#how">
                  <Button size="lg" variant="secondary">
                    {t('landing.cta.how')}
                  </Button>
                </a>
              </div>
              <ul className="mt-8 space-y-3">
                {BULLETS.map((b, i) => (
                  <li
                    key={b.key}
                    className="hero-in flex items-start gap-3 text-sm text-ink-muted"
                    style={{ ['--d' as string]: `${360 + i * 90}ms` }}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-600/10 text-brand-600">
                      <b.icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="pt-0.5">{t(b.key)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              className="scale-in mx-auto w-full max-w-sm lg:mx-0 lg:ml-auto"
              style={{ ['--d' as string]: '220ms' }}
            >
              <div className="card p-6" data-testid="landing-signin">
                <div className="mb-4 flex items-center gap-3">
                  <MascotSlot slot="login" className="h-12 w-auto" />
                  <div>
                    <h2 className="text-lg font-semibold text-ink">{t('landing.card.title')}</h2>
                    <p className="text-sm text-ink-muted">{t('landing.card.sub')}</p>
                  </div>
                </div>
                <SignInForm
                  candidateExtra={
                    open ? (
                      <>
                        {t('landing.card.new')}{' '}
                        <Link
                          to="/register"
                          className="font-medium text-brand-600 hover:text-brand-700"
                          data-testid="create-account"
                        >
                          {t('auth.createAccount')}
                        </Link>
                      </>
                    ) : null
                  }
                />
              </div>
              {peer ? (
                <p
                  className="mt-2 flex items-center justify-center gap-1.5 text-center text-sm text-ink-muted"
                  data-testid="cross-region-link"
                >
                  <Globe className="h-4 w-4" aria-hidden />
                  {cfg.data?.region === 'IR' ? t('auth.abroad') : t('auth.inIran')}{' '}
                  <a
                    href={peer}
                    className="font-medium text-brand-600 hover:text-brand-700"
                    dir="ltr"
                    rel="noopener"
                  >
                    {t('auth.useOther', { url: peerHost ?? peer })}
                  </a>
                </p>
              ) : null}
            </div>
          </div>
        </section>

        <LandingPreview />

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-y border-line bg-surface py-14">
          <div className="mx-auto max-w-6xl px-4">
            <Reveal as="h2" className="text-2xl font-bold tracking-tight">
              {t('landing.how.title')}
            </Reveal>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {STEPS.map((s) => (
                <Reveal
                  as="li"
                  key={s.n}
                  delay={(s.n - 1) * 130}
                  className="lift relative rounded-xl border border-line bg-surface-muted p-5"
                >
                  <span className="absolute -top-3 left-5 flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                    {s.n}
                  </span>
                  <s.icon className="mb-3 mt-1 h-6 w-6 text-brand-600" aria-hidden />
                  <h3 className="font-semibold">{t(s.title)}</h3>
                  <p className="mt-1 text-sm text-ink-muted">{t(s.body)}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 py-14">
          <div className="mx-auto max-w-6xl px-4">
            <Reveal as="h2" className="text-2xl font-bold tracking-tight">
              {t('landing.feat.title')}
            </Reveal>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f, i) => (
                <Reveal
                  key={f.title}
                  delay={(i % 3) * 110 + Math.floor(i / 3) * 60}
                  className="lift card p-5"
                >
                  <span className="icon-pop mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600/10 text-brand-600">
                    <f.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <h3 className="font-semibold">{t(f.title)}</h3>
                  <p className="mt-1 text-sm text-ink-muted">{t(f.body)}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Plans (live from the registration settings) */}
        <section id="plans" className="scroll-mt-20 border-y border-line bg-surface py-14">
          <div className="mx-auto max-w-6xl px-4">
            <Reveal as="h2" className="text-2xl font-bold tracking-tight">
              {t('landing.plans.title')}
            </Reveal>
            {reg.data?.open && reg.data.plans.length ? (
              <>
                <p className="mt-2 max-w-2xl text-sm text-ink-muted">{t('landing.plans.lead')}</p>
                <div
                  className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  data-testid="landing-plans"
                >
                  {reg.data.plans.slice(0, 6).map((p, i) => (
                    <Reveal
                      key={p.id}
                      delay={i * 90}
                      variant="scale"
                      className="lift card flex flex-col p-5"
                    >
                      <h3 className="font-semibold">{p.title}</h3>
                      {p.description ? (
                        <p className="mt-1 flex-1 text-sm text-ink-muted">{p.description}</p>
                      ) : (
                        <span className="flex-1" />
                      )}
                      <p className="tabular mt-4 text-2xl font-bold text-ink">
                        € {formatNumber(p.priceEur, 2)}
                      </p>
                      <Link to="/register" className="mt-4">
                        <Button variant="secondary" className="w-full">
                          {t('landing.cta.register')}
                        </Button>
                      </Link>
                    </Reveal>
                  ))}
                </div>
              </>
            ) : reg.data?.reason === 'OTHER_REGION' ? (
              <p className="mt-3 text-sm text-ink-muted" data-testid="landing-plans-note">
                {t('landing.plans.otherRegion')}{' '}
                {reg.data.peerUrl ? (
                  <a
                    href={reg.data.peerUrl}
                    className="font-medium text-brand-600 hover:text-brand-700"
                    rel="noopener"
                  >
                    {t('landing.plans.abroad')}
                  </a>
                ) : null}
              </p>
            ) : reg.data ? (
              <p className="mt-3 text-sm text-ink-muted" data-testid="landing-plans-note">
                {t('landing.plans.closed')}
              </p>
            ) : null}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 py-14">
          <div className="mx-auto max-w-3xl px-4">
            <Reveal as="h2" className="text-2xl font-bold tracking-tight">
              {t('landing.faq.title')}
            </Reveal>
            <div className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
              {FAQ.map((f, i) => (
                <Reveal
                  as="details"
                  key={f.q}
                  delay={i * 70}
                  variant="fade"
                  className="group px-5 py-4"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-ink">
                    {t(f.q)}
                    <PlayCircle
                      className="h-4 w-4 shrink-0 rotate-90 text-ink-faint transition-transform group-open:-rotate-90"
                      aria-hidden
                    />
                  </summary>
                  <p className="mt-2 text-sm text-ink-muted">
                    {t(f.a)}
                    {f.q === 'landing.faq.5.q' ? (
                      <>
                        {' '}
                        <Link
                          to="/privacy"
                          className="font-medium text-brand-600 hover:text-brand-700"
                        >
                          {t('landing.footer.privacy')}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
        <LandingCta open={open} />
      </main>

      <WalkingPotato size={92} />
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Brand />
          </div>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/login" className="hover:text-ink">
              {t('auth.signIn')}
            </Link>
            {open ? (
              <Link to="/register" className="hover:text-ink">
                {t('auth.createAccount')}
              </Link>
            ) : null}
            <Link to="/terms" className="hover:text-ink">
              {t('landing.footer.terms')}
            </Link>
            <Link to="/privacy" className="hover:text-ink">
              {t('landing.footer.privacy')}
            </Link>
          </nav>
          <p>
            © {new Date().getFullYear()} {cfg.data?.brandName ?? ''}. {t('landing.footer.rights')}
          </p>
        </div>
      </footer>
    </div>
  );
}
