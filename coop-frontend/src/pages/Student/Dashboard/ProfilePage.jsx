import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Alert
} from '@mui/material';
import {
  KeyIcon,
  LockClosedIcon,
  AcademicCapIcon,
  PencilSquareIcon,
  ClockIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
} from '@heroicons/react/24/outline';
import asyncStorage from '../../../utils/asyncStorage';
import { UserCircle } from 'lucide-react';
import PageHeader from '../../../components/PageHeader';
import { ProfileField, ProfileSectionTitle as SectionTitle } from '../../../components/profile/ProfileFields';
import ChangePasswordModal from '../../../components/profile/ChangePasswordModal';
import ProfilePhoto from '../../../components/profile/ProfilePhoto';
import { errorMessage, getContact, saveContact } from '../../../utils/ownAccount';
import { usePasswordAction } from '../../../utils/usePasswordAction';
import api from '../../../api/axios';
import './DashboardPage.css';

const readStoredStudent = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const ADDRESS_KEYS = ['house_no', 'village_no', 'road', 'subdistrict', 'district', 'province', 'postal_code'];
const hasStructuredAddress = (addr) => Boolean(addr && ADDRESS_KEYS.some((k) => String(addr[k] || '').trim() !== ''));
// ตรงกับหน้า Profile (/student-profile/students): แสดง stu<code>@sskru.ac.th เมื่ออีเมลในทะเบียนกลางเป็นค่าเริ่มต้น @student.sskru.ac.th
const displayStudentEmail = (email, studentCode) => {
  const trimmed = String(email || '').trim();
  if (trimmed && !trimmed.includes('@student.sskru.ac.th')) return trimmed;
  const code = String(studentCode || '').trim();
  return code ? `stu${code}@sskru.ac.th` : trimmed;
};

// นักศึกษาแก้ได้เฉพาะข้อมูลติดต่อ (อีเมล เบอร์โทรศัพท์ ที่อยู่ปัจจุบันแบบแยกช่อง) และรูป
// ชื่อ-นามสกุล คำนำหน้า รหัส และสาขาวิชาเป็นของทะเบียนกลาง จึงเป็น Read-Only
const buildForm = (d) => ({
  email: d?.email || '',
  phone: d?.phone || '',
  house_no: d?.currentAddress?.house_no || '',
  village_no: d?.currentAddress?.village_no || '',
  road: d?.currentAddress?.road || '',
  subdistrict: d?.currentAddress?.subdistrict || '',
  district: d?.currentAddress?.district || '',
  province: d?.currentAddress?.province || '',
  postal_code: d?.currentAddress?.postal_code || '',
});

const ProfilePage = () => {
  const initialUser = readStoredStudent();
  const [user, setUser] = useState(initialUser);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState(null);
  const [loadState, setLoadState] = useState('loading'); // loading | ready | error
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState(() => buildForm(null));
  const [contact, setContact] = useState(null);
  const [notice, setNotice] = useState('');
  const [passwordOpen, setPasswordOpen] = usePasswordAction();
  const navigate = useNavigate();

  const loadProfile = useCallback(async (userId) => {
    setLoadState('loading');
    try {
      const [res, own] = await Promise.all([api.get(`/users/${userId}/student-profile`), getContact()]);
      const d = res.data?.data;
      if (!d) throw new Error('empty');
      setData(d);
      const mergedAddr = own.currentAddress || d.current_address || null;
      const shown = {
        ...own,
        email: displayStudentEmail(own.email || d.email, d.student_code),
        address: own.address || d.address,
        currentAddress: mergedAddr,
      };
      setContact(shown);
      setForm(buildForm(shown));
      setLoadState('ready');
    } catch (err) {
      console.error('Failed to load student profile:', err);
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    asyncStorage.getItem('user').then((raw) => {
      if (!mounted) return;
      if (!raw) {
        navigate('/login?next=' + encodeURIComponent(window.location.pathname.replace(/^\/coop/, '') || '/'));
        return;
      }
      try {
        const u = JSON.parse(raw);
        setUser(u);
        if (u.id) loadProfile(u.id);
        else setLoadState('error');
      } catch {
        setUser(null);
        setLoadState('error');
      }
    });
    return () => { mounted = false; };
  }, [navigate, loadProfile]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormError('');
    setForm((prev) => ({
      ...prev,
      [name]: name === 'phone'
        ? value.replace(/\D/g, '').slice(0, 10)
        : name === 'postal_code'
          ? value.replace(/\D/g, '').slice(0, 5)
          : value,
    }));
  };

  const handleCancel = () => {
    setEditing(false);
    setFormError('');
    setForm(buildForm(contact));
  };

  const validateForm = () => {
    if (form.phone && !/^[0-9]{9,10}$/.test(form.phone)) return 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 9-10 หลัก';
    if (form.postal_code && !/^[0-9]{5}$/.test(form.postal_code)) return 'รหัสไปรษณีย์ต้องเป็นตัวเลข 5 หลัก';
    return '';
  };

  const handleSave = async () => {
    const problem = validateForm();
    if (problem) {
      setFormError(problem);
      return;
    }
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      // ส่งเฉพาะช่องที่เปลี่ยนและมีค่าจริง ค่าว่างไม่ทับของเดิม
      const before = buildForm(contact);
      const payload = {};
      for (const key of ['email', 'phone']) {
        const val = String(form[key] || '').trim();
        if (val !== '' && val !== before[key]) payload[key] = val;
      }
      const addrPayload = {};
      for (const key of ADDRESS_KEYS) {
        const val = String(form[key] || '').trim();
        if (val !== '' && val !== before[key]) addrPayload[key] = val;
      }
      if (Object.keys(addrPayload).length > 0) payload.currentAddress = addrPayload;
      if (Object.keys(payload).length === 0) {
        handleCancel();
        return;
      }
      const saved = await saveContact(payload, contact.version);
      const updatedUser = readStoredStudent() || user;
      const shownSaved = { ...saved, email: displayStudentEmail(saved.email, data?.student_code || updatedUser?.student_code || updatedUser?.username) };
      setUser(updatedUser);
      setContact(shownSaved);
      setForm(buildForm(shownSaved));
      setData((prev) => (prev ? { ...prev, email: shownSaved.email, address: shownSaved.address || prev.address, current_address: shownSaved.currentAddress || prev.current_address } : prev));

      // ซิงก์เบอร์โทรลงคำร้องที่ยื่นไว้ (ไม่ให้ความล้มเหลวตรงนี้ทำให้การบันทึกโปรไฟล์ล้มเหลว)
      const code = data?.student_code || updatedUser.student_code || updatedUser.username;
      if (code) {
        try {
          const reqRes = await api.get(`/requests?studentId=${code}`);
          for (const reqItem of reqRes.data.data || []) {
            let details = reqItem.details || {};
            if (typeof details === 'string') {
              try { details = JSON.parse(details); } catch { details = {}; }
            }
            if (!payload.phone) continue;
            details.studentPhone = payload.phone;
            details.student_info = { ...(details.student_info || {}), phone: payload.phone };
            await api.put(`/requests/${reqItem.id}`, { details: JSON.stringify(details) });
          }
        } catch (syncErr) {
          console.warn('Request details sync skipped:', syncErr.message);
        }
      }

      setEditing(false);
      setNotice('บันทึกข้อมูลติดต่อแล้ว มีผลกับทุกระบบ');
    } catch (error) {
      console.error('Failed to save profile:', error);
      setFormError(errorMessage(error, 'เกิดข้อผิดพลาดในการบันทึกข้อมูลโปรไฟล์'));
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <>
        <main className="dashboard-main">
          <div className="content-wrapper">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-pulse">
              <div className="rounded-3xl border border-[var(--coop-border)] shadow-sm p-8 text-center bg-[var(--coop-surface)]">
                <div className="w-28 h-28 rounded-full bg-[var(--coop-surface-nested)] mx-auto mb-4" />
                <div className="h-6 w-36 bg-[var(--coop-surface-nested)] rounded-lg mx-auto mb-2" />
                <div className="h-4 w-24 bg-[var(--coop-surface-nested)] rounded-md mx-auto" />
              </div>
              <div className="lg:col-span-2 rounded-2xl border border-[var(--coop-border)] p-6 sm:p-8 bg-[var(--coop-surface)]">
                <div className="h-6 w-44 bg-[var(--coop-surface-nested)] rounded-lg mb-6" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {[...Array(6)].map((_, i) => (
                    <div key={i} className="space-y-2">
                      <div className="h-3.5 w-24 bg-[var(--coop-surface-nested)] rounded" />
                      <div className="h-10 bg-[var(--coop-surface-nested)] rounded-xl w-full" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </main>
      </>
    );
  }

  const ready = loadState === 'ready' && data;
  const displayName = ready
    ? `${data.prefix || ''}${data.firstname} ${data.lastname}`.trim()
    : (user.full_name || user.name || user.username);
  const requestStatusText = loadState === 'loading'
    ? 'กำลังโหลด...'
    : loadState === 'error'
      ? 'โหลดไม่สำเร็จ'
      : (data?.has_request ? data.latest_request_status || '-' : 'ยังไม่ยื่นคำร้อง');

  return (
    <>

      <main className="dashboard-main">
        <div className="w-full max-w-7xl mx-auto">
        <div className="unified-card">
          <PageHeader
            icon={UserCircle}
            title="ข้อมูลส่วนตัวนักศึกษา"
            subtitle="จัดการข้อมูลส่วนตัว บัญชีผู้ใช้งาน และการตั้งค่าความปลอดภัย"
            pill={`${user.full_name || user.name || user.username}${user.username ? ` (${user.username})` : ''}`}
          />
          <div className="unified-card-body">
        <div className="content-wrapper">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {/* Left: Profile Card */}
            <div className="rounded-2xl border border-solid border-[var(--coop-border)] p-6 sm:p-8 text-center relative overflow-hidden bg-[var(--coop-surface)] min-w-0">
              <div className="absolute top-0 left-0 right-0 h-24 bg-gradient-to-r from-purple-500/15 via-indigo-400/15 to-purple-500/15" />

              <div className="relative">
                <ProfilePhoto
                  avatar={contact?.avatar}
                  name={data?.firstname || user.full_name || user.name || user.username}
                  disabled={!ready}
                  onChange={(avatar) => { setContact((prev) => ({ ...prev, avatar })); setUser(readStoredStudent() || user); setNotice(avatar ? 'เปลี่ยนรูปโปรไฟล์แล้ว' : 'ลบรูปโปรไฟล์แล้ว'); }}
                  onError={(message) => { setNotice(''); setFormError(message); }}
                />

                <h3 className="m-0 mt-4 text-xl font-bold text-[var(--coop-text)] break-words">
                  {displayName}
                </h3>
                <span className="bg-[var(--coop-primary-soft)] text-[var(--coop-primary)] border border-solid border-[var(--coop-primary-soft-border)] font-semibold px-3 py-1 rounded-full text-xs inline-flex items-center gap-1.5 mt-2">
                  <AcademicCapIcon className="w-3.5 h-3.5" /> นักศึกษา
                </span>
              </div>

              <div className="mt-6 pt-5 border-t border-solid border-[var(--coop-divider)] flex flex-col gap-2.5 text-left">
                <span className="inline-flex items-center gap-2 text-xs text-[var(--coop-text-secondary)]">
                  <CheckCircleIcon className="w-4 h-4 text-[var(--coop-success)] shrink-0" />
                  สถานะบัญชี: <span className="font-semibold text-[var(--coop-success)]">{data && Number(data.is_active) === 0 ? 'ปิดใช้งาน' : 'กำลังใช้งาน'}</span>
                </span>
                <span className="inline-flex items-start gap-2 text-xs text-[var(--coop-text-secondary)]">
                  <ClipboardDocumentListIcon className="w-4 h-4 text-[var(--coop-primary)] shrink-0 mt-px" />
                  <span>สถานะคำร้อง: <span className="font-semibold text-[var(--coop-primary)] break-words">{requestStatusText}</span></span>
                </span>
                {ready && data.department && (
                  <span className="inline-flex items-start gap-2 text-xs text-[var(--coop-text-secondary)]">
                    <AcademicCapIcon className="w-4 h-4 text-[var(--coop-primary)] shrink-0 mt-px" />
                    {data.department}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Account Details Card */}
            <div className="lg:col-span-2 rounded-2xl border border-solid border-[var(--coop-border)] p-6 sm:p-8 bg-[var(--coop-surface)] min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="m-0 text-lg font-bold text-[var(--coop-text)]">รายละเอียดบัญชี</h3>
                  <div className="h-1 w-10 bg-gradient-to-r from-purple-600 to-indigo-600 rounded-full mt-1.5" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPasswordOpen(true)}
                    disabled={!ready || editing}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-nested)] px-4 py-2 text-sm font-medium text-[var(--coop-text-secondary)] !shadow-sm transition-colors hover:bg-[var(--coop-surface-hover)] hover:border-[var(--coop-border-strong)] hover:text-[var(--coop-text)] disabled:opacity-50 cursor-pointer"
                  >
                    <KeyIcon className="w-4 h-4 text-[var(--coop-muted)]" /> เปลี่ยนรหัสผ่าน
                  </button>
                  {!editing ? (
                    <button
                      type="button"
                      onClick={() => { setNotice(''); setEditing(true); }}
                      disabled={!ready}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border-0 bg-violet-600 px-4 py-2 text-sm font-medium text-white !shadow-sm transition-colors hover:bg-violet-700 active:bg-violet-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <PencilSquareIcon className="w-4 h-4" /> แก้ไขข้อมูล
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleCancel}
                        disabled={saving}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-nested)] px-4 py-2 text-sm font-medium text-[var(--coop-text-secondary)] !shadow-sm transition-colors hover:bg-[var(--coop-surface-hover)] hover:border-[var(--coop-border-strong)] hover:text-[var(--coop-text)] disabled:opacity-50 cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border-0 bg-violet-600 px-4 py-2 text-sm font-medium text-white !shadow-sm transition-colors hover:bg-violet-700 active:bg-violet-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {saving ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {loadState === 'loading' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-6 animate-pulse" aria-busy="true">
                  {[...Array(8)].map((_, i) => (
                    <div key={i} className="h-10 bg-[var(--coop-surface-nested)] rounded-xl" />
                  ))}
                </div>
              )}

              {loadState === 'error' && (
                <Alert
                  severity="error"
                  sx={{ mt: 3, borderRadius: 2 }}
                  action={
                    <Button color="inherit" size="small" onClick={() => user?.id && loadProfile(user.id)}>
                      ลองใหม่
                    </Button>
                  }
                >
                  โหลดข้อมูลโปรไฟล์ไม่สำเร็จ
                </Alert>
              )}

              {ready && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5 mt-5">
                  {formError && (
                    <Alert severity="error" className="sm:col-span-2" sx={{ borderRadius: 2, fontSize: '0.85rem' }}>
                      {formError}
                    </Alert>
                  )}

                  {notice && (
                    <Alert severity="success" className="sm:col-span-2" sx={{ borderRadius: 2, fontSize: '0.85rem' }}>
                      {notice}
                    </Alert>
                  )}

                  <SectionTitle hint="(ข้อมูลจากระบบทะเบียน แก้ไขไม่ได้) หากข้อมูลไม่ถูกต้องกรุณาติดต่อเจ้าหน้าที่หรือผู้ดูแลระบบ">
                    ข้อมูลจากระบบทะเบียน
                  </SectionTitle>
                  <ProfileField locked label="รหัสนักศึกษา" value={data.student_code} />
                  <ProfileField locked label="ชั้นปี" value={data.year_level ? `ปีที่ ${data.year_level}` : '-'} />
                  <ProfileField locked label="ชื่อ-นามสกุล" value={displayName || '-'} />
                  <ProfileField locked label="สาขาวิชา" value={data.department || '-'} />

                  <div className="sm:col-span-2 mt-1" />
                  <SectionTitle hint="กดปุ่ม แก้ไขข้อมูล เพื่อเริ่มพิมพ์ ช่องที่เว้นว่างไว้ระบบจะคงค่าเดิม">
                    ข้อมูลติดต่อ
                  </SectionTitle>
                  <ProfileField
                    editing={editing}
                    label="อีเมล"
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="name@example.com"
                    inputProps={{ maxLength: 254, autoComplete: 'email' }}
                  />
                  <ProfileField
                    editing={editing}
                    label="เบอร์โทรศัพท์"
                    name="phone"
                    value={form.phone}
                    onChange={handleChange}
                    placeholder="09xxxxxxxx"
                    inputProps={{ maxLength: 10, inputMode: 'numeric', autoComplete: 'tel' }}
                  />
                  <div className="sm:col-span-2 mt-1" />
                  <SectionTitle hint="ตรงกับข้อมูลที่อยู่ปัจจุบันในระบบฐานข้อมูลนักศึกษา">
                    ที่อยู่ปัจจุบัน
                  </SectionTitle>
                  {!hasStructuredAddress(contact?.currentAddress) && contact?.address && (
                    <div
                      className="sm:col-span-2 rounded-xl border border-solid border-[var(--coop-border)] bg-[var(--coop-surface-nested)] px-4 py-3 text-xs text-[var(--coop-text-secondary)]"
                      role="note"
                    >
                      <span className="font-semibold text-[var(--coop-text)]">ที่อยู่เดิมที่บันทึกไว้: </span>
                      <span>{contact.address}</span>
                      <p className="m-0 mt-1 text-[var(--coop-muted)]">
                        กรุณาแยกกรอกรายละเอียดด้านล่างแล้วกดบันทึก เพื่อซิงก์ข้อมูลให้ตรงกันทุกระบบ
                      </p>
                    </div>
                  )}
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-6 gap-x-4 gap-y-3.5 items-end">
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-2"
                      label="บ้านเลขที่"
                      name="house_no"
                      value={form.house_no}
                      onChange={handleChange}
                      placeholder="เช่น 123/4"
                      inputProps={{ maxLength: 80 }}
                    />
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-2"
                      label="หมู่"
                      name="village_no"
                      value={form.village_no}
                      onChange={handleChange}
                      placeholder="เช่น 5"
                      inputProps={{ maxLength: 40 }}
                    />
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-2"
                      label="ถนน"
                      name="road"
                      value={form.road}
                      onChange={handleChange}
                      placeholder="เช่น ไทยพันทา"
                      inputProps={{ maxLength: 120 }}
                    />
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-3"
                      label="ตำบล / แขวง"
                      name="subdistrict"
                      value={form.subdistrict}
                      onChange={handleChange}
                      placeholder="เช่น โพธิ์"
                      inputProps={{ maxLength: 120 }}
                    />
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-3"
                      label="อำเภอ / เขต"
                      name="district"
                      value={form.district}
                      onChange={handleChange}
                      placeholder="เช่น เมืองศรีสะเกษ"
                      inputProps={{ maxLength: 120 }}
                    />
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-4"
                      label="จังหวัด"
                      name="province"
                      value={form.province}
                      onChange={handleChange}
                      placeholder="เช่น ศรีสะเกษ"
                      inputProps={{ maxLength: 120 }}
                    />
                    <ProfileField
                      editing={editing}
                      className="sm:col-span-2"
                      label="รหัสไปรษณีย์"
                      name="postal_code"
                      value={form.postal_code}
                      onChange={handleChange}
                      placeholder="33000"
                      inputProps={{ maxLength: 5, inputMode: 'numeric', autoComplete: 'postal-code' }}
                    />
                  </div>
                </div>
              )}

              <div className="mt-7 pt-5 border-t border-solid border-[var(--coop-divider)] flex flex-wrap items-center gap-x-6 gap-y-2.5">
                <span className="inline-flex items-center gap-2 text-xs text-[var(--coop-muted)]">
                  <ClockIcon className="w-4 h-4 text-[var(--coop-primary)]" />
                  เข้าใช้งานล่าสุด: {new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })} เวลา {new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                </span>
                <span className="inline-flex items-center gap-2 text-xs text-[var(--coop-muted)]">
                  <LockClosedIcon className="w-4 h-4 text-[var(--coop-primary)]" />
                  เชื่อมต่ออย่างปลอดภัยผ่านระบบ SSO มหาวิทยาลัย
                </span>
              </div>
            </div>
          </div>
        </div>

          </div>
        </div>
        </div>
      </main>
      <ChangePasswordModal
        open={passwordOpen && !!contact}
        hasPassword={contact?.hasPassword}
        onClose={() => setPasswordOpen(false)}
        onSaved={() => { setPasswordOpen(false); setContact((prev) => ({ ...prev, hasPassword: true })); setFormError(''); setNotice('เปลี่ยนรหัสผ่านแล้ว ใช้รหัสใหม่ได้กับทุกระบบ'); }}
      />
    </>
  );
};

export default ProfilePage;
