const { readCookie, findSessionUser, extendSession } = require('../utils/session');

const auth = async (req, res, next) => {
  const cookie = readCookie(req.headers.cookie);
  if (!cookie) {
    return res.status(401).json({ success: false, message: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' });
  }
  try {
    const session = await findSessionUser(cookie.token);
    if (!session) {
      return res.status(401).json({ success: false, message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
    }
    if (session.stale) await extendSession(res, cookie);
    req.user = session.user;
    req.userId = session.user.id;
    next();
  } catch (error) {
    console.error('Auth Middleware Error:', error.message);
    res.status(503).json({ success: false, message: 'ระบบยืนยันตัวตนขัดข้องชั่วคราว' });
  }
};

// Check user role
const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์ทำรายการนี้' });
  }
  next();
};

module.exports = { auth, authorize };
