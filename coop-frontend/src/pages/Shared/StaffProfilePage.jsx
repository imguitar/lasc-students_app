import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, KeyRound, Pencil, User } from 'lucide-react';
import { Alert } from '@mui/material';
import { Navigate } from 'react-router-dom';
import PageHeader from '../../components/PageHeader';
import Button from '../../components/common/Button';
import ChangePasswordModal from '../../components/profile/ChangePasswordModal';
import ProfilePhoto from '../../components/profile/ProfilePhoto';
import { ProfileField, ProfileSectionTitle } from '../../components/profile/ProfileFields';
import { CoopSplashScreen } from '../../components/CoopSplashScreen';
import { errorMessage, getContact, saveContact } from '../../utils/ownAccount';
import { withFromTheme } from '../../utils/themeTransition';
import { usePasswordAction } from '../../utils/usePasswordAction';
import '../Admin/Dashboard/AdminDashboardPage.css';

const ROLE_LABELS = { admin: 'ผู้ดูแลระบบ', staff: 'เจ้าหน้าที่จัดการคำร้อง', advisor: 'อาจารย์ที่ปรึกษา / อาจารย์นิเทศ' };
const toForm = (contact) => ({ email: contact?.email || '', phone: contact?.phone || '', address: contact?.address || '' });

/** โปรไฟล์บุคลากร: ข้อมูลติดต่อ รูป และรหัสผ่านแก้ได้ที่นี่ (บันทึกที่บัญชีกลาง) ส่วนชื่อ บทบาท และสาขาเป็นข้อมูลจาก LASC ERP */
const StaffProfile = ({ user, role }) => {
  const [contact, setContact] = useState(null);
  const [form, setForm] = useState(toForm(null));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [passwordOpen, setPasswordOpen] = usePasswordAction();
  const [leavingToErp, setLeavingToErp] = useState(false);

  const handleOpenErpAccount = (e) => {
    if (!user.account_url) return;
    const target = withFromTheme(user.account_url);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) {
      e.currentTarget.href = target;
      return;
    }
    e.preventDefault();
    setLeavingToErp(true);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => window.location.assign(target), reduced ? 0 : 2000);
  };

  const load = useCallback(async () => {
    setFeedback(null);
    try {
      const data = await getContact();
      setContact(data);
      setForm(toForm(data));
    } catch (error) {
      setFeedback({ type: 'error', message: errorMessage(error, 'โหลดข้อมูลติดต่อไม่สำเร็จ'), retry: true });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const change = (e) => { const { name, value } = e.target; setForm((prev) => ({ ...prev, [name]: value })); };
  const cancel = () => { setEditing(false); setFeedback(null); setForm(toForm(contact)); };
  const save = async (e) => {
    e.preventDefault();
    const before = toForm(contact);
    const changed = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]).filter(([key, value]) => value && value !== before[key]));
    if (Object.keys(changed).length === 0) return cancel();
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveContact(changed, contact.version);
      setContact(saved);
      setForm(toForm(saved));
      setEditing(false);
      setFeedback({ type: 'success', message: 'บันทึกข้อมูลติดต่อแล้ว มีผลกับทุกระบบ' });
    } catch (error) {
      setFeedback({ type: 'error', message: errorMessage(error, 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'), retry: error.response?.data?.code === 'CONTACT_CHANGED' });
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  if (leavingToErp) {
    return <CoopSplashScreen statusText="กำลังเข้าสู่ระบบส่วนกลาง (LASC ERP)..." />;
  }

  return (
    <main className="admin-main">
      <div className="unified-card w-full max-w-5xl mx-auto">
        <PageHeader icon={User} title="โปรไฟล์" subtitle="แก้ไขข้อมูลติดต่อและรหัสผ่านของคุณ ใช้ร่วมกันทุกระบบ" pill={ROLE_LABELS[role]} />
        <form className="content-wrapper" onSubmit={save} noValidate>
          {feedback && (
            <Alert
              severity={feedback.type}
              sx={{ mb: 2.5, borderRadius: 2 }}
              action={feedback.retry ? <button type="button" onClick={() => { setEditing(false); load(); }} className="border-0 bg-transparent text-sm font-semibold underline cursor-pointer text-inherit">โหลดใหม่</button> : undefined}
            >
              {feedback.message}
            </Alert>
          )}
          <div className="mb-5">
            <ProfilePhoto
              avatar={contact?.avatar}
              name={user.name}
              disabled={!contact}
              onChange={(avatar) => { setContact((prev) => ({ ...prev, avatar })); setFeedback({ type: 'success', message: avatar ? 'เปลี่ยนรูปโปรไฟล์แล้ว' : 'ลบรูปโปรไฟล์แล้ว' }); }}
              onError={(message) => setFeedback(message ? { type: 'error', message } : null)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5">
            <ProfileSectionTitle hint="เว้นว่างไว้ระบบจะคงค่าเดิม">ข้อมูลติดต่อ</ProfileSectionTitle>
            <ProfileField editing={editing} label="อีเมล" name="email" type="email" value={form.email} onChange={change} placeholder={editing ? 'name@sskru.ac.th' : 'ยังไม่ได้ระบุ'} inputProps={{ maxLength: 254, autoComplete: 'email' }} />
            <ProfileField editing={editing} label="เบอร์โทรศัพท์" name="phone" type="tel" value={form.phone} onChange={change} placeholder={editing ? '08xxxxxxxx' : 'ยังไม่ได้ระบุ'} inputProps={{ maxLength: 40, autoComplete: 'tel' }} />
            <ProfileField editing={editing} className="sm:col-span-2" label="ที่อยู่ติดต่อ" name="address" value={form.address} onChange={change} multiline minRows={2} maxRows={4} inputProps={{ maxLength: 1000 }} />
            <div className="sm:col-span-2 flex flex-wrap gap-2.5">
              {editing ? (
                <>
                  <Button key="cancel" variant="secondary" onClick={cancel} disabled={saving}>ยกเลิก</Button>
                  <Button key="save" type="submit" loading={saving}>บันทึกข้อมูล</Button>
                </>
              ) : (
                <>
                  <Button key="edit" icon={Pencil} disabled={!contact} onClick={() => { setFeedback(null); setEditing(true); }}>แก้ไขข้อมูลติดต่อ</Button>
                  <Button key="password" variant="secondary" icon={KeyRound} disabled={!contact} onClick={() => setPasswordOpen(true)}>เปลี่ยนรหัสผ่าน</Button>
                </>
              )}
            </div>

            <div className="sm:col-span-2 mt-1" />
            <ProfileSectionTitle hint="กำหนดโดยผู้ดูแลระบบและทะเบียนบุคลากร แก้ไขเองไม่ได้">ข้อมูลจาก LASC ERP</ProfileSectionTitle>
            <ProfileField locked label="ชื่อ-นามสกุล" value={user.name || '-'} />
            <ProfileField locked label="บทบาทในระบบนี้" value={user.isDepartmentHead ? 'ประธานสาขาวิชา' : ROLE_LABELS[role]} />
            <ProfileField locked className="sm:col-span-2" label="สาขาวิชา" value={user.department || '-'} />
          </div>
          <div className="mt-6 pt-5 border-t border-[var(--coop-divider)] flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-xs text-[var(--coop-muted)]">การเชื่อมต่อ LINE และตั้งค่าบัญชีขั้นสูงอยู่ที่ LASC ERP</p>
            <a
              href={user.account_url ? withFromTheme(user.account_url) : undefined}
              onClick={handleOpenErpAccount}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-solid border-[var(--coop-border)] bg-transparent text-[var(--coop-text-secondary)] hover:border-[var(--coop-border-strong)] text-sm font-medium no-underline transition-colors"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" /> จัดการบัญชีใน LASC ERP
            </a>
          </div>
        </form>
      </div>
      <ChangePasswordModal
        open={passwordOpen && !!contact}
        hasPassword={contact?.hasPassword}
        onClose={() => setPasswordOpen(false)}
        onSaved={() => { setPasswordOpen(false); setContact((prev) => ({ ...prev, hasPassword: true })); setFeedback({ type: 'success', message: 'เปลี่ยนรหัสผ่านแล้ว ใช้รหัสใหม่ได้กับทุกระบบ' }); }}
      />
    </main>
  );
};

const StaffProfilePage = ({ role }) => {
  const [user] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  if (!user) return <Navigate to={`/login?next=/${role}-dashboard/profile`} replace />;
  if (user.role !== role && !(role === 'admin' && user.role === 'staff')) return <Navigate to="/" replace />;
  return <StaffProfile user={user} role={user.role} />;
};

export default StaffProfilePage;
