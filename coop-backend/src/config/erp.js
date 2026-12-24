// ที่อยู่หน้าเว็บ lasc-erp (จุดเข้าสู่ระบบกลาง) และที่อยู่หน้าเว็บ coop สำหรับกลับมาหลังเข้าสู่ระบบ
const ERP_WEB_URL = (process.env.ERP_WEB_URL || 'http://127.0.0.1:5199').replace(/\/+$/, '');
const COOP_WEB_URL = (process.env.COOP_PUBLIC_URL || process.env.FRONTEND_URL || 'http://127.0.0.1:5173/coop').replace(/\/+$/, '');

const erpUrl = (path = '/') => `${ERP_WEB_URL}${path}`;

// lasc-erp ตรวจปลายทางกับ COOP_PUBLIC_URL ของตัวเองอีกชั้น; ที่นี่รับเฉพาะ path ภายใน coop (ไม่รวม /coop)
const loginUrl = (path) => {
  const safe = typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : '/';
  return erpUrl(`/api/student-apps/open?to=${encodeURIComponent(COOP_WEB_URL + safe)}`);
};

module.exports = { erpUrl, loginUrl, COOP_WEB_URL };
