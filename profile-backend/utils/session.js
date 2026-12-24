const prisma = require('../prismaClient');

/**
 * ยืนยันตัวตนด้วยเซสชันของ lasc-erp โดยตรง: คุกกี้ `<prefix>.session_token` = `<token>.<ลายเซ็น>`
 * token เป็นค่าสุ่มที่ต้องตรงกับแถวใน iam.sessions ที่ยังไม่หมดอายุ และบัญชีต้องยังเปิดใช้งาน
 * จึงไม่ต้องแชร์ AUTH_SECRET และออกจากระบบที่ไหนก็มีผลทุกระบบทันที (ใช้หลักเดียวกับ coop-backend/src/middlewares/auth.js)
 */
const COOKIE = `${process.env.AUTH_COOKIE_PREFIX || 'lasc'}.session_token`;
const SESSION_SECONDS = 8 * 60 * 60; // เท่ากับ expiresIn ของ lasc-erp

const readCookie = (header) => {
  const cookies = new Map(String(header || '').split(';').map((part) => {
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

const findSessionUser = async (token) => {
  const [row] = await prisma.$queryRaw`
    SELECT u.id, u.username, u.email, u.role, u.is_active AS "isActive", u.student_id, u.person_id,
      u.created_at AS "createdAt", u.updated_at AS "updatedAt", s.updated_at < now() - interval '1 hour' AS stale
    FROM iam.sessions s JOIN student_app.users u ON u.id = s.user_id
    WHERE s.token = ${token} AND s.expires_at > now() AND u.is_active`;
  if (!row) return null;
  const { stale, ...user } = row;
  return { user, stale };
};

// ต่ออายุแบบเดียวกับ lasc-erp (ชั่วโมงละครั้ง) เพื่อไม่ให้หลุดขณะใช้งาน profile อย่างเดียว
const extendSession = async (res, cookie) => {
  await prisma.$executeRaw`UPDATE iam.sessions SET expires_at = now() + ${SESSION_SECONDS}::int * interval '1 second', updated_at = now() WHERE token = ${cookie.token}`;
  res.cookie(cookie.name, cookie.value, { ...cookieOptions(cookie.name), maxAge: SESSION_SECONDS * 1000 });
};

const signOut = async (req, res) => {
  const cookie = readCookie(req.headers.cookie);
  if (!cookie) return;
  await prisma.$executeRaw`DELETE FROM iam.sessions WHERE token = ${cookie.token}`;
  res.clearCookie(cookie.name, cookieOptions(cookie.name));
};

module.exports = { readCookie, findSessionUser, extendSession, signOut };
