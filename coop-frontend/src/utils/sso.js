import api, { API_BASE } from '../api/axios';
import { getCurrentTheme, withFromTheme } from './themeTransition';

/**
 * เข้าสู่ระบบ/ออกจากระบบกลางของ LASC ERP (บัญชีและเซสชันเดียวกับ ERP และระบบฐานข้อมูลนักศึกษา)
 */
const currentPath = () => `${window.location.pathname}${window.location.search}`.replace(/^\/coop/, '') || '/';

const ATTEMPT_KEY = 'coop.login-redirect-at';

// กำลังออกจากหน้านี้ไปเข้าสู่ระบบแล้ว: การเรียกซ้ำในหน้าเดียวกัน (StrictMode, 401 พร้อมกันหลายคำขอ) ไม่ใช่การวนล็อกอิน
let leaving = false;
window.addEventListener('pageshow', (event) => { if (event.persisted) leaving = false; });

/** URL หน้าเข้าสู่ระบบกลาง (SSO) ของ LASC ERP โดยแนบธีมต้นทาง */
export const getSsoLoginUrl = (next = '/') => {
  const path = typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : currentPath();
  return `${API_BASE}/auth/login?next=${encodeURIComponent(path)}&from_theme=${getCurrentTheme()}`;
};

/** ไปหน้าเข้าสู่ระบบของ LASC ERP แล้วกลับมาที่หน้าเดิม (หรือ path ที่ระบุ) */
export const redirectToLogin = (next, { force = false } = {}) => {
  if (leaving && !force) return;
  // อยู่ที่ /login แล้ว: LoginRedirect เป็นผู้ส่งต่อพร้อมหน้าเดิม 401 ที่ตอบช้าจากหน้าก่อนต้องไม่แย่งส่ง /login ไปแทน
  if (!force && typeof next !== 'string' && window.location.pathname === '/coop/login') return;
  leaving = true;
  // เพิ่งเข้าสู่ระบบมาแต่ยังไม่มีเซสชัน: หยุดและแจ้งผู้ใช้แทนการวนซ้ำ
  if (!force && Date.now() - (Number(sessionStorage.getItem(ATTEMPT_KEY)) || 0) < 15000) {
    window.location.replace('/coop/login?error=session');
    return;
  }
  sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()));
  window.location.assign(getSsoLoginUrl(next));
};

/** ระบบฐานข้อมูลนักศึกษา (Profile) */
export const getProfileUrl = () => {
  if (import.meta.env.VITE_PROFILE_URL) return import.meta.env.VITE_PROFILE_URL;
  return import.meta.env.DEV ? 'http://127.0.0.1:3000/student-profile/' : '/student-profile/';
};

/** ระบบส่วนกลาง (LASC ERP) */
export const getErpUrl = () => {
  if (import.meta.env.VITE_ERP_URL) return `${import.meta.env.VITE_ERP_URL.replace(/\/+$/, '')}/`;
  return import.meta.env.DEV ? 'http://127.0.0.1:5199/' : '/';
};

/**
 * โหลดผู้ใช้จากเซสชันปัจจุบันเก็บไว้ให้หน้าต่าง ๆ อ่าน (ข้อมูลแสดงผลเท่านั้น ไม่มี token)
 * สิทธิ์จริงตรวจที่ backend ทุกคำขอ
 */
export const loadSessionUser = async () => {
  const res = await api.get('/auth/me', {
    timeout: 6000,
    validateStatus: (status) => status === 200 || status === 401,
  });
  localStorage.removeItem('token');
  if (res.status === 200 && res.data?.user) localStorage.setItem('user', JSON.stringify(res.data.user));
  else localStorage.removeItem('user');
};

/** ออกจากระบบทุกแอปที่ใช้เซสชันนี้ แล้วส่งตรงไปหน้าล็อกอินกลาง (SSO) */
export const logout = async ({ minDelayMs = 0, redirectTo } = {}) => {
  const started = typeof performance === 'undefined' ? 0 : performance.now();
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    await api.post('/auth/logout');
  } catch (error) {
    alert(error.response?.data?.message || 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    return false;
  }
  if (minDelayMs > 0 && !reduced) {
    const wait = Math.max(0, minDelayMs - (performance.now() - started));
    if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
  }
  // hostname เดียวกับ lasc-erp: ล้างเฉพาะของระบบนี้ ห้าม clear() เพราะจะลบฉบับร่างและการตั้งค่าของ ERP
  for (const key of ['user', 'userRole', 'role', 'token']) localStorage.removeItem(key);
  sessionStorage.removeItem(ATTEMPT_KEY);
  leaving = false;
  const target = redirectTo ? withFromTheme(redirectTo) : getSsoLoginUrl('/');
  window.location.replace(target);
  return true;
};
