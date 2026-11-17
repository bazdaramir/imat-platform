import { Route, Routes } from 'react-router-dom';
import { VideosPage, VideoWatchPage } from './videos/VideoPages';
import { ForcedPasswordChangePage, NotFoundPage, RequireSession, TypographyCheck } from '@imat/ui';
import { Brand, CandidateLayout } from './layout/CandidateLayout';
import { CandidateLoginPage } from './pages/LoginPage';
import { ArchivePage, ReportCardPage, ResultsPage, ReviewPage } from './results/ResultsPages';
import { ExamInfoPage, MyExamsPage } from './pages/MyExamsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ExamRoomPage } from './room/ExamRoomPage';
import { RegisterPage } from './register/RegisterPage';
import { RegistrationStatusPage } from './register/RegistrationStatusPage';
import { PrivacyPage, TermsPage } from './register/LegalPages';
import { PendingGate } from './register/PendingGate';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<CandidateLoginPage />} />
      <Route path="/typography" element={<TypographyCheck />} />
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
      <Route
        element={
          <RequireSession roles={['CANDIDATE']}>
            <PendingGate>
              <CandidateLayout />
            </PendingGate>
          </RequireSession>
        }
      >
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
  );
}
