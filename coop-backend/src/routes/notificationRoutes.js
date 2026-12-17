const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const {
  getUserPreferences,
  updateUserPreferences,
  generateLineLinkCode,
  linkLineAccountByCode,
  unlinkLineAccount,
} = require('../utils/notificationPreferenceService');
const {
  isLineConfigured,
  getLineChannelSecret,
  getLineAddFriendUrl,
  verifyLineSignature,
  replyLineMessages,
} = require('../utils/lineService');

const buildSafeSettingsResponse = (prefs) => ({
  email_enabled: prefs.email_enabled,
  line_enabled: prefs.line_enabled,
  line_linked: Boolean(prefs.line_user_id),
  line_linked_at: prefs.line_linked_at || null,
  line_configured: isLineConfigured(),
  line_oa_add_friend_url: getLineAddFriendUrl() || null,
  link_code_active: Boolean(
    prefs.line_link_code &&
    prefs.line_link_expires_at &&
    new Date(prefs.line_link_expires_at) > new Date()
  ),
  link_code: (
    prefs.line_link_code &&
    prefs.line_link_expires_at &&
    new Date(prefs.line_link_expires_at) > new Date()
  ) ? prefs.line_link_code : null,
  link_code_expires_at: prefs.line_link_expires_at || null,
});

// GET /api/notifications/settings — ดึงการตั้งค่าการแจ้งเตือนของผู้ใช้ปัจจุบัน (ไม่เปิดเผย raw line_user_id/secret)
router.get('/settings', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }
    const prefs = await getUserPreferences(userId);
    res.json({ success: true, data: buildSafeSettingsResponse(prefs) });
  } catch (error) {
    console.error('GET /api/notifications/settings Error:', error.message);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดการตั้งค่าการแจ้งเตือนได้' });
  }
});

// PUT /api/notifications/settings — อัปเดตการเปิด/ปิด Email และ LINE
router.put('/settings', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }
    const { email_enabled, line_enabled } = req.body || {};
    const updated = await updateUserPreferences(userId, { email_enabled, line_enabled });
    res.json({
      success: true,
      message: 'บันทึกการตั้งค่าการแจ้งเตือนเรียบร้อยแล้ว',
      data: buildSafeSettingsResponse(updated),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'ไม่สามารถบันทึกการตั้งค่าการแจ้งเตือนได้',
    });
  }
});

// POST /api/notifications/line/link-code — สร้างรหัสผูกบัญชี LINE แบบใช้ครั้งเดียว (อายุ 10 นาที)
router.post('/line/link-code', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }
    const { code, expiresAt } = await generateLineLinkCode(userId);
    res.json({
      success: true,
      message: 'สร้างรหัสเชื่อมต่อ LINE สำเร็จ กรุณาส่งรหัสนี้ในแชต LINE OA ภายใน 10 นาที',
      data: {
        code,
        expires_at: expiresAt,
        add_friend_url: getLineAddFriendUrl() || null,
      },
    });
  } catch (error) {
    console.error('POST /api/notifications/line/link-code Error:', error.message);
    res.status(500).json({ success: false, message: 'ไม่สามารถสร้างรหัสเชื่อมต่อ LINE ได้' });
  }
});

// DELETE /api/notifications/line/unlink — ยกเลิกการเชื่อมต่อบัญชี LINE
router.delete('/line/unlink', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }
    const updated = await unlinkLineAccount(userId);
    res.json({
      success: true,
      message: 'ยกเลิกการเชื่อมต่อบัญชี LINE เรียบร้อยแล้ว',
      data: buildSafeSettingsResponse(updated),
    });
  } catch (error) {
    console.error('DELETE /api/notifications/line/unlink Error:', error.message);
    res.status(500).json({ success: false, message: 'ไม่สามารถยกเลิกการเชื่อมต่อ LINE ได้' });
  }
});

// POST /api/notifications/line/webhook — Webhook สำหรับ LINE Messaging API (ตรวจสอบ x-line-signature)
router.post('/line/webhook', async (req, res) => {
  try {
    const channelSecret = getLineChannelSecret();
    if (channelSecret) {
      const signature = req.headers['x-line-signature'];
      if (!verifyLineSignature(req.rawBody, signature)) {
        return res.status(401).json({ success: false, message: 'Invalid LINE signature' });
      }
    }

    const events = Array.isArray(req.body?.events) ? req.body.events : [];
    for (const event of events) {
      if (event.type !== 'message' || event.message?.type !== 'text') continue;
      const lineUserId = event.source?.userId;
      const text = String(event.message.text || '').trim();
      const match = /\b(LASC-[A-Z0-9]{6})\b/i.exec(text);
      if (!match || !lineUserId) continue;

      const linkResult = await linkLineAccountByCode(match[1], lineUserId);
      if (event.replyToken) {
        if (linkResult.ok) {
          await replyLineMessages(event.replyToken, [{
            type: 'text',
            text: 'เชื่อมต่อบัญชี LINE กับระบบฝึกงาน LASC SSKRU สำเร็จแล้ว และเปิดใช้งานการแจ้งเตือนผ่าน LINE ให้ท่านอัตโนมัติ',
          }]);
        } else {
          const reasonMsg = linkResult.reason === 'expired'
            ? 'รหัสเชื่อมต่อหมดอายุแล้ว กรุณาสร้างรหัสใหม่ในหน้าตั้งค่าของระบบ'
            : 'ไม่พบรหัสเชื่อมต่อนี้ กรุณาตรวจสอบรหัสในหน้าตั้งค่าของระบบอีกครั้ง';
          await replyLineMessages(event.replyToken, [{ type: 'text', text: reasonMsg }]);
        }
      }
    }

    res.json({ success: true });
  } catch (error) {
    console.error('POST /api/notifications/line/webhook Error:', error.message);
    res.status(500).json({ success: false, message: 'Webhook error' });
  }
});

// GET /api/notifications — การแจ้งเตือนล่าสุดของผู้ใช้ปัจจุบัน (สูงสุด 50 รายการ)
router.get('/', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      console.warn('GET /api/notifications: Unauthorized - req.user is missing or has no id:', req.user);
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }

    // แนบ department ของคำร้องที่เกี่ยวข้อง (ถ้ามี) เพื่อให้ frontend กรองตามสาขาวิชาได้
    const [rows] = await pool.query(
      `SELECT n.*, r.department AS department
       FROM notifications n
       LEFT JOIN requests r ON r.id = n.request_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC LIMIT 50`,
      [userId]
    );
    res.json({ success: true, data: rows || [] });
  } catch (error) {
    console.error('GET /api/notifications Error:', error);
    res.status(500).json({ success: false, message: error.message || 'Internal Server Error' });
  }
});

// PATCH /api/notifications/read-all — ทำเครื่องหมายว่าอ่านทั้งหมด
router.patch('/read-all', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      console.warn('PATCH /api/notifications/read-all: Unauthorized - req.user is missing or has no id:', req.user);
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }

    await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [userId]);
    res.json({ success: true, message: 'ทำเครื่องหมายว่าอ่านทั้งหมดเรียบร้อยแล้ว' });
  } catch (error) {
    console.error('PATCH /api/notifications/read-all Error:', error);
    res.status(500).json({ success: false, message: error.message || 'Internal Server Error' });
  }
});

// PATCH /api/notifications/:id/read — ทำเครื่องหมายว่าอ่านรายการเดียว
router.patch('/:id/read', authenticate, async (req, res) => {
  try {
    const userId = req.user?.id || req.user?.userId;
    if (!userId) {
      console.warn(`PATCH /api/notifications/${req.params.id}/read: Unauthorized - req.user is missing or has no id:`, req.user);
      return res.status(401).json({ success: false, message: 'ไม่พบข้อมูลผู้ใช้งาน (Unauthorized)' });
    }

    await pool.query('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [req.params.id, userId]);
    res.json({ success: true, message: 'ทำเครื่องหมายว่าอ่านเรียบร้อยแล้ว' });
  } catch (error) {
    console.error(`PATCH /api/notifications/${req.params.id}/read Error:`, error);
    res.status(500).json({ success: false, message: error.message || 'Internal Server Error' });
  }
});

module.exports = router;
