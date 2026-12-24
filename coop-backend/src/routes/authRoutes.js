const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, signOut } = require('../middlewares/auth');
const { erpUrl, loginUrl, ownAccount } = require('../config/erp');
const { toFrontendUser, USER_SELECT_SQL, sendError } = require('../utils/helpers');

// บัญชี รหัสผ่าน Google และ LINE Login อยู่ที่ lasc-erp ที่เดียว ระบบนี้ใช้เซสชันเดียวกัน (ดู middlewares/auth.js)

// GET /api/auth/login?next=/dashboard — ไปหน้าเข้าสู่ระบบกลาง แล้วกลับมาที่หน้าเดิมของ coop
router.get('/login', (req, res) => res.redirect(302, loginUrl(req.query.next, req.query.from_theme)));

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`${USER_SELECT_SQL} WHERE u.id = $1`, [req.user.id]);
    const frontendUser = toFrontendUser(rows[0]);
    let advisorCode = null;
    if (!rows[0]?.student_id && !rows[0]?.student_code) {
      try {
        const [codeRows] = await pool.query(
          'SELECT core.ensure_advisor_code($1, $2::uuid) AS advisor_code',
          [rows[0].id, rows[0].person_id || null]
        );
        advisorCode = codeRows?.[0]?.advisor_code || null;
      } catch (codeErr) {
        console.warn('[auth/me] advisor_code lookup failed:', codeErr.message);
      }
    }
    res.json({ success: true, user: { ...frontendUser, advisor_code: advisorCode, account_url: erpUrl('/account') } });
  } catch (error) {
    sendError(res, error);
  }
});

// POST /api/auth/logout — ออกจากระบบทุกแอปที่ใช้เซสชันนี้
router.post('/logout', async (req, res) => {
  try {
    await signOut(req, res);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error);
  }
});

// ข้อมูลติดต่อ รูป และรหัสผ่านของบัญชีตนเอง: บันทึกที่บัญชีกลางของ lasc-erp
router.get('/contact', authenticate, ownAccount.getContact);
router.patch('/contact', authenticate, ownAccount.updateContact);
router.post('/password', authenticate, ownAccount.changePassword);
router.put('/avatar', authenticate, ownAccount.setAvatar);
router.delete('/avatar', authenticate, ownAccount.removeAvatar);

module.exports = router;
