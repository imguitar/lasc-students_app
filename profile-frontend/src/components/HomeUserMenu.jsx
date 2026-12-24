import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Home, LayoutDashboard, LogOut, Settings, UserCircle } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

const ROLE_LABELS = {
  admin: 'ผู้ดูแลระบบ',
  teacher: 'อาจารย์',
  advisor: 'อาจารย์',
  student: 'นักศึกษา',
  alumni: 'ศิษย์เก่า',
};

/** ชื่อ-นามสกุลไม่รวมคำนำหน้า */
export const displayNameOf = (user) => (
  [user?.profile?.firstname || user?.firstName, user?.profile?.lastname || user?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim()
  || user?.name
  || user?.username
  || 'ผู้ใช้'
);

/** ป้ายตำแหน่งที่ตรงกันทั้งหน้า Home และ Dashboard */
export const roleLabelOf = (user) => (
  user?.is_department_head
    ? 'ประธานสาขา'
    : ROLE_LABELS[user?.role] || 'ผู้ใช้'
);

// สระหน้า (เ แ โ ใ ไ) ไม่ใช่อักษรย่อ
const initialOf = (text = '') => String(text).replace(/^[เ-ไ]/, '').charAt(0).toUpperCase();

export const initialsOf = (user) => {
  const first = user?.profile?.firstname || user?.firstName || '';
  const last = user?.profile?.lastname || user?.lastName || '';
  return (initialOf(first) + initialOf(last)) || initialOf(displayNameOf(user)) || 'U';
};

/** เมนูผู้ใช้กลาง ใช้ร่วมกันทั้งหน้า Home และ Dashboard */
export default function HomeUserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const name = displayNameOf(user);
  const initials = initialsOf(user);
  const roleLabel = roleLabelOf(user);
  const studentCode = user?.student_id || (['student', 'alumni'].includes(user?.role) ? user?.username : '');

  const handleOpenLogoutConfirm = () => {
    setOpen(false);
    setError('');
    setConfirmOpen(true);
  };

  const handleConfirmLogout = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onLogout();
      setConfirmOpen(false);
    } catch (failure) {
      setError(failure.response?.data?.message || 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="pf-user"
      ref={rootRef}
      onBlur={(event) => {
        if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="pf-user-trigger"
        aria-label={`เมนูผู้ใช้ ${name}`}
        aria-expanded={open}
        aria-controls="pf-user-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="pf-user-avatar" aria-hidden="true">{initials}</span>
        <span className="pf-user-info">
          <span className="pf-user-name">{name}</span>
          <span className="pf-user-role-badge">{roleLabel}</span>
        </span>
        <ChevronDown className="pf-user-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div id="pf-user-menu" className="pf-user-menu">
          <div className="pf-user-head">
            <strong>{name}</strong>
            <div className="pf-user-head-meta">
              <span className="pf-user-role-badge">{roleLabel}</span>
              {studentCode && <span>{studentCode}</span>}
            </div>
          </div>
          <Link to="/" onClick={() => setOpen(false)}><Home aria-hidden="true" />หน้าแรก</Link>
          <Link to="/dashboard" onClick={() => setOpen(false)}><LayoutDashboard aria-hidden="true" />แดชบอร์ด</Link>
          <Link to="/profile" onClick={() => setOpen(false)}><UserCircle aria-hidden="true" />โปรไฟล์ของฉัน</Link>
          {user.account_url && !['student', 'alumni'].includes(user.role) && <a href={user.account_url}><Settings aria-hidden="true" />ตั้งค่าบัญชี</a>}
          <button type="button" className="pf-user-logout" onClick={handleOpenLogoutConfirm} disabled={busy}>
            <LogOut aria-hidden="true" />ออกจากระบบ
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="ยืนยันการออกจากระบบ"
        message="คุณต้องการออกจากระบบฐานข้อมูลนักศึกษาใช่หรือไม่?"
        confirmLabel="ออกจากระบบ"
        cancelLabel="ยกเลิก"
        danger
        busy={busy}
        error={error}
        onConfirm={handleConfirmLogout}
        onClose={() => { if (!busy) setConfirmOpen(false); }}
      />
    </div>
  );
}
