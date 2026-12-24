const pool = require('../config/db');
const { USERS } = require('../config/sources');

/**
 * ยืนยันตัวตนด้วยเซสชันของ lasc-erp โดยตรง: คุกกี้ `<prefix>.session_token` = `<token>.<ลายเซ็น>`
 * token เป็นค่าสุ่มที่ต้องตรงกับแถวใน iam.sessions ที่ยังไม่หมดอายุ และบัญชีต้องยังเปิดใช้งาน
 * จึงไม่ต้องแชร์ AUTH_SECRET และออกจากระบบที่ไหนก็มีผลทุกระบบทันที
 */
const COOKIE = `${process.env.AUTH_COOKIE_PREFIX || 'lasc'}.session_token`;
const SESSION_SECONDS = 8 * 60 * 60; // เท่ากับ expiresIn ของ lasc-erp

const readCookie = (req) => {
  const cookies = new Map(String(req.headers.cookie || '').split(';').map((part) => {
    const at = part.indexOf('=');
    return at < 0 ? ['', ''] : [part.slice(0, at).trim(), part.slice(at + 1).trim()];
  }));
  const name = [`__Secure-${COOKIE}`, COOKIE].find((candidate) => cookies.get(candidate));
  if (!name) return null;
  try {
    const value = decodeURIComponent(cookies.get(name));
    const token = value.split('.')[0];
    return token ? { name, value, token } : null;
  } catch (_) {
    return null;
  }
};

const cookieOptions = (name) => ({
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  secure: name.startsWith('__Secure-'),
  ...(process.env.AUTH_COOKIE_DOMAIN ? { domain: process.env.AUTH_COOKIE_DOMAIN } : {}),
});

const toUser = (row) => ({
  id: row.id,
  username: row.username,
  role: row.role,
  name: [row.firstname, row.lastname].filter(Boolean).join(' ') || row.username,
  studentId: row.studentId || null,
  department: row.department || null,
  organizationId: row.organization_id || null,
  isProgramChair: Boolean(row.isDepartmentHead),
});

const authenticate = async (req, res, next) => {
  const cookie = readCookie(req);
  if (!cookie) return res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' });
  try {
    // ค้นผู้ใช้ด้วย id จาก subquery เพื่อให้ใช้ดัชนีได้ ถ้า JOIN จะคำนวณ view ของผู้ใช้ทุกคนทุกคำขอ
    const [rows] = await pool.query(
      `SELECT u.*, (SELECT s.updated_at < now() - interval '1 hour' FROM iam.sessions s WHERE s.token = $1) AS stale
       FROM ${USERS} u
       WHERE u.id = (SELECT s.user_id FROM iam.sessions s WHERE s.token = $1 AND s.expires_at > now()) AND u."isActive"`,
      [cookie.token]
    );
    if (!rows[0]) return res.status(401).json({ success: false, message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
    if (rows[0].stale) {
      // ต่ออายุแบบเดียวกับ lasc-erp (ชั่วโมงละครั้ง) เพื่อไม่ให้หลุดขณะใช้งาน coop อย่างเดียว
      await pool.query("UPDATE iam.sessions SET expires_at = now() + $2 * interval '1 second', updated_at = now() WHERE token = $1", [cookie.token, SESSION_SECONDS]);
      res.cookie(cookie.name, cookie.value, { ...cookieOptions(cookie.name), maxAge: SESSION_SECONDS * 1000 });
    }
    req.user = toUser(rows[0]);
    next();
  } catch (error) {
    console.error('[Auth] ตรวจเซสชันไม่สำเร็จ:', error.message);
    res.status(503).json({ success: false, message: 'ระบบยืนยันตัวตนขัดข้องชั่วคราว' });
  }
};

/** รหัสบัญชีของผู้ที่เปิดหน้าสาธารณะ; null = ไม่ได้ล็อกอินหรือเซสชันหมดอายุ (ไม่ตอบ 401) */
const sessionAccountId = async (req) => {
  const cookie = readCookie(req);
  if (!cookie) return null;
  const [rows] = await pool.query('SELECT user_id FROM iam.sessions WHERE token = $1 AND expires_at > now()', [cookie.token]);
  return rows[0]?.user_id || null;
};

const signOut = async (req, res) => {
  const cookie = readCookie(req);
  if (!cookie) return;
  await pool.query('DELETE FROM iam.sessions WHERE token = $1', [cookie.token]);
  res.clearCookie(cookie.name, cookieOptions(cookie.name));
};

const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์เข้าถึง' });
  }
  next();
};

module.exports = { authenticate, authorize, sessionAccountId, signOut };
