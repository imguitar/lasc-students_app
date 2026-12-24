import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, LogOut, X } from 'lucide-react';
import './ConfirmDialog.css';

/** Reusable theme-aware confirmation modal for profile-frontend (Light & Dark aware). */
export default function ConfirmDialog({
  open,
  title = 'ยืนยันการทำรายการ',
  message = '',
  confirmLabel = 'ยืนยัน',
  cancelLabel = 'ยกเลิก',
  danger = true,
  busy = false,
  error = '',
  icon: Icon = LogOut,
  onConfirm,
  onClose,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  const node = (
    <div
      className="pf-confirm-backdrop"
      onClick={() => { if (!busy) onClose?.(); }}
    >
      <div
        className="pf-confirm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pf-confirm-title"
        aria-busy={busy}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pf-confirm-accent" aria-hidden="true" />
        <button
          type="button"
          className="pf-confirm-close"
          aria-label="ปิดหน้าต่าง"
          disabled={busy}
          onClick={() => onClose?.()}
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className={`pf-confirm-icon${danger ? ' is-danger' : ''}`} aria-hidden="true">
          <Icon size={24} strokeWidth={2} />
        </div>

        <h3 id="pf-confirm-title" className="pf-confirm-title">{title}</h3>
        {message && <p className="pf-confirm-message">{message}</p>}
        {error && <p className="pf-confirm-error" role="alert">{error}</p>}

        <div className="pf-confirm-actions">
          <button
            type="button"
            className="pf-confirm-btn-cancel"
            disabled={busy}
            onClick={() => onClose?.()}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`pf-confirm-btn-confirm${danger ? ' is-danger' : ''}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? (
              <>
                <LoaderCircle size={16} className="pf-confirm-spin" aria-hidden="true" />
                <span>กำลังดำเนินการ...</span>
              </>
            ) : (
              <span>{confirmLabel}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
