import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ADMIN_ROLES, type Role } from '@imat/shared';
import {
  ExternalRedirect,
  ForbiddenPage,
  ForcedPasswordChangePage,
  MfaSetupPage,
  NotFoundPage,
  RequireSession,
  Spinner,
  TypographyCheck,
  useMe,
} from '@imat/ui';
import { AdminLayout, Brand } from './layout/AdminLayout';
import { DashboardPage } from './pages/DashboardPage';

const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const UserFormPage = lazy(() =>
  import('./pages/UserFormPage').then((m) => ({ default: m.UserFormPage })),
);
const UserReportCardPage = lazy(() =>
  import('./pages/UserResults').then((m) => ({ default: m.UserReportCardPage })),
);
const ImportPage = lazy(() =>
  import('./pages/ImportPage').then((m) => ({ default: m.ImportPage })),
);
const TagsPage = lazy(() => import('./pages/TagsPage').then((m) => ({ default: m.TagsPage })));
const AuditPage = lazy(() => import('./pages/AuditPage').then((m) => ({ default: m.AuditPage })));
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const SiteContentPage = lazy(() =>
  import('./pages/SiteContentPage').then((m) => ({ default: m.SiteContentPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const QuestionBankPage = lazy(() =>
  import('./questions/QuestionBankPage').then((m) => ({ default: m.QuestionBankPage })),
);
const QuestionEditorPage = lazy(() =>
  import('./questions/QuestionEditorPage').then((m) => ({ default: m.QuestionEditorPage })),
);
const CatalogPage = lazy(() =>
  import('./questions/CatalogPage').then((m) => ({ default: m.CatalogPage })),
);
const TopicsPage = lazy(() =>
  import('./topics/TopicsPage').then((m) => ({ default: m.TopicsPage })),
);
const VideosPage = lazy(() =>
  import('./videos/VideosPage').then((m) => ({ default: m.VideosPage })),
);
const ExamsPage = lazy(() => import('./exams/ExamsPage').then((m) => ({ default: m.ExamsPage })));
const ExamEditorPage = lazy(() =>
  import('./exams/ExamEditorPage').then((m) => ({ default: m.ExamEditorPage })),
);
const RegistrationPage = lazy(() =>
  import('./registration/RegistrationPage').then((m) => ({ default: m.RegistrationPage })),
);
const SyncPage = lazy(() => import('./pages/SyncPage').then((m) => ({ default: m.SyncPage })));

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
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center">
          <Spinner />
        </div>
      }
    >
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
          path="/security-setup"
          element={
            <RequireSession roles={STAFF}>
              <MfaSetupPage brand={<Brand />} />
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
            path="users/:id/results/:examId"
            element={
              <RequireRole roles={SUPER}>
                <UserReportCardPage />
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
          <Route
            path="reports"
            element={
              <RequireRole roles={SUPER}>
                <ReportsPage />
              </RequireRole>
            }
          />
          <Route path="content" element={<Navigate to="/site" replace />} />
          <Route
            path="site"
            element={
              <RequireRole roles={SUPER}>
                <SiteContentPage />
              </RequireRole>
            }
          />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
