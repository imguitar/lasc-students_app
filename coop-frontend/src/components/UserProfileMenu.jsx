import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  User,
  LogOut,
  FileText,
  CalendarCheck,
  KeyRound,
  Settings,
} from 'lucide-react';
import { logout } from '../utils/sso';
import { isOffice, roleLabel } from '../utils/roles';

// รหัสย่อสาขาวิชา — ตรงกับ DEPARTMENT_SHORT_MAP ฝั่ง backend (helpers.js)
const DEPARTMENT_SHORT_CODES = [
  ['สาขาวิชาวิทยาการคอมพิวเตอร์', 'CS'],
  ['สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล', 'CT'],
  ['สาขาวิชาสาธารณสุขชุมชน', 'PH'],
  ['สาขาวิชาวิทยาศาสตร์การกีฬา', 'SS'],
  ['สาขาวิชาเทคโนโลยีการเกษตร', 'AG'],
  ['สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร', 'FT'],
  ['สาขาวิชาอาชีวอนามัยและความปลอดภัย', 'OSH'],
  ['สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์', 'SE'],
  ['สาขาวิชาวิศวกรรมโลจิสติกส์', 'LE'],
  ['สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม', 'IE'],
  ['สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ', 'PD'],
  ['สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม', 'CA'],
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (val) => typeof val === 'string' && UUID_RE.test(val.trim());

const UserProfileMenu = ({ user: propUser, compact = false } = {}) => {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const [user, setUser] = useState(() => {
    if (propUser) return propUser;
    try {
      const rawUser = localStorage.getItem('user');
      return rawUser ? JSON.parse(rawUser) : null;
    } catch {
      return null;
    }
  });
  const [open, setOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    const handleExternalLogoutConfirm = () => {
      setOpen(false);
      setIsLoggingOut(false);
      setIsLogoutModalOpen(true);
    };
    window.addEventListener('request-logout-confirm', handleExternalLogoutConfirm);
    return () => window.removeEventListener('request-logout-confirm', handleExternalLogoutConfirm);
  }, []);

  useEffect(() => {
    if (!isLogoutModalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isLoggingOut) {
        setIsLogoutModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLogoutModalOpen, isLoggingOut]);

  useEffect(() => {
    if (propUser) {
      setUser(propUser);
    }
  }, [propUser]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleCloseOther = (e) => {
      if (e.detail !== 'profile') {
        setOpen(false);
      }
    };
    window.addEventListener('close-navbar-dropdown', handleCloseOther);
    return () => window.removeEventListener('close-navbar-dropdown', handleCloseOther);
  }, []);

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        window.dispatchEvent(new CustomEvent('close-navbar-dropdown', { detail: 'profile' }));
      }
      return next;
    });
  };

  const handleLogoutClick = () => {
    setOpen(false);
    setIsLoggingOut(false);
    setIsLogoutModalOpen(true);
  };

  const handleConfirmLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    const ok = await logout({ minDelayMs: 900 });
    if (!ok) setIsLoggingOut(false);
  };

  const handleCancelLogout = () => {
    if (isLoggingOut) return;
    setIsLogoutModalOpen(false);
  };

  const getMajorLabel = (u) => {
    if (u?.major_short) return u.major_short;
    const raw = String(u?.major || u?.department || u?.department_name || '').trim();
    if (raw) {
      const normalized = raw.replace(/สาขาวิชา/g, '').replace(/\s+/g, '');
      const matched = DEPARTMENT_SHORT_CODES.find(([full]) =>
        full.replace(/สาขาวิชา/g, '').replace(/\s+/g, '') === normalized);
      if (matched) return matched[1];
      if (raw.toLowerCase().includes('software') || raw.includes('ซอฟต์แวร์')) return 'SE';
      if (raw.includes('โลจิสติกส์')) return 'LE';
      if (raw.toLowerCase().includes('computer') || raw.includes('คอมพิวเตอร์')) return 'CS';
    }
    if (u?.department_code && !/^dept-/i.test(u.department_code)) return u.department_code;
    return '';
  };

  const getProfileLink = () => {
    if (isOffice(user?.role)) return '/admin-dashboard/profile';
    if (user?.role === 'advisor' || user?.role === 'teacher') return '/advisor-dashboard/profile';
    if (user?.role === 'student') return '/dashboard/profile';
    return null;
  };

  const getSettingsLink = () => {
    if (isOffice(user?.role)) return '/admin-dashboard/settings';
    if (user?.role === 'advisor' || user?.role === 'teacher') return '/advisor-dashboard/settings';
    return '/dashboard/settings';
  };

  const profileLink = getProfileLink();
  const userRole = String(
    user?.role || localStorage.getItem('userRole') || localStorage.getItem('role') || 'student'
  ).toLowerCase();
  const isStudent = userRole === 'student';
  const displayName =
    user?.name ||
    user?.full_name ||
    (user?.profile?.firstname
      ? `${user.profile.firstname} ${user.profile.lastname || ''}`.trim()
      : '') ||
    user?.username ||
    'นายอภิชาติ กรมพันธ์';

  const rawId = isStudent
    ? (user?.studentId || user?.student_id || user?.student_code || user?.username)
    : (user?.advisor_code || user?.staff_code || user?.employee_code || user?.username);
  const displayCode = rawId && !isUuid(rawId) ? rawId : '';

  // ตัวอักษร Avatar อิงตามตัวแรกของชื่อ เช่น "น" ตามรูปอ้างอิง 100%
  const avatarLetter = (
    user?.name?.trim()?.charAt(0) ||
    user?.profile?.firstname?.trim()?.charAt(0) ||
    user?.firstname?.trim()?.charAt(0) ||
    displayName?.trim()?.charAt(0) ||
    'น'
  );

  const handleMenuClick = (action) => {
    setOpen(false);
    if (action === 'my-requests') {
      navigate('/dashboard/my-requests');
    } else if (action === 'daily-reports') {
      navigate('/dashboard/daily-reports');
    } else if (action === 'profile') {
      if (profileLink) navigate(profileLink);
      else navigate('/dashboard/profile');
    } else if (action === 'password') {
      if (profileLink) navigate(`${profileLink}?action=password`);
      else navigate('/dashboard/profile?action=password');
    } else if (action === 'settings') {
      navigate(getSettingsLink());
    }
  };

  return (
    <div className="relative inline-flex items-center" ref={containerRef}>
      {/* 2. ปุ่มแคปซูลโปรไฟล์ด้านนอก (Responsive Profile Trigger / Compact mode) */}
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="โปรไฟล์ผู้ใช้งาน"
        className={
          compact
            ? `h-9 w-9 rounded-full transition cursor-pointer focus:outline-none flex items-center justify-center p-0 border-none outline-none ${
                open ? 'ring-2 ring-violet-400 ring-offset-1' : 'hover:opacity-90'
              }`
            : `flex items-center rounded-full bg-[var(--coop-surface)] p-0.5 sm:py-1 sm:pl-1 sm:pr-3.5 shadow-xs transition cursor-pointer focus:outline-none border ${
                open ? 'border-[var(--coop-primary-soft-border)]' : 'border-[var(--coop-border)] hover:border-[var(--coop-border)]'
              }`
        }
        style={
          compact
            ? { border: 'none', background: 'transparent', padding: 0 }
            : {
                // ความหนาขอบคงที่ 1px เพื่อไม่ให้แคปซูลขยับตอนเปิด-ปิด — เน้นสถานะเปิดด้วยเงาวงแหวนแทน
                borderColor: open ? 'var(--coop-primary-soft-border)' : 'var(--coop-border)',
                borderWidth: '1px',
                borderStyle: 'solid',
                boxShadow: open ? '0 0 0 1px #c4b5fd' : undefined,
              }
        }
      >
        <div
          className={`${compact ? 'h-9 w-9 min-w-[36px] min-h-[36px]' : 'h-8 w-8 min-w-[32px] min-h-[32px]'} shrink-0 rounded-full text-white font-bold text-xs flex items-center justify-center shadow-xs`}
          style={{ background: 'linear-gradient(135deg, #4c1d95 0%, var(--coop-primary) 100%)' }}
        >
          {avatarLetter}
        </div>
        {!compact && (
          <>
            <span className="hidden sm:inline-block text-xs font-semibold text-[var(--coop-text-secondary)] ml-2 mr-1.5 max-w-[120px] truncate">
              {displayName}
            </span>
            {open ? (
              <ChevronUp className="w-3.5 h-3.5 text-[var(--coop-muted)] hidden sm:inline-block shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--coop-muted)] hidden sm:inline-block shrink-0" />
            )}
          </>
        )}
      </button>

      {/* 3. การ์ด Dropdown Menu เมนูโปรไฟล์ (เมื่อคลิกเปิด) */}
      {open && (
        <div
          className="user-dropdown-menu fixed sm:absolute right-3 sm:right-0 top-16 sm:top-12.5 z-50 w-72 rounded-[24px] border border-[var(--coop-border)] bg-[var(--coop-modal-bg)] p-2.5 shadow-[var(--coop-shadow-lg)] text-left"
        >
          {/* ข้อมูลส่วนหัว: Avatar squircle ฝั่งซ้าย และข้อมูลฝั่งขวา (flex-row) */}
          <div className="flex flex-row items-center gap-3 p-2 mb-1 text-left">
            <div
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-[16px] text-white font-bold text-base flex items-center justify-center shrink-0 shadow-xs"
              style={{ background: 'linear-gradient(135deg, #4c1d95 0%, var(--coop-primary) 100%)' }}
            >
              {avatarLetter}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <div className="text-sm font-bold text-[var(--coop-text)] leading-snug truncate">
                {displayName}
              </div>
              {displayCode && (
                <div className="text-xs text-[var(--coop-muted)] font-normal mt-0.5">
                  รหัส: {displayCode}
                </div>
              )}
              <div className="flex flex-row items-center gap-1.5 mt-1.5">
                <span className="bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-[var(--coop-primary-soft-border)] rounded-lg text-[10px] font-bold px-2 py-0.5">
                  {roleLabel(user?.role)}
                </span>
                {getMajorLabel(user) && (
                  <span className="bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] border border-[var(--coop-border)] rounded-lg text-[10px] font-bold px-2 py-0.5">
                    {getMajorLabel(user)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--coop-border)] my-1" />

          {/* รายการเมนูสำหรับระบบฝึกงาน */}
          <div className="space-y-0.5 py-0.5">
            {/* เมนูเฉพาะนักศึกษาเท่านั้น — ซ่อนสำหรับ admin / advisor / teacher */}
            {isStudent && (
              <>
                <button
                  type="button"
                  onClick={() => handleMenuClick('my-requests')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--coop-text-secondary)] hover:bg-[var(--coop-primary-soft)] hover:text-[var(--coop-primary)] rounded-xl transition cursor-pointer text-left border-0 bg-transparent outline-none"
                  style={{ border: 'none', background: 'transparent' }}
                >
                  <FileText className="w-4 h-4 text-[var(--coop-muted)] shrink-0" />
                  <span>คำร้องของฉัน</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleMenuClick('daily-reports')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--coop-text-secondary)] hover:bg-[var(--coop-primary-soft)] hover:text-[var(--coop-primary)] rounded-xl transition cursor-pointer text-left border-0 bg-transparent outline-none"
                  style={{ border: 'none', background: 'transparent' }}
                >
                  <CalendarCheck className="w-4 h-4 text-[var(--coop-muted)] shrink-0" />
                  <span>รายงานการฝึกงานประจำวัน</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => handleMenuClick('profile')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--coop-text-secondary)] hover:bg-[var(--coop-primary-soft)] hover:text-[var(--coop-primary)] rounded-xl transition cursor-pointer text-left border-0 bg-transparent outline-none"
              style={{ border: 'none', background: 'transparent' }}
            >
              <User className="w-4 h-4 text-[var(--coop-muted)] shrink-0" />
              <span>โปรไฟล์ส่วนตัว</span>
            </button>

            <button
              type="button"
              onClick={() => handleMenuClick('settings')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--coop-text-secondary)] hover:bg-[var(--coop-primary-soft)] hover:text-[var(--coop-primary)] rounded-xl transition cursor-pointer text-left border-0 bg-transparent outline-none"
              style={{ border: 'none', background: 'transparent' }}
            >
              <Settings className="w-4 h-4 text-[var(--coop-muted)] shrink-0" />
              <span>ตั้งค่าการแจ้งเตือน</span>
            </button>

            <button
              type="button"
              onClick={() => handleMenuClick('password')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--coop-text-secondary)] hover:bg-[var(--coop-primary-soft)] hover:text-[var(--coop-primary)] rounded-xl transition cursor-pointer text-left border-0 bg-transparent outline-none"
              style={{ border: 'none', background: 'transparent' }}
            >
              <KeyRound className="w-4 h-4 text-[var(--coop-muted)] shrink-0" />
              <span>เปลี่ยนรหัสผ่าน</span>
            </button>
          </div>

          {/* เส้นคั่นก่อนออกจากระบบ */}
          <div className="border-t border-[var(--coop-border)] my-1.5" />

          {/* ปุ่มล่างสุด: "ออกจากระบบ" */}
          <button
            type="button"
            onClick={handleLogoutClick}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[var(--coop-danger)] hover:bg-[var(--coop-danger-bg)] rounded-xl transition cursor-pointer text-left border-0 bg-transparent outline-none"
            style={{ border: 'none', background: 'transparent' }}
          >
            <LogOut className="w-4 h-4 text-[var(--coop-danger)] shrink-0" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      )}

      {/* Logout Confirmation Dialog (รองรับ Light/Dark เต็มรูปแบบ + วงแหวนหมุนคู่แบบ LASC ERP) */}
      {isLogoutModalOpen && createPortal(
        <div className="logout-modal-backdrop" onClick={handleCancelLogout}>
          <div
            className={`logout-modal-card${isLoggingOut ? ' is-logging-out' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-modal-title"
            aria-busy={isLoggingOut}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="logout-modal-accent" aria-hidden="true" />

            <div className={`logout-modal-icon-stage${isLoggingOut ? ' is-spinning' : ''}`} aria-hidden="true">
              {isLoggingOut && (
                <>
                  <svg className="logout-modal-orbit logout-modal-orbit-outer" viewBox="0 0 120 120" focusable="false">
                    <defs>
                      <linearGradient id="logout-arc-outer" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" className="logout-arc-stop-a" />
                        <stop offset="55%" className="logout-arc-stop-b" />
                        <stop offset="100%" className="logout-arc-stop-c" />
                      </linearGradient>
                    </defs>
                    <circle className="logout-modal-track" cx="60" cy="60" r="54" />
                    <circle className="logout-modal-arc" cx="60" cy="60" r="54" stroke="url(#logout-arc-outer)" pathLength="100" strokeDasharray="30 70" />
                  </svg>
                  <svg className="logout-modal-orbit logout-modal-orbit-inner" viewBox="0 0 120 120" focusable="false">
                    <defs>
                      <linearGradient id="logout-arc-inner" x1="1" y1="0" x2="0" y2="1">
                        <stop offset="0%" className="logout-arc-stop-a" />
                        <stop offset="60%" className="logout-arc-stop-b" />
                        <stop offset="100%" className="logout-arc-stop-c" />
                      </linearGradient>
                    </defs>
                    <circle className="logout-modal-track" cx="60" cy="60" r="43" />
                    <circle className="logout-modal-arc" cx="60" cy="60" r="43" stroke="url(#logout-arc-inner)" pathLength="100" strokeDasharray="20 80" />
                  </svg>
                </>
              )}
              <div className="logout-modal-icon">
                <LogOut className="w-6 h-6" strokeWidth={2.1} />
              </div>
            </div>

            <h3 id="logout-modal-title" className="logout-modal-title">
              {isLoggingOut ? 'กำลังออกจากระบบ...' : 'ยืนยันการออกจากระบบ'}
            </h3>
            <p className="logout-modal-desc" role={isLoggingOut ? 'status' : undefined}>
              {isLoggingOut
                ? 'กรุณารอสักครู่ ระบบกำลังล้างเซสชันของคุณ'
                : 'คุณต้องการออกจากระบบการฝึกประสบการณ์วิชาชีพใช่หรือไม่?'}
            </p>

            <div className="logout-modal-actions">
              <button
                type="button"
                onClick={handleCancelLogout}
                disabled={isLoggingOut}
                className="logout-btn-cancel"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                disabled={isLoggingOut}
                className="logout-btn-confirm"
              >
                <LogOut className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
                <span>{isLoggingOut ? 'กำลังออก...' : 'ออกจากระบบ'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default UserProfileMenu;
