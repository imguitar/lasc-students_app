// ที่อยู่หน้าเว็บ lasc-erp (จุดเข้าสู่ระบบกลาง) และที่อยู่หน้าเว็บ coop สำหรับกลับมาหลังเข้าสู่ระบบ
const ERP_WEB_URL = (process.env.ERP_WEB_URL || 'http://127.0.0.1:5199').replace(/\/+$/, '');
const COOP_WEB_URL = (process.env.COOP_PUBLIC_URL || process.env.FRONTEND_URL || 'http://127.0.0.1:5173/coop').replace(/\/+$/, '');

const erpUrl = (path = '/') => `${ERP_WEB_URL}${path}`;

// lasc-erp ตรวจปลายทางกับ STUDENT_APP_ORIGINS อีกชั้น; ที่นี่รับเฉพาะ path ภายใน coop
const loginUrl = (path) => {
  const safe = typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : '/';
  return erpUrl(`/api/student-apps/open?to=${encodeURIComponent(new URL(safe, `${COOP_WEB_URL}/`).href)}`);
};

module.exports = { erpUrl, loginUrl, COOP_WEB_URL };
