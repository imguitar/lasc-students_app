import axios from 'axios';
import { getCurrentTheme } from '../utils/themeTransition';

/** path ที่หน้าเว็บนี้อยู่ (base ใน vite.config.js) ไม่มี / ปิดท้าย */
export const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '');

// ไม่ตั้ง VITE_API_URL = API อยู่ใต้ path เดียวกับหน้าเว็บ
const API_URL = (import.meta.env.VITE_API_URL || `${BASE_PATH}/api`).replace(/\/+$/, '');

/** ที่อยู่ backend สำหรับ /uploads และ /socket.io */
export const BACKEND_URL = API_URL.replace(/\/api$/, '');

/** ฐานข้อมูลเก็บไฟล์เป็น /uploads/... จึงต้องต่อที่อยู่ backend ก่อนใช้ ไม่เช่นนั้นจะชี้ไปที่ lasc-erp */
export const fileUrl = (path) => {
  if (!path) return '';
  return /^(https?:|data:|blob:)/i.test(path) ? path : `${BACKEND_URL}/${path.replace(/^\/+/, '')}`;
};

// เซสชันเป็นคุกกี้ httpOnly ของ LASC ERP เบราว์เซอร์แนบให้เอง จึงไม่เก็บ token ในหน้าเว็บ
const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const ATTEMPT_KEY = 'student-profile.login-redirect-at';
const LOGIN_PATH = `${BASE_PATH}/login`;
const currentPath = () => `${window.location.pathname.slice(BASE_PATH.length) || '/'}${window.location.search}`;

// กำลังออกจากหน้านี้ไปเข้าสู่ระบบแล้ว: การเรียกซ้ำในหน้าเดียวกัน (StrictMode, 401 พร้อมกันหลายคำขอ) ไม่ใช่การวนล็อกอิน
let leaving = false;
window.addEventListener('pageshow', (event) => { if (event.persisted) leaving = false; });

/** ไปหน้าเข้าสู่ระบบของ LASC ERP แล้วกลับมาที่ path นี้ (ไม่รวม BASE_PATH); ถ้าเพิ่งวนกลับมาให้หยุดและแจ้งผู้ใช้ */
export const redirectToLogin = (to = currentPath(), { force = false } = {}) => {
  if (leaving && !force) return;
  leaving = true;
  const last = Number(sessionStorage.getItem(ATTEMPT_KEY)) || 0;
  if (!force && Date.now() - last < 15000) {
    window.location.replace(`${LOGIN_PATH}?error=session`);
    return;
  }
  sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()));
  window.location.assign(`${API_URL}/auth/login?to=${encodeURIComponent(to)}&from_theme=${getCurrentTheme()}`);
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && window.location.pathname !== LOGIN_PATH) redirectToLogin();
    return Promise.reject(error);
  }
);

export default api;
