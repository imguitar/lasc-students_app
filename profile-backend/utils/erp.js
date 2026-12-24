// ที่อยู่หน้าเว็บ lasc-erp (จุดเข้าสู่ระบบกลาง) และที่อยู่หน้าเว็บ profile (รวม /student-profile) สำหรับกลับมาหลังเข้าสู่ระบบและลิงก์ในอีเมล
const ERP_WEB_URL = (process.env.ERP_WEB_URL || 'http://127.0.0.1:5199').replace(/\/+$/, '');
const PROFILE_WEB_URL = (process.env.PROFILE_PUBLIC_URL || process.env.FRONTEND_URL || 'http://127.0.0.1:3000/student-profile').replace(/\/+$/, '');

const erpUrl = (path = '/') => `${ERP_WEB_URL}${path}`;

// lasc-erp ตรวจปลายทางกับ PROFILE_PUBLIC_URL ของตัวเองอีกชั้น; ที่นี่รับเฉพาะ path ภายใน profile
const loginUrl = (path) => {
  const safe = typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : '/';
  return erpUrl(`/api/student-apps/open?to=${encodeURIComponent(PROFILE_WEB_URL + safe)}`);
};

// ข้อมูลบุคลากร สาขา และบัญชีเจ้าหน้าที่มีที่แก้ที่เดียวคือ lasc-erp
const managedInErp = (what) => (req, res) =>
  res.status(403).json({ success: false, code: 'MANAGED_IN_ERP', message: `${what}จัดการในระบบ LASC ERP`, url: erpUrl('/personnel-admin') });

module.exports = { PROFILE_WEB_URL, erpUrl, loginUrl, managedInErp };
