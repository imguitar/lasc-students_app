import { Loader2 } from 'lucide-react';

/**
 * ชุดปุ่มมาตรฐานสำหรับ Modal / Dialog / Drawer form ทั้งระบบ
 * - รูปทรง rounded-xl (12px) สูง 44px (h-11) ตัวอักษร text-sm font-semibold
 * - ปุ่มยืนยันมี 3 โทน: approve (เขียว), confirm (ม่วง), danger (แดง)
 * - ปุ่มยกเลิกเป็นพื้นขาวเทา ขอบบาง hover เป็นม่วงอ่อน
 * - บนมือถือ (< 768px) เรียงเป็น 2 คอลัมน์เท่ากัน, บน desktop ชิดขวา
 */

const BASE =
  'h-11 min-w-[100px] px-5 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 ' +
  'transition-colors duration-200 cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2';

const TONES = {
  approve: {
    className: 'border-0 text-white bg-[var(--coop-success-solid)] hover:bg-[var(--coop-success-solid-hover)] active:bg-[var(--coop-success-solid-hover)] shadow-sm',
  },
  confirm: {
    className: 'border-0 text-white bg-violet-600 hover:bg-violet-700 active:bg-violet-800 shadow-sm',
  },
  danger: {
    className: 'border-0 text-white bg-[var(--coop-danger-solid)] hover:bg-[var(--coop-danger-solid-hover)] active:bg-[var(--coop-danger-solid-hover)] shadow-sm',
  },
};

const CANCEL_CLASS =
  'border border-solid border-[var(--coop-border)] bg-[var(--coop-surface)] text-[var(--coop-text-secondary)] shadow-sm hover:bg-[var(--coop-surface-hover)] hover:text-[var(--coop-text)] active:bg-[var(--coop-surface-hover)]';

export const ModalCancelButton = ({ children = 'ยกเลิก', className = '', ...props }) => (
  <button type="button" className={`${BASE} ${CANCEL_CLASS} ${className}`} {...props}>
    {children}
  </button>
);

export const ModalConfirmButton = ({ tone = 'confirm', loading = false, children = 'ยืนยัน', className = '', disabled, ...props }) => {
  const t = TONES[tone] || TONES.confirm;
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`${BASE} ${t.className} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      {children}
    </button>
  );
};

/** กล่องจัดวางปุ่ม: children ควรเป็น [ปุ่มยกเลิก, ปุ่มยืนยัน] */
export const ModalActions = ({ children, className = '' }) => (
  <div
    className={`grid grid-cols-2 gap-3 w-full pt-4 mt-2 border-t border-[var(--coop-border)] [&>:only-child]:col-span-2 md:flex md:w-auto md:ml-auto md:justify-end ${className}`}
  >
    {children}
  </div>
);

export default ModalActions;
