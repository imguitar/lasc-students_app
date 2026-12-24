import axios from 'axios';
import { redirectToLogin } from '../utils/sso';

const getApiBaseUrl = () => {
  let url = import.meta.env.VITE_API_BASE_URL || 'https://students.sci-sskru.com/coop/api';
  const isProductionHost = window.location.hostname === 'students.sci-sskru.com';
  const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);

  if (isProductionHost && isLocalApi) {
    url = `${window.location.origin}/coop/api`;
  }

  url = url.trim().replace(/\/+$/, '');
  if (!url.endsWith('/api') && !url.includes('/api/')) {
    url += '/api';
  }
  return url;
};

export const API_BASE = getApiBaseUrl();

// เซสชันเป็นคุกกี้ httpOnly ของ LASC ERP เบราว์เซอร์แนบให้เอง จึงไม่เก็บ token ในหน้าเว็บ
const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Handle 401 responses (เซสชันหมดอายุหรือออกจากระบบแล้ว)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const path = window.location.pathname;
      if (!path.startsWith('/coop/public/')) {
        localStorage.removeItem('user');
        if (path !== '/coop/') {
          redirectToLogin();
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
