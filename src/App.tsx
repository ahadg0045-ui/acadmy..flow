import { useEffect, useState } from 'react';
import { CalendarDays, CircleUser, LogOut, ShieldAlert } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { AppProvider } from './store/AppContext';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { LoginPage } from './auth/LoginPage';
import { canViewPage, type PageId } from './auth/permissions';
import { DashboardPage } from './pages/DashboardPage';
import { StudentsPage } from './pages/StudentsPage';
import { ClassesPage } from './pages/ClassesPage';
import { AttendancePage } from './pages/AttendancePage';
import { VerificationPage } from './pages/VerificationPage';
import { ParentCallsPage } from './pages/ParentCallsPage';
import { ReportsPage } from './pages/ReportsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { FeesPage } from './pages/FeesPage';
import { StaffPage } from './pages/StaffPage';
import { SettingsPage } from './pages/SettingsPage';

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard',
  students: 'Students',
  classes: 'Classes & Sections',
  attendance: 'Attendance',
  verification: 'Absence Verification',
  calls: 'Parent Calls',
  reports: 'Reports',
  analytics: 'Analytics',
  fees: 'Monthly Fees',
  staff: 'Staff Management',
  settings: 'Settings',
};

const PAGES: Record<PageId, () => JSX.Element> = {
  dashboard: DashboardPage,
  students: StudentsPage,
  classes: ClassesPage,
  attendance: AttendancePage,
  verification: VerificationPage,
  calls: ParentCallsPage,
  reports: ReportsPage,
  analytics: AnalyticsPage,
  fees: FeesPage,
  staff: StaffPage,
  settings: SettingsPage,
};

function AccessDenied({ pageRole }: { pageRole: string }) {
  const { user, logout } = useAuth();
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
        <ShieldAlert className="h-6 w-6 text-red-500" />
      </div>
      <h2 className="mt-4 text-lg font-bold text-slate-900">Access restricted</h2>
      <p className="mt-2 text-sm text-slate-500">
        Your role ({user?.role ?? 'unknown'}) does not have permission to open {pageRole}.
        Ask an administrator if you believe this is a mistake.
      </p>
      <button
        type="button"
        onClick={logout}
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
      >
        <LogOut className="h-4 w-4" /> Sign out
      </button>
    </div>
  );
}

function AppShell() {
  const { user, logout } = useAuth();
  const [active, setActive] = useState<PageId>('dashboard');
  const Page = PAGES[active] ?? DashboardPage;

  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setToday(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const dateLabel = today.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });

  if (!user) return <LoginPage />;

  // Centralized page guard: even if nav is bypassed, unauthorized pages never render.
  const allowed = canViewPage(user.role, active);

  return (
    <div className="min-h-screen bg-slate-100">
      <Sidebar active={active} onNavigate={setActive} />
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 hidden items-center justify-between border-b border-slate-200 bg-white/90 px-8 py-3.5 backdrop-blur lg:flex">
          <div>
            <p className="text-sm font-semibold text-slate-900">{PAGE_TITLES[active]}</p>
            <p className="text-xs text-slate-500">Greenwood International Academy</p>
          </div>
          <div className="flex items-center gap-4">
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              Live Data
            </span>
            <div className="hidden items-center gap-2 text-xs text-slate-500 xl:flex">
              <CalendarDays className="h-4 w-4" /> {dateLabel}
            </div>
            <div className="flex items-center gap-2">
              <CircleUser className="h-8 w-8 text-slate-300" />
              <div className="leading-tight">
                <p className="text-sm font-semibold text-slate-900">{user.name}</p>
                <p className="text-xs text-slate-500">{user.role}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="ml-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 hover:text-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {allowed ? <Page /> : <AccessDenied pageRole={PAGE_TITLES[active]} />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </AppProvider>
  );
}
