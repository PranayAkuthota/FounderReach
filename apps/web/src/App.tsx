import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui/Toast';
import { AppShell } from '@/components/layout/AppShell';
import { AuthProvider, ProtectedRoute } from '@/features/auth/AuthContext';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { DiscoverPage } from '@/features/discover/DiscoverPage';
import { FounderDetailPage } from '@/features/discover/FounderDetailPage';
import { StartupDetailPage } from '@/features/discover/StartupDetailPage';
import { ForYouPage } from '@/features/matches/ForYouPage';
import { EmailStudioPage } from '@/features/studio/EmailStudioPage';
import { OutreachPage } from '@/features/outreach/OutreachPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { LandingPage } from '@/pages/LandingPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route
                path="/app/*"
                element={
                  <ProtectedRoute>
                    <AppShell>
                      <Routes>
                        <Route path="/" element={<Navigate to="/app/profile" replace />} />
                        <Route path="dashboard" element={<DashboardPage />} />
                        <Route path="profile" element={<ProfilePage />} />
                        <Route path="for-you" element={<ForYouPage />} />
                        <Route path="discover" element={<DiscoverPage />} />
                        <Route path="founders/:id" element={<FounderDetailPage />} />
                        <Route path="startups/:id" element={<StartupDetailPage />} />
                        <Route path="studio" element={<EmailStudioPage />} />
                        <Route path="studio/:id" element={<EmailStudioPage />} />
                        <Route path="outreach" element={<OutreachPage />} />
                        <Route path="settings" element={<SettingsPage />} />
                        <Route path="*" element={<NotFoundFallback to="/app/dashboard" />} />
                      </Routes>
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundFallback to="/" />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

function NotFoundFallback({ to }: { to: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">404</p>
      <h1 className="mt-2 text-xl font-semibold text-foreground">Page not found</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        The route you opened does not exist in FounderReach.
      </p>
      <Link
        to={to}
        className="mt-4 inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90"
      >
        Return safely
      </Link>
    </div>
  );
}
