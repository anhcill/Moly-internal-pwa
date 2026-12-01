import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OfflineBanner } from './components/OfflineBanner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AccountPage } from './pages/AccountPage';
import { ClassDetailPage } from './pages/ClassDetailPage';
import { ClassesPage } from './pages/ClassesPage';
import { EnrollStudentPage } from './pages/EnrollStudentPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { SessionAttendancePage } from './pages/SessionAttendancePage';
import { StudentDetailPage } from './pages/StudentDetailPage';
import { StudentsPage } from './pages/StudentsPage';

// Lazy-load heavier reporting & HR directory bundles per TECH_STACK.md
const FinancePage = lazy(() => import('./pages/FinancePage'));
const StaffPage = lazy(() => import('./pages/StaffPage'));
const PayrollPage = lazy(() => import('./pages/PayrollPage'));
const PayrollPeriodDetailPage = lazy(() => import('./pages/PayrollPeriodDetailPage'));
const OperationsPage = lazy(() => import('./pages/OperationsPage'));
const SystemSyncPage = lazy(() => import('./pages/SystemSyncPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <main className="page-content empty-state" style={{ justifyContent: 'center', minHeight: '100dvh' }}>
        Đang kiểm tra phiên đăng nhập...
      </main>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { user, isLoading } = useAuth();

  return (
    <div className="app-shell">
      <OfflineBanner />
      <Routes>
        <Route
          path="/login"
          element={!isLoading && user ? <Navigate to="/" replace /> : <LoginPage />}
        />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <HomePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/students"
          element={
            <ProtectedRoute>
              <StudentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/students/new"
          element={
            <ProtectedRoute>
              <EnrollStudentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/students/:classId/:studentId"
          element={
            <ProtectedRoute>
              <StudentDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/students/:classId/:studentId/edit"
          element={
            <ProtectedRoute>
              <EnrollStudentPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/classes"
          element={
            <ProtectedRoute>
              <ClassesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/classes/:id"
          element={
            <ProtectedRoute>
              <ClassDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/classes/:classId/sessions/:sessionId/attendance"
          element={
            <ProtectedRoute>
              <SessionAttendancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải phân hệ tài chính...</main>
                }
              >
                <FinancePage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải danh bạ nhân sự...</main>
                }
              >
                <StaffPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/payroll"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải bảng lương & chấm công...</main>
                }
              >
                <PayrollPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/payroll/:id"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải chi tiết kỳ lương...</main>
                }
              >
                <PayrollPeriodDetailPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/operations"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải vận hành học vụ & nội bộ...</main>
                }
              >
                <OperationsPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/system-sync"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải trung tâm đồng bộ LMS...</main>
                }
              >
                <SystemSyncPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
