import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { X, LogOut, LogIn, Phone, Mail, ExternalLink } from 'lucide-react';
import DateTimeIndicator from './DateTimeIndicator';
import { ThemeSwitchRow } from './ThemeToggle';
import FacebookIcon from './icons/FacebookIcon';
import { useContactInfo, normalizeFacebookHref } from '../utils/useContactInfo';

/**
 * Drawer เมนูเต็มจอสำหรับจอ < 1024px (เลื่อนเข้าจากขวา) — ใช้ร่วมกันทั้งหน้า Home และ Dashboard
 * รองรับทั้ง Light/Dark Mode ด้วย CSS Variables ของ coop-frontend (--coop-*)
 * items: [{ key, label, Icon, to?, active?, onClick? }]
 * extraSection?: { title: string, items: [{ key, label, Icon, href, onClick? }] }
 */
const MobileNavDrawer = ({ isOpen, onClose, user, roleLabel, subline, items, extraSection, onLogout, onLogin }) => {
  const contact = useContactInfo();

  useEffect(() => {
    document.body.classList.toggle('m-drawer-open', Boolean(isOpen));
    return () => document.body.classList.remove('m-drawer-open');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const name =
    user?.name ||
    user?.full_name ||
    (user?.profile?.firstname ? `${user.profile.firstname} ${user.profile.lastname || ''}`.trim() : '') ||
    user?.username ||
    '';
  const initial = name.trim().charAt(0) || 'ผ';
  const facebookHref = normalizeFacebookHref(contact.facebook_url);

  return (
    <div
      className={`m-drawer ${isOpen ? 'open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="เมนูนำทาง"
      aria-hidden={!isOpen}
    >
      <div className="m-drawer-head flex items-center justify-between h-14 px-4 shrink-0">
        <span className="m-drawer-title text-base font-bold tracking-tight">เมนู</span>
        <button type="button" onClick={onClose} className="m-drawer-close" aria-label="ปิดเมนู">
          <X className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-4 space-y-4">
        {user && (
          <div className="m-drawer-card flex items-center gap-3.5 p-3.5 min-w-0">
            <div className="m-drawer-avatar w-11 h-11 min-w-[44px] text-base flex items-center justify-center shrink-0">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="m-0 text-sm font-semibold truncate m-drawer-name">{name || 'ผู้ใช้งาน'}</p>
              {roleLabel && (
                <span className="m-drawer-role inline-flex items-center mt-1 px-2 py-0.5 text-[11px] font-medium">
                  {roleLabel}
                </span>
              )}
              {subline && <p className="m-0 mt-1 text-xs truncate m-drawer-sub">{subline}</p>}
            </div>
          </div>
        )}

        <div className="m-drawer-controls overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-center">
            <DateTimeIndicator className="w-full justify-center" />
          </div>
          <div className="m-drawer-controls-divider">
            <ThemeSwitchRow />
          </div>
        </div>

        <nav className="flex flex-col gap-1" aria-label="เมนูหลัก">
          {items.map((item) => {
            const { key, label, to, active, onClick } = item;
            const Icon = item.Icon;
            const className = `m-drawer-link ${active ? 'is-active' : ''} w-full flex items-center gap-3 min-h-[46px] px-3.5 no-underline text-sm min-w-0 text-left cursor-pointer`;
            return to ? (
              <Link key={key} to={to} onClick={onClose} className={className} aria-current={active ? 'page' : undefined}>
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </Link>
            ) : (
              <button
                key={key}
                type="button"
                onClick={() => {
                  onClose();
                  if (onClick) onClick();
                }}
                className={className}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        {extraSection?.items?.length > 0 && (
          <div className="m-drawer-section pt-4">
            <p className="m-0 mb-2 px-3.5 text-[11px] font-semibold tracking-wide m-drawer-section-title">
              {extraSection.title}
            </p>
            <div className="flex flex-col gap-1">
              {extraSection.items.map((item) => {
                const { key, label, href, onClick } = item;
                const Icon = item.Icon;
                return (
                  <a
                    key={key}
                    href={href}
                    onClick={(e) => {
                      const isModified = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
                      if (!isModified) onClose();
                      if (onClick) onClick(e);
                    }}
                    className="m-drawer-link w-full flex items-center justify-between gap-3 min-h-[46px] px-3.5 no-underline text-sm min-w-0 text-left cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                      <span className="truncate">{label}</span>
                    </span>
                    <ExternalLink className="w-4 h-4 shrink-0 m-drawer-sub" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </div>
        )}

        <div className="m-drawer-card p-3.5">
          <p className="m-0 mb-2 text-[11px] font-semibold tracking-wide m-drawer-section-title">ติดต่อคณะ</p>
          <div className="flex flex-col gap-2 text-xs min-w-0 m-drawer-contact">
            <span className="inline-flex items-center gap-2 min-w-0">
              <Phone className="w-3.5 h-3.5 shrink-0 m-drawer-accent" aria-hidden="true" />
              <span className="truncate">{contact.phone || '02-XXX-XXXX'}</span>
            </span>
            <span className="inline-flex items-center gap-2 min-w-0">
              <Mail className="w-3.5 h-3.5 shrink-0 m-drawer-accent" aria-hidden="true" />
              <span className="truncate">{contact.email || 'contact@example.com'}</span>
            </span>
            {facebookHref && (
              <a
                href={facebookHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-w-0 no-underline"
              >
                <FacebookIcon className="w-3.5 h-3.5 shrink-0 m-drawer-accent" />
                <span className="truncate">{contact.facebook_name || 'Facebook'}</span>
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="m-drawer-foot sticky bottom-0 shrink-0 px-4 pt-3" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
        {user ? (
          <button
            type="button"
            onClick={onLogout}
            data-skip-logout-confirm="1"
            className="m-drawer-logout w-full min-h-[44px] flex items-center justify-center gap-2 text-sm font-medium cursor-pointer"
          >
            <LogOut className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
            ออกจากระบบ
          </button>
        ) : (
          <button
            type="button"
            onClick={onLogin}
            className="m-drawer-login w-full min-h-[44px] flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer"
          >
            <LogIn className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
            เข้าสู่ระบบ
          </button>
        )}
      </div>
    </div>
  );
};

export default MobileNavDrawer;
