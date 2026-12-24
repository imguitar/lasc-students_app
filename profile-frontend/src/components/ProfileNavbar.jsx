import React from 'react';
import { Link } from 'react-router-dom';
import { LayoutDashboard, LogIn, Menu, UserCircle, X } from 'lucide-react';
import { BASE_PATH } from '../services/api';
import NotificationBell from './NotificationBell';
import HomeUserMenu from './HomeUserMenu';

/** หน้าหลักตามสิทธิ์: นักศึกษา/ศิษย์เก่าไปโปรไฟล์ บุคลากรไปแดชบอร์ด */
export const mainPageOf = (user) => (
  ['student', 'alumni'].includes(user?.role)
    ? { to: '/profile', label: 'โปรไฟล์', icon: UserCircle }
    : { to: '/dashboard', label: 'แดชบอร์ด', icon: LayoutDashboard }
);

/**
 * Navbar กลางของระบบฐานข้อมูลนักศึกษา ใช้ร่วมกันทั้งหน้า Home และหน้า Dashboard
 * เพื่อให้โลโก้ ขนาดฟอนต์ สีม่วงคำเน้น Avatar ป้ายตำแหน่ง กระดิ่งแจ้งเตือน และปุ่มสลับธีมตรงกัน 100%
 */
export default function ProfileNavbar({
  user,
  contained = false,
  showShortcut = false,
  showMenuToggle = false,
  sidebarOpen = false,
  onToggleSidebar,
  onLogin,
  onLogout,
}) {
  const mainPage = user ? mainPageOf(user) : null;
  const MainIcon = mainPage?.icon;

  return (
    <header className="pf-navbar">
      <div className={`pf-navbar-inner${contained ? ' is-contained' : ''}`}>
        <div className="pf-navbar-left">
          {showMenuToggle && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="pf-nav-menu-btn"
              aria-label={sidebarOpen ? 'ปิดเมนู' : 'เปิดเมนู'}
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
            </button>
          )}

          <Link to="/" className="pf-brand" aria-label="หน้าแรกระบบฐานข้อมูลนักศึกษา">
            <img
              src={`${BASE_PATH}/logo.png`}
              alt=""
              width="38"
              height="38"
              className="pf-brand-logo"
              onError={(e) => {
                if (!e.currentTarget.dataset.fallback) {
                  e.currentTarget.dataset.fallback = '1';
                  e.currentTarget.src = `${BASE_PATH}/LASC-SSKRU-1.png`;
                }
              }}
            />
            <span className="pf-brand-text">
              <span className="pf-brand-title">
                ระบบฐานข้อมูล<span className="pf-brand-accent">นักศึกษา</span>
              </span>
              <span className="pf-brand-sub">คณะศิลปศาสตร์และวิทยาศาสตร์</span>
            </span>
          </Link>
        </div>

        <div className="pf-navbar-right">
          {user ? (
            <>
              <NotificationBell />
              {showShortcut && mainPage && MainIcon && (
                <Link to={mainPage.to} className="pf-nav-btn pf-nav-shortcut">
                  <MainIcon size={16} aria-hidden="true" />
                  <span>{mainPage.label}</span>
                </Link>
              )}
              <HomeUserMenu user={user} onLogout={onLogout} />
            </>
          ) : (
            <button type="button" onClick={onLogin} className="pf-nav-btn">
              <LogIn size={16} aria-hidden="true" />
              <span>เข้าสู่ระบบ</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
