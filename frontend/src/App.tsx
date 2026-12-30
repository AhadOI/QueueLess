import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Spinner } from './components/ui';
import { LandingPage } from './pages/LandingPage';
import { LoginPage, RegisterOrganisationPage, RegisterPage } from './pages/AuthPages';
import { CustomerDashboardPage, CustomerProfilePage, OrganisationDetailPage, TokenTrackerPage } from './pages/CustomerPages';
import { StaffDashboardPage } from './pages/StaffDashboardPage';
import { DisplayScreenPage } from './pages/DisplayScreenPage';

// Code-split admin pages (which bundle Recharts) so customer/mobile views stay fast.
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminShell').then((m) => ({ default: m.AdminOverviewPage })));
const AdminServicesPage = lazy(() => import('./pages/admin/AdminShell').then((m) => ({ default: m.AdminServicesPage })));
const AdminQueuesPage = lazy(() => import('./pages/admin/AdminShell').then((m) => ({ default: m.AdminQueuesPage })));
const AdminCountersPage = lazy(() => import('./pages/admin/AdminOpsPages').then((m) => ({ default: m.AdminCountersPage })));
const AdminStaffPage = lazy(() => import('./pages/admin/AdminOpsPages').then((m) => ({ default: m.AdminStaffPage })));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminOpsPages').then((m) => ({ default: m.AdminAnalyticsPage })));
const AdminSettingsPage = lazy(() => import('./pages/admin/AdminOpsPages').then((m) => ({ default: m.AdminSettingsPage })));

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<Spinner label="Loading…" />}>
              <Routes>
                {/* Public routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/register-organisation" element={<RegisterOrganisationPage />} />
                <Route path="/organisations/:slug" element={<OrganisationDetailPage />} />
                <Route path="/display/:slug" element={<DisplayScreenPage />} />

                {/* Customer routes */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <CustomerDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/tokens/:id"
                  element={
                    <ProtectedRoute>
                      <TokenTrackerPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <CustomerProfilePage />
                    </ProtectedRoute>
                  }
                />

                {/* Staff operator routes */}
                <Route
                  path="/staff"
                  element={
                    <ProtectedRoute roles={['STAFF', 'ADMIN']}>
                      <StaffDashboardPage />
                    </ProtectedRoute>
                  }
                />

                {/* Organisation administrator routes */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminOverviewPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/services"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminServicesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/queues"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminQueuesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/counters"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminCountersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/staff"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminStaffPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/analytics"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminAnalyticsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/settings"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminSettingsPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
