import { useId, useState } from 'react';
import { Contact, Eye, EyeOff, KeyRound } from 'lucide-react';
import { authService } from '../services';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';

const MIN_LENGTH = 12;
const FIELD = 'h-11 rounded-xl text-base md:text-sm';

const Frame = ({ icon: Icon, title, description, error, saving, submitLabel, onClose, onSubmit, children }) => {
  const formId = useId();
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-md bg-white rounded-2xl p-6 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Icon className="w-5 h-5 text-purple-600" aria-hidden="true" /> {title}
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-600">{description}</DialogDescription>
        </DialogHeader>
        <form id={formId} onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && <div role="alert" className="px-3.5 py-2.5 rounded-xl text-sm border border-rose-200 bg-rose-50 text-rose-700">{error}</div>}
          {children}
        </form>
        <DialogFooter className="pt-4 border-t border-purple-50 gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving} className="h-11 px-5 rounded-xl">ยกเลิก</Button>
          <Button type="submit" form={formId} disabled={saving} className="h-11 px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white">{saving ? 'กำลังบันทึก...' : submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const CONTACT_FIELDS = [
  { key: 'email', label: 'อีเมล', type: 'email', autoComplete: 'email', maxLength: 254, placeholder: 'name@sskru.ac.th' },
  { key: 'phone', label: 'เบอร์โทรศัพท์', type: 'tel', autoComplete: 'tel', maxLength: 40, placeholder: '08xxxxxxxx' },
  { key: 'address', label: 'ที่อยู่ติดต่อ', type: 'text', autoComplete: 'street-address', maxLength: 1000 },
];

/** ส่งเฉพาะช่องที่เปลี่ยนและมีค่า ช่องที่เว้นว่างคงค่าเดิม */
export const ContactDialog = ({ contact, showAddress, onClose, onReload, onSaved }) => {
  const id = useId();
  const fields = CONTACT_FIELDS.filter(({ key }) => showAddress || key !== 'address');
  const [form, setForm] = useState(() => Object.fromEntries(fields.map(({ key }) => [key, contact[key] || ''])));
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const changed = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]).filter(([key, value]) => value && value !== (contact[key] || '')));
    if (Object.keys(changed).length === 0) return onClose();
    setSaving(true);
    setError('');
    try {
      onSaved(await authService.updateContact(changed, contact.version));
    } catch (failure) {
      setError(failure.response?.data?.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      setStale(failure.response?.data?.code === 'CONTACT_CHANGED');
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Frame icon={Contact} title="แก้ไขข้อมูลติดต่อ" description="ใช้ร่วมกันทุกระบบ ช่องที่เว้นว่างไว้จะคงค่าเดิม" error={error} saving={saving} submitLabel="บันทึกข้อมูล" onClose={onClose} onSubmit={submit}>
      {stale && <Button type="button" variant="outline" onClick={onReload} className="h-11 w-full rounded-xl">โหลดข้อมูลล่าสุด</Button>}
      {fields.map(({ key, label, ...input }) => (
        <div key={key}>
          <Label htmlFor={`${id}-${key}`} className="text-xs font-semibold mb-1.5 block">{label}</Label>
          <Input id={`${id}-${key}`} {...input} value={form[key]} onChange={(e) => { const { value } = e.target; setForm((prev) => ({ ...prev, [key]: value })); }} className={FIELD} />
        </div>
      ))}
    </Frame>
  );
};

const PasswordField = ({ label, hint, ...input }) => {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <Label htmlFor={id} className="text-xs font-semibold mb-1.5 block">{label}</Label>
      <div className="relative">
        <Input id={id} type={shown ? 'text' : 'password'} maxLength={128} aria-describedby={hint ? `${id}-hint` : undefined} className={`${FIELD} pr-12 [&::-ms-reveal]:hidden`} {...input} />
        <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? `ซ่อน${label}` : `แสดง${label}`} className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-gray-500">
          {shown ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-gray-600">{hint}</p>}
    </div>
  );
};

export const ChangePasswordDialog = ({ hasPassword, onClose, onSaved }) => {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const bind = (key) => ({ value: form[key], onChange: (e) => { const { value } = e.target; setError(''); setForm((prev) => ({ ...prev, [key]: value })); } });

  const submit = async (e) => {
    e.preventDefault();
    if (hasPassword && !form.current) return setError('กรอกรหัสผ่านปัจจุบัน');
    if (form.next.length < MIN_LENGTH) return setError(`รหัสผ่านใหม่ต้องยาวอย่างน้อย ${MIN_LENGTH} ตัวอักษร`);
    if (form.next !== form.confirm) return setError('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน');
    if (form.next === form.current) return setError('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน');
    setSaving(true);
    try {
      await authService.changePassword(form.current, form.next);
      onSaved();
    } catch (failure) {
      setError(failure.response?.data?.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Frame icon={KeyRound} title={hasPassword ? 'เปลี่ยนรหัสผ่าน' : 'ตั้งรหัสผ่าน'} description="ใช้ร่วมกันทุกระบบ บันทึกแล้วอุปกรณ์อื่นที่เข้าสู่ระบบอยู่จะถูกออกจากระบบ" error={error} saving={saving} submitLabel="บันทึกรหัสผ่าน" onClose={onClose} onSubmit={submit}>
      {hasPassword
        ? <PasswordField label="รหัสผ่านปัจจุบัน" autoComplete="current-password" {...bind('current')} />
        : <p className="text-sm text-gray-700">บัญชีนี้ยังไม่มีรหัสผ่าน ตั้งครั้งแรกได้ภายใน 10 นาทีหลังเข้าสู่ระบบ</p>}
      <PasswordField label="รหัสผ่านใหม่" autoComplete="new-password" hint={`อย่างน้อย ${MIN_LENGTH} ตัวอักษร`} {...bind('next')} />
      <PasswordField label="ยืนยันรหัสผ่านใหม่" autoComplete="new-password" {...bind('confirm')} />
    </Frame>
  );
};
