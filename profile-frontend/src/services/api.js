import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'https://students.sci-sskru.com/api';

// เซสชันเป็นคุกกี้ httpOnly ของ LASC ERP เบราว์เซอร์แนบให้เอง จึงไม่เก็บ token ในหน้าเว็บ
const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const ATTEMPT_KEY = 'login-redirect-at';

/** ไปหน้าเข้าสู่ระบบของ LASC ERP แล้วกลับมาที่ path นี้; ถ้าเพิ่งวนกลับมาให้หยุดและแจ้งผู้ใช้ */
export const redirectToLogin = (to = `${window.location.pathname}${window.location.search}`, { force = false } = {}) => {
  const last = Number(sessionStorage.getItem(ATTEMPT_KEY)) || 0;
  if (!force && Date.now() - last < 15000) {
    window.location.replace('/login?error=session');
    return;
  }
  sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()));
  window.location.assign(`${API_URL}/auth/login?to=${encodeURIComponent(to)}`);
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && window.location.pathname !== '/login') redirectToLogin();
    return Promise.reject(error);
  }
);

export default api;
