import React from 'react';
import { TextField, InputAdornment } from '@mui/material';
import { Lock, Pencil } from 'lucide-react';

/**
 * ช่องข้อมูลโปรไฟล์มาตรฐาน (นักศึกษา / อาจารย์ / ผู้ดูแลระบบ)
 * - locked   : ข้อมูลจากระบบทะเบียน/SSO แก้ไขไม่ได้ -> พื้นเทาจาง ตัวอักษรหม่น ไอคอน Lock
 * - editable : ช่องที่แก้ได้ -> พื้นขาว ขอบชัด ป้าย "แก้ไขได้"; เมื่อ editing ขอบเป็นม่วง + ring
 */
// สไตล์ช่องข้อมูลของหน้านี้ (Clean Violet)
// - locked   : ข้อมูลจากระบบทะเบียน แก้ไขไม่ได้ -> พื้นเทาจาง ตัวอักษรหม่น เคอร์เซอร์ห้าม + ไอคอน Lock
// - editable : ช่องที่แก้ได้ (เบอร์โทร/ที่อยู่) -> พื้นขาว ตัวอักษรเข้ม ขอบชัด; เมื่อกดแก้ไขขอบเป็นม่วง + ring
// ต้องใช้ !important เพราะ index.css ตั้งสไตล์ .MuiOutlinedInput-root ทั้งระบบด้วย !important
const baseRoot = {
  borderRadius: '12px !important',
  fontSize: '0.9rem !important',
  transition: 'box-shadow 0.15s ease, border-color 0.15s ease !important',
};

const lockedSx = {
  '& .MuiOutlinedInput-root': {
    ...baseRoot,
    backgroundColor: 'var(--coop-surface-nested) !important',
    opacity: 0.85,
    cursor: 'not-allowed',
    boxShadow: 'none !important',
    '& fieldset': { borderColor: 'var(--coop-border) !important' },
    '&:hover fieldset': { borderColor: 'var(--coop-border) !important' },
    '&.Mui-focused': { backgroundColor: 'var(--coop-surface-nested) !important', boxShadow: 'none !important' },
    '&.Mui-focused fieldset': { borderColor: 'var(--coop-border) !important', borderWidth: '1px !important' },
  },
  '& .MuiInputBase-input': { color: 'var(--coop-muted) !important', WebkitTextFillColor: 'var(--coop-muted)', cursor: 'not-allowed', textOverflow: 'ellipsis' },
};

const editableSx = (editing) => ({
  '& .MuiOutlinedInput-root': {
    ...baseRoot,
    backgroundColor: 'var(--coop-surface-input) !important',
    boxShadow: editing ? '0 0 0 3px var(--coop-focus-ring) !important' : 'none !important',
    '& fieldset': { borderColor: (editing ? 'var(--coop-focus)' : 'var(--coop-border)') + ' !important', borderWidth: (editing ? '1.5px' : '1px') + ' !important' },
    '&:hover fieldset': { borderColor: (editing ? 'var(--coop-focus)' : 'var(--coop-border-strong)') + ' !important' },
    '&.Mui-focused': { backgroundColor: 'var(--coop-surface-input) !important', boxShadow: '0 0 0 3px var(--coop-focus-ring) !important' },
    '&.Mui-focused fieldset': { borderColor: 'var(--coop-focus) !important', borderWidth: '1.5px !important' },
  },
  '& .MuiInputBase-input': { color: 'var(--coop-text) !important', WebkitTextFillColor: 'var(--coop-text)', textOverflow: 'ellipsis' },
});

/**
 * ช่องข้อมูลพร้อมป้ายกำกับ: locked = แก้ไขไม่ได้ (ไอคอน Lock), ไม่ใส่ = แก้ไขได้ (ป้าย "แก้ไขได้" + ไอคอน Pencil)
 * label แยกออกมาเป็นบรรทัดของตัวเองเพื่อให้ป้ายสถานะไม่ทับ/ไม่ถูกตัดใน TextField
 */
export const ProfileField = ({ label, locked = false, editing = false, className = '', inputProps, InputProps, ...props }) => {
  const id = React.useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex flex-nowrap items-center justify-between gap-2 mb-1.5 min-h-[22px]">
        <label htmlFor={id} className={`text-xs font-bold whitespace-nowrap truncate ${locked ? 'text-[var(--coop-muted)]' : 'text-[var(--coop-text-secondary)]'}`}>
          {label}
        </label>
        {!locked && (
          <span className="text-[11px] font-semibold text-[var(--coop-primary)] bg-[var(--coop-primary-soft)] border border-[var(--coop-primary-soft-border)] rounded-full px-2 py-0.5 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
            <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" /> แก้ไขได้
          </span>
        )}
      </div>
      <TextField
        id={id}
        fullWidth
        size="small"
        variant="outlined"
        sx={locked ? lockedSx : editableSx(editing)}
        inputProps={{ ...inputProps, readOnly: locked || !editing, 'aria-readonly': locked || !editing }}
        InputProps={{
          ...InputProps,
          ...(locked
            ? {
                endAdornment: (
                  <InputAdornment position="end">
                    <Lock className="w-4 h-4 text-[var(--coop-muted)]" aria-hidden="true" />
                  </InputAdornment>
                ),
              }
            : {}),
        }}
        {...props}
      />
    </div>
  );
};

export const ProfileSectionTitle = ({ children, hint }) => (
  <div className="sm:col-span-2 pt-2 first:pt-0">
    <h4 className="m-0 text-sm font-bold text-[var(--coop-primary)]">{children}</h4>
    {hint && <p className="m-0 mt-0.5 text-xs text-[var(--coop-muted)]">{hint}</p>}
    <div className="h-px bg-[var(--coop-divider)] mt-2" />
  </div>
);

export default ProfileField;
