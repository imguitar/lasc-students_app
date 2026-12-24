import api, { API_BASE } from '../api/axios';

/**
 * เข้าสู่ระบบ/ออกจากระบบกลางของ LASC ERP (บัญชีและเซสชันเดียวกับ ERP และระบบฐานข้อมูลนักศึกษา)
 */
const currentPath = () => `${window.location.pathname}${window.location.search}`.replace(/^\/coop/, '') || '/';

const ATTEMPT_KEY = 'coop.login-redirect-at';

/** ไปหน้าเข้าสู่ระบบของ LASC ERP แล้วกลับมาที่หน้าเดิม (หรือ path ที่ระบุ) */
export const redirectToLogin = (next, { force = false } = {}) => {
  // เพิ่งเข้าสู่ระบบมาแต่ยังไม่มีเซสชัน: หยุดและแจ้งผู้ใช้แทนการวนซ้ำ
  if (!force && Date.now() - (Number(sessionStorage.getItem(ATTEMPT_KEY)) || 0) < 15000) {
    window.location.replace('/coop/login?error=session');
    return;
  }
  sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()));
  const path = typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : currentPath();
  window.location.assign(`${API_BASE}/auth/login?next=${encodeURIComponent(path)}`);
};

/** ระบบฐานข้อมูลนักศึกษา (Profile) */
export const getProfileUrl = () => {
  if (import.meta.env.VITE_PROFILE_URL) return import.meta.env.VITE_PROFILE_URL;
  return import.meta.env.DEV ? 'http://127.0.0.1:3000/student-profile/' : '/student-profile/';
};

/**
 * โหลดผู้ใช้จากเซสชันปัจจุบันเก็บไว้ให้หน้าต่าง ๆ อ่าน (ข้อมูลแสดงผลเท่านั้น ไม่มี token)
 * สิทธิ์จริงตรวจที่ backend ทุกคำขอ
 */
export const loadSessionUser = async () => {
  const res = await api.get('/auth/me', { validateStatus: (status) => status === 200 || status === 401 });
  localStorage.removeItem('token');
  if (res.status === 200) localStorage.setItem('user', JSON.stringify(res.data.user));
  else localStorage.removeItem('user');
};

/** ออกจากระบบทุกแอปที่ใช้เซสชันนี้ */
export const logout = async () => {
  try {
    await api.post('/auth/logout');
  } catch (error) {
    alert(error.response?.data?.message || 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    return;
  }
  // hostname เดียวกับ lasc-erp: ล้างเฉพาะของระบบนี้ ห้าม clear() เพราะจะลบฉบับร่างและการตั้งค่าของ ERP
  for (const key of ['user', 'userRole', 'role', 'token']) localStorage.removeItem(key);
  sessionStorage.removeItem(ATTEMPT_KEY);
  window.location.assign('/coop/');
};
