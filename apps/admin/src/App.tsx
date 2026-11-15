import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import type { Role } from '@imat/shared';
import {
  ComingSoon,
  ForbiddenPage,
  ForcedPasswordChangePage,
  LoginPage,
  NotFoundPage,
  RequireSession,
  t,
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

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const me = useMe();
  if (!me.data) return null;
  return roles.includes(me.data.user.role) ? <>{children}</> : <ForbiddenPage />;
}

const SUPER: Role[] = ['SUPER_ADMIN'];

export function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <LoginPage
            app="admin"
            brand={<Brand />}
            heading={t('auth.adminHeading')}
            sub={t('auth.adminSub')}
          />
        }
      />
      <Route path="/typography" element={<TypographyCheck />} />
      <Route
        path="/change-password"
        element={
          <RequireSession>
            <ForcedPasswordChangePage brand={<Brand />} />
          </RequireSession>
        }
      />
      <Route
        element={
          <RequireSession>
            <AdminLayout />
          </RequireSession>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="question-bank" element={<QuestionBankPage />} />
        <Route path="question-bank/new" element={<QuestionEditorPage />} />
        <Route path="question-bank/catalog" element={<CatalogPage />} />
        <Route path="question-bank/:id" element={<QuestionEditorPage />} />
        <Route path="exams" element={<ComingSoon title={t('nav.exams')} stage={3} />} />
        <Route path="results" element={<ComingSoon title={t('nav.results')} stage={5} />} />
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
