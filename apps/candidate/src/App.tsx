import { lazy, Suspense } from 'react';
import { matchPath, Route, Routes, useLocation } from 'react-router-dom';
import {
  ForcedPasswordChangePage,
  NotFoundPage,
  RequireSession,
  Spinner,
  EasterEggProvider,
  useSite,
  TypographyCheck,
  useMe,
  usePublicConfig,
} from '@imat/ui';
import { Brand, CandidateLayout } from './layout/CandidateLayout';
import { CandidateLoginPage } from './pages/LoginPage';
import { ExamInfoPage, MyExamsPage } from './pages/MyExamsPage';
import { PendingGate } from './register/PendingGate';

const VideosPage = lazy(() =>
  import('./videos/VideoPages').then((m) => ({ default: m.VideosPage })),
);
const VideoWatchPage = lazy(() =>
  import('./videos/VideoPages').then((m) => ({ default: m.VideoWatchPage })),
);
const LandingPage = lazy(() =>
  import('./pages/landing-page').then((m) => ({ default: m.LandingPage })),
);
const ThemePreviewPage = lazy(() =>
  import('./preview/ThemePreviewPage').then((m) => ({ default: m.ThemePreviewPage })),
);
const ArchivePage = lazy(() =>
  import('./results/ResultsPages').then((m) => ({ default: m.ArchivePage })),
);
const ReportCardPage = lazy(() =>
  import('./results/ResultsPages').then((m) => ({ default: m.ReportCardPage })),
);
const ResultsPage = lazy(() =>
  import('./results/ResultsPages').then((m) => ({ default: m.ResultsPage })),
);
const ReviewPage = lazy(() =>
  import('./results/ResultsPages').then((m) => ({ default: m.ReviewPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const ExamRoomPage = lazy(() =>
  import('./room/ExamRoomPage').then((m) => ({ default: m.ExamRoomPage })),
);
const RegisterPage = lazy(() =>
  import('./register/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const RegistrationStatusPage = lazy(() =>
  import('./register/RegistrationStatusPage').then((m) => ({ default: m.RegistrationStatusPage })),
);
const PrivacyPage = lazy(() =>
  import('./register/LegalPages').then((m) => ({ default: m.PrivacyPage })),
);
const TermsPage = lazy(() =>
  import('./register/LegalPages').then((m) => ({ default: m.TermsPage })),
);

/**
 * The signed-in area. Visitors who are not signed in see the public front page at `/`; every other
 * protected address still sends them to the sign-in page.
 */
function CandidateShell() {
  const me = useMe();
  const loc = useLocation();
  if (me.isLoading)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  if ((me.error || !me.data) && loc.pathname === '/') return <LandingPage />;
  return (
    <RequireSession roles={['CANDIDATE']}>
      <PendingGate>
        <CandidateLayout />
      </PendingGate>
    </RequireSession>
  );
}

/** Easter eggs stay off where answers or registration data are typed, and on print routes (CR-02 §3). */
function useRouteEggsDisabled(): boolean {
  const { pathname } = useLocation();
  return [
    '/exams/:id/room',
    '/register',
    '/register/*',
    '/registration',
    '/registration/*',
    '/print/*',
    '/change-password',
  ].some((p) => matchPath(p, pathname) !== null);
}

export function App() {
  const cfg = usePublicConfig();
  const routeOff = useRouteEggsDisabled();
  const disabled = routeOff || cfg.data?.easterEggsEnabled === false;
  const site = useSite();
  return (
    <EasterEggProvider
      disabled={disabled}
      greeting={site.content.potato.greeting}
      tips={site.content.potato.tips}
    >
      <Suspense
        fallback={
          <div className="flex min-h-[40vh] items-center justify-center">
            <Spinner />
          </div>
        }
      >
        <Routes>
          <Route path="/login" element={<CandidateLoginPage />} />
          <Route path="/typography" element={<TypographyCheck />} />
          <Route path="/theme-preview" element={<ThemePreviewPage />} />
          <Route path="/preview/site" element={<LandingPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route
            path="/registration"
            element={
              <RequireSession roles={['CANDIDATE']}>
                <RegistrationStatusPage />
              </RequireSession>
            }
          />
          <Route
            path="/change-password"
            element={
              <RequireSession roles={['CANDIDATE']}>
                <ForcedPasswordChangePage brand={<Brand />} />
              </RequireSession>
            }
          />
          <Route
            path="exams/:id/room"
            element={
              <RequireSession roles={['CANDIDATE']}>
                <PendingGate>
                  <ExamRoomPage />
                </PendingGate>
              </RequireSession>
            }
          />
          <Route element={<CandidateShell />}>
            <Route index element={<MyExamsPage />} />
            <Route path="exams/:id" element={<ExamInfoPage />} />
            <Route path="results" element={<ResultsPage />} />
            <Route path="results/:id" element={<ReportCardPage />} />
            <Route path="results/:id/review" element={<ReviewPage />} />
            <Route path="archive" element={<ArchivePage />} />
            <Route path="videos" element={<VideosPage />} />
            <Route path="videos/:id" element={<VideoWatchPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </EasterEggProvider>
  );
}
