import React from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MainLayout } from '../../components/layout/MainLayout';
import { HomePage } from '../../pages/Home/HomePage';
import { ProfilePage } from '../../pages/Profile/ProfilePage';
import { SearchPage } from '../../pages/Search/SearchPage';
import { ActivityPage } from '../../pages/Activity/ActivityPage';
import { InsightsPage } from '../../pages/Insights/InsightsPage';
import { MessagesPage } from '../../pages/Messages/MessagesPage';
import { SavedPage } from '../../pages/Saved/SavedPage';
import { ListsPage } from '../../pages/Lists/ListsPage';
import { SettingsPage } from '../../pages/Settings/SettingsPage';
import { ThreadPage } from '../../pages/Thread/ThreadPage';
import { LoginPage } from '../../pages/Auth/LoginPage';
import { ResetPasswordPage } from '../../pages/Auth/ResetPasswordPage';
import { OnboardingPage } from '../../pages/Onboarding/OnboardingPage';
import { AdminPage } from '../../pages/Admin/AdminPage';
import { NotFoundPage } from '../../pages/NotFound/NotFoundPage';
import { AuthSplashOverlay } from '../../components/auth/AuthSplashOverlay';
import { ReportProblemModal } from '../../components/modals/ReportProblemModal';
import { ToastContainer } from '../../components/ui/Toast';
import { BrandLogo } from '../../components/icons/BrandLogo';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { useAppStore } from '../../store/useAppStore';

const AuthInitScreen: React.FC = () => (
  <div
    className="min-h-[100dvh] w-full bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center"
    aria-busy="true"
    aria-live="polite"
  >
    <div className="animate-pulse opacity-85">
      <BrandLogo size={44} />
    </div>
  </div>
);

const RequireSession: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const authSessionState = useAppStore((s) => s.authSessionState);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const currentUser = useAppStore((s) =>
    s.currentUserId ? s.users.find((u) => u.id === s.currentUserId) ?? null : null
  );
  const location = useLocation();

  // Wait for Supabase Auth session restoration before any auth decision or redirect
  if (!authHydrated || authSessionState === 'loading') {
    return <AuthInitScreen />;
  }

  if (authSessionState === 'signed_out') {
    const fullFrom = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" state={{ from: fullFrom }} replace />;
  }

  // Redirect newly registered Supabase users with incomplete onboarding to /onboarding
  if (
    isSupabaseConfigured() &&
    currentUserId &&
    currentUser?.onboardingCompleted === false &&
    location.pathname !== '/onboarding' &&
    location.pathname !== '/admin'
  ) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
};

export const AppRouter: React.FC = () => (
  <>
    <Routes>
      {/* Standalone Authentication & Password Recovery Routes (VIDEO 1) */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset_password" element={<ResetPasswordPage />} />

      {/* Post-Registration Onboarding Route */}
      <Route
        path="/onboarding"
        element={
          <RequireSession>
            <OnboardingPage />
          </RequireSession>
        }
      />

      {/* Protected Main Application Workspace */}
      <Route
        element={
          <RequireSession>
            <MainLayout />
          </RequireSession>
        }
      >
        <Route path="/" element={<HomePage />} />
        <Route path="/post/:postId" element={<ThreadPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/u/:username" element={<ProfilePage />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/saved" element={<SavedPage />} />
        <Route path="/lists" element={<ListsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/privacy" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>

    {/* Global Overlays available across Auth & Main App */}
    <AuthSplashOverlay />
    <ReportProblemModal />
    <ToastContainer />
  </>
);
