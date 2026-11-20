import { matchPath, Route, Routes, useLocation } from 'react-router-dom';
import { VideosPage, VideoWatchPage } from './videos/VideoPages';
import {
  ForcedPasswordChangePage,
  NotFoundPage,
  RequireSession,
  Spinner,
  EasterEggProvider,
  TypographyCheck,
  useMe,
  usePublicConfig,
} from '@imat/ui';
import { Brand, CandidateLayout } from './layout/CandidateLayout';
import { CandidateLoginPage } from './pages/LoginPage';
import { LandingPage } from './pages/landing-page';
import { ThemePreviewPage } from './preview/ThemePreviewPage';
import { ArchivePage, ReportCardPage, ResultsPage, ReviewPage } from './results/ResultsPages';
import { ExamInfoPage, MyExamsPage } from './pages/MyExamsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ExamRoomPage } from './room/ExamRoomPage';
import { RegisterPage } from './register/RegisterPage';
import { RegistrationStatusPage } from './register/RegistrationStatusPage';
import { PrivacyPage, TermsPage } from './register/LegalPages';
import { PendingGate } from './register/PendingGate';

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
  return (
    <EasterEggProvider disabled={disabled}>
      <Routes>
        <Route path="/login" element={<CandidateLoginPage />} />
        <Route path="/typography" element={<TypographyCheck />} />
        <Route path="/theme-preview" element={<ThemePreviewPage />} />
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
    </EasterEggProvider>
  );
}
