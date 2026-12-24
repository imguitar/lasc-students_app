// ที่อยู่หน้าเว็บ lasc-erp (จุดเข้าสู่ระบบกลาง) และที่อยู่หน้าเว็บ profile (รวม /student-profile) สำหรับกลับมาหลังเข้าสู่ระบบและลิงก์ในอีเมล
const ERP_WEB_URL = (process.env.ERP_WEB_URL || 'http://127.0.0.1:5199').replace(/\/+$/, '');
const PROFILE_WEB_URL = (process.env.PROFILE_PUBLIC_URL || process.env.FRONTEND_URL || 'http://127.0.0.1:3000/student-profile').replace(/\/+$/, '');

const erpUrl = (path = '/') => `${ERP_WEB_URL}${path}`;

// lasc-erp ตรวจปลายทางกับ PROFILE_PUBLIC_URL ของตัวเองอีกชั้น; ที่นี่รับเฉพาะ path ภายใน profile
const loginUrl = (path, fromTheme) => {
  const safe = typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : '/';
  const themeParam = fromTheme === 'light' || fromTheme === 'dark' ? `&from_theme=${fromTheme}` : '';
  return erpUrl(`/api/student-apps/open?to=${encodeURIComponent(PROFILE_WEB_URL + safe)}${themeParam}`);
};

// ข้อมูลบุคลากร สาขา และบัญชีเจ้าหน้าที่มีที่แก้ที่เดียวคือ lasc-erp
const managedInErp = (what) => (req, res) =>
  res.status(403).json({ success: false, code: 'MANAGED_IN_ERP', message: `${what}จัดการในระบบ LASC ERP`, url: erpUrl('/personnel-admin') });

/**
 * ส่งต่อคำขอของผู้ใช้ไปที่บัญชีกลางของ lasc-erp ด้วยเซสชันของผู้ใช้เอง: การตรวจสิทธิ์ รหัสผ่านเดิม ความซ้ำซ้อน และ audit อยู่ที่นั่นที่เดียว
 * ERP_API_URL ใช้เมื่อ backend นี้เข้าถึง lasc-erp ด้วยที่อยู่ต่างจากเบราว์เซอร์ (เช่น ใน container)
 */
const ERP_API_URL = (process.env.ERP_API_URL || ERP_WEB_URL).replace(/\/+$/, '');
const callErp = async (req, method, path, body) => {
  let response;
  try {
    response = await fetch(`${ERP_API_URL}${path}`, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: { cookie: req.headers.cookie || '', origin: new URL(ERP_WEB_URL).origin, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    console.error('[ERP]', error.cause?.code || error.name);
    return { status: 503, body: { success: false, message: 'เชื่อมต่อ LASC ERP ไม่ได้ กรุณาลองใหม่อีกครั้ง' } };
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data) return { status: 200, body: { success: true, data } };
  const { code, message, issues } = data?.error || {};
  return { status: response.status >= 400 ? response.status : 502, body: { success: false, code, message: issues?.[0]?.message || message || 'LASC ERP ตอบกลับไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' } };
};

// แก้ได้เองเฉพาะข้อมูลติดต่อ; บทบาท สาขา รหัสนักศึกษา และชื่อ เป็นข้อมูลจากทะเบียนกลาง
const CONTACT_KEYS = ['email', 'phone', 'address', 'expectedVersion'];
const ownAccount = {
  getContact: async (req, res) => { const { status, body } = await callErp(req, 'GET', '/api/account/contact'); res.status(status).json(body); },
  updateContact: async (req, res) => {
    const locked = Object.keys(req.body || {}).filter((key) => !CONTACT_KEYS.includes(key));
    if (locked.length > 0) return res.status(403).json({ success: false, code: 'FIELD_LOCKED', message: 'แก้ไขเองได้เฉพาะอีเมล เบอร์โทรศัพท์ และที่อยู่ ข้อมูลอื่นมาจากทะเบียนกลาง' });
    const { status, body } = await callErp(req, 'PATCH', '/api/account/contact', req.body || {});
    return res.status(status).json(body);
  },
  changePassword: async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const { status, body } = await callErp(req, 'POST', '/api/account/password', { currentPassword: currentPassword || undefined, newPassword });
    res.status(status).json(body);
  },
  setAvatar: async (req, res) => { const { status, body } = await callErp(req, 'PUT', '/api/account/avatar', { dataUrl: req.body?.dataUrl }); res.status(status).json(body); },
  removeAvatar: async (req, res) => { const { status, body } = await callErp(req, 'DELETE', '/api/account/avatar'); res.status(status).json(body); },
};

module.exports = { PROFILE_WEB_URL, erpUrl, loginUrl, managedInErp, ownAccount };
