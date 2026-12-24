const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { REQUESTS } = require('../config/sources');
const { authenticate } = require('../middlewares/auth');
const { sendError } = require('../utils/helpers');
const { assertStudentVisible } = require('../utils/oversight');
const {
  sendStatusNotifyEmail,
  findStudentEmail,
  isGmailConfigured,
} = require('../utils/mailer');

// POST /api/internship/status-notify — ส่งอีเมลแจ้งเตือนเมื่อสถานะคำร้องเปลี่ยน
// Body: { requestId หรือ studentId, status, comment? }
// ผู้รับและข้อมูลในอีเมลมาจากคำร้อง/ทะเบียนนักศึกษาในฐานข้อมูลเท่านั้น — ไม่รับปลายทางจาก body ไม่ว่าบทบาทใด
router.post('/status-notify', authenticate, async (req, res) => {
  try {
    const { requestId, status, comment, to } = req.body || {};

    if (to !== undefined) {
      return res.status(400).json({ success: false, message: 'ระบุอีเมลผู้รับเองไม่ได้ ระบบส่งถึงนักศึกษาเจ้าของคำร้องเท่านั้น' });
    }
    if (!status) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุสถานะ (status)' });
    }
    if (!req.body.studentId && !requestId) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุ requestId หรือ studentId' });
    }

    let request = null;
    if (requestId) {
      if (!Number.isInteger(Number(requestId))) return res.status(400).json({ success: false, message: 'รหัสคำร้องไม่ถูกต้อง' });
      const [rows] = await pool.query(`SELECT id, "studentId", "studentName", company, position FROM ${REQUESTS} requests WHERE id = $1`, [Number(requestId)]);
      request = rows[0];
      if (!request) return res.status(404).json({ success: false, message: 'ไม่พบคำร้อง' });
      if (req.body.studentId && String(req.body.studentId).trim() !== request.studentId) {
        return res.status(400).json({ success: false, message: 'นักศึกษาไม่ตรงกับเจ้าของคำร้อง' });
      }
    }

    // นักศึกษาส่งแจ้งเตือนได้เฉพาะคำร้องของตัวเอง อาจารย์เฉพาะนักศึกษาในความรับผิดชอบ
    const studentId = request ? request.studentId : String(req.body.studentId).trim();
    await assertStudentVisible(req.user, studentId);
    const [[student]] = await pool.query("SELECT concat_ws(' ', first_name_th, last_name_th) AS name FROM public.students WHERE student_code = $1", [studentId]);
    const recipient = student && await findStudentEmail(studentId);
    if (!recipient) {
      return res.status(404).json({ success: false, message: 'ไม่พบอีเมลผู้รับในระบบ' });
    }

    const result = await sendStatusNotifyEmail({
      to: recipient,
      studentName: request?.studentName || student.name,
      studentId,
      requestId: request?.id,
      status,
      comment,
      company: request?.company,
      position: request?.position,
    });

    if (!result.success) {
      const statusCode = result.simulated ? 200 : 502;
      return res.status(statusCode).json({
        success: result.simulated,
        simulated: Boolean(result.simulated),
        message: result.simulated
          ? 'ยังไม่ได้ตั้งค่า Gmail OAuth2 — ไม่ได้ส่งอีเมลจริง (ดู console)'
          : `ส่งอีเมลไม่สำเร็จ: ${result.error || result.reason}`,
        ...result,
      });
    }

    return res.json({ success: true, message: `ส่งอีเมลแจ้งเตือนถึง ${recipient} แล้ว`, messageId: result.messageId });
  } catch (error) {
    if (error.statusCode) return sendError(res, error);
    console.error('[Internship] status-notify error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/internship/status-notify/config — ตรวจว่า Gmail OAuth2 ตั้งค่าครบไหม (debug)
router.get('/status-notify/config', authenticate, (req, res) => {
  res.json({ success: true, gmailConfigured: isGmailConfigured() });
});

module.exports = router;
