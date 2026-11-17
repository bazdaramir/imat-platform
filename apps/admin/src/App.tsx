import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ADMIN_ROLES, type Role } from '@imat/shared';
import {
  ExternalRedirect,
  ForbiddenPage,
  ForcedPasswordChangePage,
  NotFoundPage,
  RequireSession,
  TypographyCheck,
  useMe,
} from '@imat/ui';
import { AdminLayout, Brand } from './layout/AdminLayout';
import { DashboardPage } from './pages/DashboardPage';
import { UsersPage } from './pages/UsersPage';
import { UserFormPage } from './pages/UserFormPage';
import { ImportPage } from './pages/ImportPage';
import { TagsPage } from './pages/TagsPage';
import { AuditPage } from './pages/AuditPage';
import { SettingsPage } from './pages/SettingsPage';
import { QuestionBankPage } from './questions/QuestionBankPage';
import { QuestionEditorPage } from './questions/QuestionEditorPage';
import { CatalogPage } from './questions/CatalogPage';
import { TopicsPage } from './topics/TopicsPage';
import { VideosPage } from './videos/VideosPage';
import { ExamsPage } from './exams/ExamsPage';
import { ExamEditorPage } from './exams/ExamEditorPage';
import { RegistrationPage } from './registration/RegistrationPage';
import { SyncPage } from './pages/SyncPage';

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const me = useMe();
  if (!me.data) return null;
  return roles.includes(me.data.user.role) ? <>{children}</> : <ForbiddenPage />;
}

const SUPER: Role[] = ['SUPER_ADMIN'];
const STAFF = [...ADMIN_ROLES];

/** The site has ONE sign-in page (at `/login`); the admin section hands over to it. */
function SiteLogin() {
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? '/';
  return <ExternalRedirect to={`/login?next=${encodeURIComponent(`/admin${from}`)}`} />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<SiteLogin />} />
      <Route path="/typography" element={<TypographyCheck />} />
      <Route
        path="/change-password"
        element={
          <RequireSession roles={STAFF}>
            <ForcedPasswordChangePage brand={<Brand />} />
          </RequireSession>
        }
      />
      <Route
        element={
          <RequireSession roles={STAFF}>
            <AdminLayout />
          </RequireSession>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="question-bank" element={<QuestionBankPage />} />
        <Route path="question-bank/new" element={<QuestionEditorPage />} />
        <Route path="question-bank/catalog" element={<CatalogPage />} />
        <Route path="topics" element={<TopicsPage />} />
        <Route path="videos" element={<VideosPage />} />
        <Route path="question-bank/:id" element={<QuestionEditorPage />} />
        <Route path="exams" element={<ExamsPage />} />
        <Route path="exams/:id" element={<ExamEditorPage />} />
        <Route path="results" element={<Navigate to="/exams" replace />} />
        <Route
          path="sync"
          element={
            <RequireRole roles={SUPER}>
              <SyncPage />
            </RequireRole>
          }
        />
        <Route
          path="registration"
          element={
            <RequireRole roles={SUPER}>
              <RegistrationPage />
            </RequireRole>
          }
        />
        <Route
          path="users"
          element={
            <RequireRole roles={SUPER}>
              <UsersPage scope="candidates" />
            </RequireRole>
          }
        />
        <Route
          path="users/new"
          element={
            <RequireRole roles={SUPER}>
              <UserFormPage scope="candidates" />
            </RequireRole>
          }
        />
        <Route
          path="users/import"
          element={
            <RequireRole roles={SUPER}>
              <ImportPage />
            </RequireRole>
          }
        />
        <Route
          path="users/:id"
          element={
            <RequireRole roles={SUPER}>
              <UserFormPage scope="candidates" />
            </RequireRole>
          }
        />
        <Route
          path="admins"
          element={
            <RequireRole roles={SUPER}>
              <UsersPage scope="admins" />
            </RequireRole>
          }
        />
        <Route
          path="admins/new"
          element={
            <RequireRole roles={SUPER}>
              <UserFormPage scope="admins" />
            </RequireRole>
          }
        />
        <Route
          path="admins/:id"
          element={
            <RequireRole roles={SUPER}>
              <UserFormPage scope="admins" />
            </RequireRole>
          }
        />
        <Route
          path="tags"
          element={
            <RequireRole roles={SUPER}>
              <TagsPage />
            </RequireRole>
          }
        />
        <Route
          path="audit"
          element={
            <RequireRole roles={SUPER}>
              <AuditPage />
            </RequireRole>
          }
        />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
