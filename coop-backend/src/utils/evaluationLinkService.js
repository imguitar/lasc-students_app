const crypto = require('node:crypto');
const pool = require('../config/db');

/**
 * ลิงก์แบบประเมินของสถานประกอบการ: ผู้ประเมินไม่มีบัญชี ลิงก์จึงต้องมี token สุ่มที่เดาไม่ได้
 * หนึ่งคำร้องมี token เดียวและใช้ค่าเดิมทุกครั้งที่ส่งซ้ำ ลิงก์ในอีเมลฉบับก่อนจึงยังเปิดได้
 */
const ensureEvaluationToken = async (internshipId) => {
  await pool.query('INSERT INTO coop.evaluation_links (internship_id, token) VALUES ($1, $2) ON CONFLICT (internship_id) DO NOTHING',
    [internshipId, crypto.randomBytes(32).toString('base64url')]);
  const [[row]] = await pool.query('SELECT token FROM coop.evaluation_links WHERE internship_id = $1', [internshipId]);
  return row.token;
};

// รองรับทั้ง FRONTEND_URL=https://domain.com (ไม่มี /coop) และ COOP_PUBLIC_URL=https://domain.com/coop
const buildEvaluationUrl = async (internshipId) => {
  let base = (process.env.COOP_PUBLIC_URL || process.env.FRONTEND_URL || 'http://localhost:5173/coop').replace(/\/+$/, '');
  if (!base.endsWith('/coop')) base += '/coop';
  return `${base}/public/evaluate/${internshipId}?token=${await ensureEvaluationToken(internshipId)}`;
};

const digest = (value) => crypto.createHash('sha256').update(value).digest();

// ไม่มี token = 401, token ผิดหรือไม่มีคำร้องนี้ = 403 ข้อความเดียวกัน จึงใช้ไล่หาเลขคำร้องไม่ได้
const requireEvaluationToken = (param) => async (req, res, next) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(401).json({ success: false, message: 'ลิงก์แบบประเมินไม่ครบ กรุณาเปิดจากลิงก์เต็มในอีเมล หรือขอลิงก์ใหม่จากเจ้าหน้าที่คณะ' });
    const [rows] = await pool.query('SELECT token FROM coop.evaluation_links WHERE internship_id = $1', [req.params[param]]);
    if (typeof token !== 'string' || !rows[0] || !crypto.timingSafeEqual(digest(rows[0].token), digest(token))) {
      return res.status(403).json({ success: false, message: 'ลิงก์แบบประเมินไม่ถูกต้อง กรุณาขอลิงก์ใหม่จากเจ้าหน้าที่คณะ' });
    }
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = { buildEvaluationUrl, requireEvaluationToken };
