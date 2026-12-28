import React, { useState } from 'react';
import { Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { BarChart3, CalendarDays, LayoutDashboard, Radio } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { Header } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';

// Pages
import { Login } from './pages/auth/Login';
import { StudentLogin } from './pages/auth/StudentLogin';
import { ResetPasswordPage } from './pages/auth/ResetPassword';
import { AdminRegister } from './pages/auth/AdminRegister';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { StudentApprovals } from './pages/admin/StudentApprovals';
import { ManualAttendanceAdmin } from './pages/admin/ManualAttendanceAdmin';
import { FacultyDashboard } from './pages/faculty/FacultyDashboard';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ReportsPage } from './pages/ReportsPage';
import { LiveAttendance } from './pages/LiveAttendance';
import { StudentDashboard } from './pages/student/StudentDashboard';

// ─── Route Guards ──────────────────────────────────────────────────────────────

/**
 * ProtectedRoute: Must be logged in AND have an allowed role.
 * If not logged in → /login
 * If wrong role → own dashboard
 */
const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedRoles: string[] }> = ({
  children,
  allowedRoles
}) => {
  const { currentUser, authLoading } = useAuth();
  if (authLoading) return <div role="status" className="p-8">Loading session...</div>;
  if (!currentUser) return <Navigate to={allowedRoles.length === 1 && allowedRoles[0] === 'student' ? '/student/login' : '/login'} replace />;
  if (!allowedRoles.includes(currentUser.role)) {
    if (currentUser.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
    if (currentUser.role === 'faculty') return <Navigate to="/faculty/dashboard" replace />;
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

/**
 * PublicOnlyRoute: Only accessible when NOT logged in.
 * Logged-in users are redirected to their role dashboard.
 */
const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, authLoading } = useAuth();
  if (authLoading) return <div role="status" className="p-8">Loading session...</div>;
  if (!currentUser) return <>{children}</>;
  if (currentUser.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
  if (currentUser.role === 'faculty') return <Navigate to="/faculty/dashboard" replace />;
  return <Navigate to="/student/dashboard" replace />;
};

// ─── Authenticated Shell Layout ─────────────────────────────────────────────

/**
 * AuthenticatedShell: Renders the collapsible Sidebar + sticky Header + page content.
 * Supports desktop collapsible navigation (>= md) and slide-in mobile drawer (< md).
 */
const AuthenticatedShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const mobileLinks = [
    { to: currentUser?.role === 'admin' ? '/admin/dashboard' : '/faculty/dashboard', label: 'Home', Icon: LayoutDashboard },
    { to: '/attendance/live', label: 'Live', Icon: Radio },
    { to: '/reports', label: 'Records', Icon: CalendarDays },
    { to: '/analytics', label: 'Analytics', Icon: BarChart3 },
  ];

  return (
    <div className="min-h-[100dvh] bg-surface dark:bg-surface-dark text-slate-900 dark:text-white transition-colors duration-500 ease-premium">
      <Sidebar
        collapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(prev => !prev)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />
      <div
        className={`flex min-w-0 flex-col min-h-[100dvh] transition-all duration-500 ease-premium ${
          isSidebarCollapsed ? 'md:ml-20' : 'md:ml-64'
        }`}
      >
        <Header onToggleMobileMenu={() => setIsMobileSidebarOpen(prev => !prev)} />
        <main className="min-w-0 flex-1 px-3 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 md:py-6 lg:p-8 w-full max-w-[1440px] mx-auto">
          {children}
        </main>
        {!isMobileSidebarOpen && (
          <nav aria-label="Staff quick navigation" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-700 dark:bg-slate-900 md:hidden">
            {mobileLinks.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold ${isActive ? 'bg-accent-muted text-accent' : 'text-slate-600 dark:text-slate-300'}`
              }>
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
};

// ─── App ───────────────────────────────────────────────────────────────────────

export const App: React.FC = () => {
  const { currentUser, authLoading } = useAuth();
  if (authLoading) return <div role="status" className="p-8">Loading session...</div>;

  return (
    <Routes>
      {/* ── Check-in redirects to Student Login (authenticated check-in lives in Student Dashboard) ── */}
      <Route path="/checkin" element={<Navigate to="/student/login" replace />} />
      <Route path="/student/checkin" element={<Navigate to="/student/login" replace />} />
      <Route path="/register/student" element={<Navigate to="/student/login" replace />} />
      <Route path="/student/register" element={<Navigate to="/student/login" replace />} />
      <Route path="/register/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminRegister /></ProtectedRoute>} />
      <Route path="/admin/register" element={<ProtectedRoute allowedRoles={['admin']}><AdminRegister /></ProtectedRoute>} />

      {/* ── Student Portal & Dashboard ── */}
      <Route path="/student" element={<ProtectedRoute allowedRoles={['student']}><StudentDashboard /></ProtectedRoute>} />
      <Route path="/student/dashboard" element={<ProtectedRoute allowedRoles={['student']}><StudentDashboard /></ProtectedRoute>} />

      {/* ── Default Landing Page: Student Login ── */}
      <Route path="/" element={<PublicOnlyRoute><StudentLogin /></PublicOnlyRoute>} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <Login />
          </PublicOnlyRoute>
        }
      />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/student/login" element={<PublicOnlyRoute><StudentLogin /></PublicOnlyRoute>} />

      {/* ── Admin Routes (role: admin only) ── */}
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AuthenticatedShell><AdminDashboard /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/approvals"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AuthenticatedShell><StudentApprovals /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/manual-attendance"
        element={
          <ProtectedRoute allowedRoles={['admin']}>
            <AuthenticatedShell><ManualAttendanceAdmin /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />

      {/* ── Faculty Routes (role: faculty or admin) ── */}
      <Route
        path="/faculty/dashboard"
        element={
          <ProtectedRoute allowedRoles={['faculty', 'admin']}>
            <AuthenticatedShell><FacultyDashboard /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/faculty/manual-attendance"
        element={
          <ProtectedRoute allowedRoles={['faculty', 'admin']}>
            <AuthenticatedShell><ManualAttendanceAdmin /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />

      {/* ── Shared Staff Routes (admin + faculty only) ── */}
      <Route
        path="/attendance/live"
        element={
          <ProtectedRoute allowedRoles={['admin', 'faculty']}>
            <AuthenticatedShell><LiveAttendance /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/analytics"
        element={
          <ProtectedRoute allowedRoles={['admin', 'faculty']}>
            <AuthenticatedShell><AnalyticsPage /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute allowedRoles={['admin', 'faculty']}>
            <AuthenticatedShell><ReportsPage /></AuthenticatedShell>
          </ProtectedRoute>
        }
      />

      {/* ── Legacy Redirects ── */}


      {/* ── Catch-all ── */}
      <Route
        path="*"
        element={
          <Navigate
            to={
              currentUser?.role === 'admin'
                ? '/admin/dashboard'
                : currentUser?.role === 'faculty'
                ? '/faculty/dashboard'
                : currentUser?.role === 'student'
                ? '/student/dashboard'
                : '/student/login'
            }
            replace
          />
        }
      />
    </Routes>
  );
};

export default App;


