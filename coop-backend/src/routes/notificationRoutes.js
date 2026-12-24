const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const { erpUrl } = require('../config/erp');
const { getUserPreferences, updateUserPreferences } = require('../utils/notificationPreferenceService');
const { TYPE_PREFIX } = require('../utils/notificationService');
const { isLineConfigured, getLineAddFriendUrl } = require('../utils/lineService');

router.use(authenticate);

const settingsResponse = (prefs) => ({
  email_enabled: prefs.email_enabled,
  line_enabled: prefs.line_enabled,
  line_linked: Boolean(prefs.line_user_id),
  line_linked_at: prefs.line_linked_at || null,
  line_configured: isLineConfigured(),
  line_oa_add_friend_url: getLineAddFriendUrl() || null,
  // การผูก/ยกเลิกบัญชี LINE ทำที่บัญชีกลางของ lasc-erp ที่เดียว
  line_link_url: erpUrl('/account/security'),
});

// GET /api/notifications/settings — การตั้งค่าแจ้งเตือนของผู้ใช้ปัจจุบัน (ไม่เปิดเผย LINE user id)
router.get('/settings', async (req, res) => {
  try {
    res.json({ success: true, data: settingsResponse(await getUserPreferences(req.user.id)) });
  } catch (error) {
    console.error('GET /api/notifications/settings Error:', error.message);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดการตั้งค่าการแจ้งเตือนได้' });
  }
});

// PUT /api/notifications/settings — เปิด/ปิด Email และ LINE
router.put('/settings', async (req, res) => {
  try {
    const { email_enabled, line_enabled } = req.body || {};
    const updated = await updateUserPreferences(req.user.id, { email_enabled, line_enabled });
    res.json({ success: true, message: 'บันทึกการตั้งค่าการแจ้งเตือนเรียบร้อยแล้ว', data: settingsResponse(updated) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message || 'ไม่สามารถบันทึกการตั้งค่าการแจ้งเตือนได้' });
  }
});

// GET /api/notifications — การแจ้งเตือนล่าสุดของผู้ใช้ปัจจุบัน (สูงสุด 50 รายการ)
// แนบ department ของคำร้องที่เกี่ยวข้อง (ถ้ามี) เพื่อให้ frontend กรองตามสาขาวิชาได้
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT n.id, n.account_id AS user_id, substr(n.type, length($2) + 1) AS type, n.title, n.message, n.link_path AS link, i.id AS request_id, n.is_read, n.created_at, i.department_name AS department
       FROM notification.inbox n LEFT JOIN coop.internships i ON i.id::text = n.reference_id
       WHERE n.account_id = $1 AND starts_with(n.type, $2)
       ORDER BY n.created_at DESC LIMIT 50`,
      [req.user.id, TYPE_PREFIX]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('GET /api/notifications Error:', error.message);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดการแจ้งเตือนได้' });
  }
});

const markRead = async (req, res, id, message) => {
  try {
    await pool.query(
      `UPDATE notification.inbox SET is_read = true, read_at = now()
       WHERE account_id = $1 AND starts_with(type, $2) AND NOT is_read AND ($3::text IS NULL OR id::text = $3)`,
      [req.user.id, TYPE_PREFIX, id]
    );
    res.json({ success: true, message });
  } catch (error) {
    console.error('PATCH /api/notifications Error:', error.message);
    res.status(500).json({ success: false, message: 'ไม่สามารถบันทึกสถานะการอ่านได้' });
  }
};

// PATCH /api/notifications/read-all — ทำเครื่องหมายว่าอ่านทั้งหมด
router.patch('/read-all', (req, res) => markRead(req, res, null, 'ทำเครื่องหมายว่าอ่านทั้งหมดเรียบร้อยแล้ว'));

// PATCH /api/notifications/:id/read — ทำเครื่องหมายว่าอ่านรายการเดียว
router.patch('/:id/read', (req, res) => markRead(req, res, req.params.id, 'ทำเครื่องหมายว่าอ่านเรียบร้อยแล้ว'));

module.exports = router;
