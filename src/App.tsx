import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OfflineBanner } from './components/OfflineBanner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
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
const CrmMobilePage = lazy(() => import('./pages/CrmMobilePage'));
const SelfServicePage = lazy(() => import('./pages/SelfServicePage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading, serverStatusError, isMaintenance, retrySessionCheck } = useAuth();
  if (isLoading) {
    return (
      <main className="page-content empty-state" style={{ justifyContent: 'center', minHeight: '100dvh' }}>
        Đang kết nối máy chủ &amp; kiểm tra phiên đăng nhập...
      </main>
    );
  }
  if (!user && serverStatusError) {
    return (
      <main
        className="login-screen"
        style={{ justifyContent: 'center', minHeight: '100dvh', padding: 20 }}
      >
        <section className="card" style={{ padding: 20, gap: 14, maxWidth: 420, margin: '0 auto' }} role="alert">
          <div>
            <div className="eyebrow">{isMaintenance ? 'BẢO TRÌ HỆ THỐNG' : 'ĐÁNH THỨC MÁY CHỦ'}</div>
            <h1 className="page-title" style={{ marginTop: 4, fontSize: 20 }}>
              {isMaintenance ? 'Hệ thống đang bảo trì' : 'Máy chủ đang khởi động lại'}
            </h1>
            <p className="page-subtitle" style={{ marginTop: 6 }}>
              {serverStatusError}
            </p>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
              Phiên đăng nhập của bạn vẫn được giữ an toàn.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() => void retrySessionCheck()}
            >
              Thử kết nối lại
            </button>
            {!isMaintenance && (
              <Link to="/login" className="btn btn--secondary btn--full" style={{ textAlign: 'center' }}>
                Đến trang đăng nhập
              </Link>
            )}
          </div>
        </section>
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
          path="/crm"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải CRM khách tiềm năng...</main>
                }
              >
                <CrmMobilePage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/self-service"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <main className="page-content empty-state">Đang tải cổng nhân sự cá nhân...</main>
                }
              >
                <SelfServicePage />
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
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
