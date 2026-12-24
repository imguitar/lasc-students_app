import React from 'react';

/**
 * ปุ่มมาตรฐานของระบบ (สเปก 2.1) — สูง 44px, มุม rounded-xl, ตัวอักษร 14px ตัวหนาปานกลาง
 * variant:
 *  - primary   ปุ่มยืนยันหลัก (ไล่เฉดม่วง)
 *  - success   ปุ่มยืนยัน/อนุมัติ (ไล่เฉดเขียวมรกต)
 *  - secondary ปุ่มยกเลิก/ปิด (พื้นเทาอ่อน กรอบเทา)
 *  - danger    ปุ่มปฏิเสธ/ลบ (ไล่เฉดแดง)
 */
const VARIANTS = {
  primary:
    'bg-violet-600 text-white border-0 shadow-sm hover:bg-violet-700 active:bg-violet-800',
  success:
    'bg-emerald-600 text-white border-0 shadow-sm hover:bg-emerald-700 active:bg-emerald-800',
  secondary:
    'border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-nested)] text-[var(--coop-text-secondary)] shadow-sm hover:bg-[var(--coop-surface-hover)] hover:border-[var(--coop-border-strong)] hover:text-[var(--coop-text)]',
  danger:
    'bg-rose-600 text-white border-0 shadow-sm hover:bg-rose-700 active:bg-rose-800',
};

const BASE =
  'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl text-sm font-medium cursor-pointer ' +
  'transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed';

const Button = ({
  variant = 'primary',
  type = 'button',
  icon: Icon,
  loading = false,
  fullWidth = false,
  className = '',
  children,
  disabled,
  ...rest
}) => (
  <button
    type={type}
    disabled={disabled || loading}
    className={`${BASE} ${VARIANTS[variant] || VARIANTS.primary} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
    {...rest}
  >
    {loading ? (
      <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden="true" />
    ) : (
      Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
    )}
    {children}
  </button>
);

export default Button;
