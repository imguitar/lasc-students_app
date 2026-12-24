import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { COOP_URL, ERP_URL } from '../services';
import { withFromTheme } from '../utils/themeTransition';
import ProfileNavbar from './ProfileNavbar';
import CentralLoginRedirect from './CentralLoginRedirect';
import { initialsOf, displayNameOf, roleLabelOf } from './HomeUserMenu';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  FolderKanban,
  UserCircle,
  Briefcase,
  Building2,
  Building,
  ExternalLink,
  User,
  ChevronRight,
  Megaphone,
  MessageSquare,
  ArrowUpCircle,
  ShieldCheck
} from 'lucide-react';

const Layout = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [logoutError, setLogoutError] = React.useState('');
  const [leavingToCoop, setLeavingToCoop] = React.useState(false);

  const handleOpenCoop = () => {
    setLeavingToCoop(true);
    const target = withFromTheme(COOP_URL);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => window.location.assign(target), reduced ? 0 : 2000);
  };

  const handleLogout = async () => {
    setLogoutError('');
    try {
      await logout();
    } catch (error) {
      setLogoutError(error.response?.data?.message || 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      throw error;
    }
  };

  const menuItems = [
    { path: '/dashboard', label: 'แดชบอร์ด', icon: LayoutDashboard, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/students', label: (user?.role === 'admin' || user?.role === 'teacher' || user?.role === 'advisor') ? 'จัดการนักศึกษา' : 'ทำเนียบนักศึกษา', icon: Users, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/student-promotion', label: 'จัดการเลื่อนชั้นปี', icon: ArrowUpCircle, roles: ['admin'] },
    { path: '/alumni', label: 'ทำเนียบศิษย์เก่า', icon: GraduationCap, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/projects', label: 'จัดการโปรเจคจบ', icon: FolderKanban, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/news-events', label: 'ข่าวสารและกิจกรรม', icon: Megaphone, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/chat-board', label: 'แชทสาขาวิชา', icon: MessageSquare, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/advisors', label: 'ทำเนียบอาจารย์', icon: UserCircle, roles: ['admin', 'teacher', 'advisor', 'student'] },
    { path: '/portfolio', label: 'ผลงานนักศึกษา', icon: Briefcase, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
    { path: '/departments', label: 'ข้อมูลสาขาวิชา', icon: Building2, roles: ['admin', 'teacher', 'advisor'] },
    { path: '/profile', label: 'โปรไฟล์ของฉัน', icon: User, roles: ['admin', 'teacher', 'advisor', 'student', 'alumni'] },
  ];

  const filteredMenuItems = menuItems.filter(item => 
    item.roles.includes(user?.role)
  );

  const initials = initialsOf(user);
  const userDisplayName = displayNameOf(user);
  const roleLabel = roleLabelOf(user);

  if (leavingToCoop) {
    return <CentralLoginRedirect statusText="กำลังเข้าสู่ระบบฝึกประสบการณ์วิชาชีพ..." />;
  }

  return (
    <div className="pf-shell">
      <ProfileNavbar
        user={user}
        contained={false}
        showShortcut={false}
        showMenuToggle={true}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        onLogout={handleLogout}
      />

      {/* Sidebar for mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-purple-950/20 backdrop-blur-sm z-40 md:hidden transition-all duration-300"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex pt-16">
        {/* Sidebar */}
        <aside
          className={`pf-sidebar fixed md:sticky top-16 left-0 h-[calc(100vh-4rem)] backdrop-blur-md transition-all duration-300 ease-in-out z-40 overflow-y-auto custom-scrollbar flex flex-col ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          } w-[272px] shrink-0`}
        >
          <nav className="p-4 space-y-1.5 flex-1 pb-10">
            {/* User Profile Card for Mobile Drawer */}
            <Link
              to="/profile"
              onClick={() => setSidebarOpen(false)}
              className="flex md:hidden items-center space-x-3 p-3 mb-3 rounded-2xl border border-[var(--pf-soft-border)] bg-[var(--pf-soft)] hover:opacity-95 transition-all group cursor-pointer"
            >
              <div className="pf-user-avatar w-10 h-10">
                {initials}
              </div>
              <div className="text-left leading-tight flex-1 min-w-0">
                <div className="font-bold text-sm text-[var(--pf-text)] truncate">
                  {userDisplayName}
                </div>
                <span className="pf-user-role-badge mt-1">
                  {roleLabel}
                </span>
              </div>
              <ChevronRight size={16} className="text-[var(--pf-primary)] shrink-0" />
            </Link>

            <div className="px-3 py-2 text-xs font-semibold text-gray-400 uppercase tracking-wider">
              เมนูหลัก
            </div>
            {filteredMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center space-x-3 px-4 py-3 rounded-xl transition-all duration-200 group relative ${
                    isActive
                      ? 'bg-[var(--pf-soft)] text-[var(--pf-primary)] font-semibold shadow-sm'
                      : 'text-[var(--pf-text-secondary)] hover:text-[var(--pf-primary)] hover:bg-[var(--pf-soft)]'
                  }`}
                >
                  <Icon size={18} className={`transition-transform duration-200 group-hover:scale-110 ${isActive ? 'text-[var(--pf-primary)]' : 'text-[var(--pf-muted)] group-hover:text-[var(--pf-primary)]'}`} />
                  <span className="text-sm">{item.label}</span>
                  {isActive && (
                    <span className="absolute right-4 w-1.5 h-1.5 rounded-full bg-amber-400 shadow-sm animate-pulse" />
                  )}
                </Link>
              );
            })}

            {/* ข้ามไปยังระบบอื่น ๆ โดยใช้สิทธิ์เดิมที่ล็อกอินไว้แล้ว */}
            <div className="pt-3 mt-3 border-t border-[var(--pf-border)]">
              <div className="px-3 pb-2 text-xs font-semibold text-[var(--pf-muted)] tracking-wider">
                ระบบอื่น ๆ
              </div>
              {!['student', 'alumni'].includes(user?.role) && (
                <a
                  href={withFromTheme(ERP_URL)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => { e.currentTarget.href = withFromTheme(ERP_URL); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all duration-200 group text-[var(--pf-text-secondary)] hover:text-[var(--pf-primary)] hover:bg-[var(--pf-soft)]"
                >
                  <ShieldCheck size={18} className="shrink-0 text-[var(--pf-muted)] group-hover:text-[var(--pf-primary)] transition-transform duration-200 group-hover:scale-110" />
                  <span className="text-[13px] text-left flex-1 whitespace-nowrap">
                    ระบบส่วนกลาง
                  </span>
                  <ExternalLink size={14} className="shrink-0 text-[var(--pf-muted)] group-hover:text-[var(--pf-primary)] opacity-70" />
                </a>
              )}
              <button
                type="button"
                onClick={handleOpenCoop}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all duration-200 group text-[var(--pf-text-secondary)] hover:text-[var(--pf-primary)] hover:bg-[var(--pf-soft)]"
              >
                <Building size={18} className="shrink-0 text-[var(--pf-muted)] group-hover:text-[var(--pf-primary)] transition-transform duration-200 group-hover:scale-110" />
                <span className="text-[13px] text-left flex-1 whitespace-nowrap">
                  ระบบฝึกประสบการณ์วิชาชีพ
                </span>
                <ExternalLink size={14} className="shrink-0 text-[var(--pf-muted)] group-hover:text-[var(--pf-primary)] opacity-70" />
              </button>
              {logoutError && (
                <p className="px-4 pt-1 text-xs text-rose-600">{logoutError}</p>
              )}
            </div>
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-6 md:p-8 min-h-[calc(100vh-4rem)] overflow-y-auto">
          <div className="max-w-7xl mx-auto space-y-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default Layout;
