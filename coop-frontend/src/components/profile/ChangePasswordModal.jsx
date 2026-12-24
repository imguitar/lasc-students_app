import { useId, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { changePassword, errorMessage } from '../../utils/ownAccount';

const MIN_LENGTH = 12;

const PasswordInput = ({ label, value, onChange, autoComplete, hint, autoFocus }) => {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block mb-1.5 text-xs font-bold text-[var(--coop-text-secondary)]">{label}</label>
      <div className="flex items-center h-11 overflow-hidden rounded-xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-input)] focus-within:border-[var(--coop-focus)] focus-within:ring-2 focus-within:ring-[var(--coop-focus-ring)]">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          maxLength={128}
          required
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="[&::-ms-reveal]:hidden flex-1 min-w-0 h-full px-3.5 !border-0 !bg-transparent !shadow-none !outline-none !ring-0 !rounded-none focus:!shadow-none focus:!outline-none focus-visible:!shadow-none text-base md:text-sm text-[var(--coop-text)]"
        />
        <button
          type="button"
          onClick={() => setShown((value_) => !value_)}
          aria-label={shown ? `ซ่อน${label}` : `แสดง${label}`}
          className="w-11 h-full shrink-0 flex items-center justify-center border-0 bg-transparent text-[var(--coop-muted)] cursor-pointer"
        >
          {shown ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="m-0 mt-1 text-xs text-[var(--coop-muted)]">{hint}</p>}
    </div>
  );
};

const PasswordForm = ({ hasPassword, onClose, onSaved }) => {
  const formId = useId();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (value) => { setError(''); setForm((prev) => ({ ...prev, [key]: value })); };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (hasPassword && !form.current) return setError('กรอกรหัสผ่านปัจจุบัน');
    if (form.next.length < MIN_LENGTH) return setError(`รหัสผ่านใหม่ต้องยาวอย่างน้อย ${MIN_LENGTH} ตัวอักษร`);
    if (form.next !== form.confirm) return setError('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน');
    if (form.next === form.current) return setError('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน');
    setSaving(true);
    try {
      await changePassword(form.current, form.next);
      onSaved();
    } catch (failure) {
      setError(errorMessage(failure, 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'));
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Modal
      open
      onClose={saving ? undefined : onClose}
      closeOnOverlay={false}
      icon={KeyRound}
      title={hasPassword ? 'เปลี่ยนรหัสผ่าน' : 'ตั้งรหัสผ่าน'}
      subtitle="ใช้ร่วมกันทั้ง LASC ERP ระบบฐานข้อมูลนักศึกษา และระบบศูนย์ฝึก"
      maxWidthClass="md:max-w-md"
      actions={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>ยกเลิก</Button>
          <Button type="submit" form={formId} loading={saving}>บันทึกรหัสผ่าน</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && <p role="alert" className="m-0 px-3.5 py-2.5 rounded-xl text-sm border border-solid border-[var(--coop-danger-border)] bg-[var(--coop-danger-bg)] text-[var(--coop-danger)]">{error}</p>}
        {hasPassword
          ? <PasswordInput autoFocus label="รหัสผ่านปัจจุบัน" value={form.current} onChange={set('current')} autoComplete="current-password" />
          : <p className="m-0 text-sm text-[var(--coop-text-secondary)]">บัญชีนี้ยังไม่มีรหัสผ่าน ตั้งครั้งแรกได้ภายใน 10 นาทีหลังเข้าสู่ระบบ</p>}
        <PasswordInput label="รหัสผ่านใหม่" value={form.next} onChange={set('next')} autoComplete="new-password" hint={`อย่างน้อย ${MIN_LENGTH} ตัวอักษร`} />
        <PasswordInput label="ยืนยันรหัสผ่านใหม่" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
        <p className="m-0 text-xs text-[var(--coop-muted)]">บันทึกแล้วอุปกรณ์อื่นที่เข้าสู่ระบบอยู่จะถูกออกจากระบบ</p>
      </form>
    </Modal>
  );
};

/** ติดตั้งใหม่ทุกครั้งที่เปิด รหัสผ่านที่พิมพ์ค้างจึงไม่เหลืออยู่ในหน้า */
const ChangePasswordModal = ({ open, ...props }) => (open ? <PasswordForm {...props} /> : null);

export default ChangePasswordModal;
