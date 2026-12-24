const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { REQUESTS } = require('../config/sources');
const { publicInternals } = require('./requestRoutes');
const { requireNumericId } = require('../utils/helpers');

router.param('id', requireNumericId);

const { handleGetSingleRequest, updateStatusHandler, isCompanyResponseTokenUsable } = publicInternals;

/**
 * Public Request Routes — สำหรับสถานประกอบการตอบรับ/ปฏิเสธคำร้องผ่านลิงก์
 * Mount: /api/public/requests
 * ทุก endpoint บังคับ responseToken ที่ออกให้ผ่าน /api/requests/:id/response-qr (admin)
 * โทเค็นมีอายุ 7 วันและใช้งานได้ครั้งเดียว
 */
const requireCompanyResponseToken = async (req, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT details FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลคำร้อง' });
    if (!isCompanyResponseTokenUsable(rows[0].details, req.query.responseToken)) {
      return res.status(403).json({ success: false, message: 'ลิงก์ตอบรับไม่ถูกต้อง หมดอายุ หรือถูกใช้งานไปแล้ว' });
    }
    next();
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/public/requests/:id — สถานประกอบการดูรายละเอียดคำร้อง (ต้องมีโทเค็น)
router.get('/:id', requireCompanyResponseToken, handleGetSingleRequest);

const ACCEPTED_COMPANY_STATUSES = new Set([
  'สถานประกอบการตอบรับแล้ว',
  'สถานประกอบการตอบรับแล้ว (รอผู้ดูแลระบบกำหนดวัน)',
  'ตอบรับแล้ว',
  'COMPANY_ACCEPTED',
]);

const REJECTED_COMPANY_STATUSES = new Set([
  'ปฏิเสธ',
  'สถานประกอบการปฏิเสธ',
  'COMPANY_REJECTED',
]);

const ALLOWED_COMPANY_STATUS_CODES = new Set([
  'COMPANY_ACCEPTED',
  'COMPANY_REJECTED',
]);

// จำกัดสถานะที่รับผ่านลิงก์สาธารณะของบริษัทให้เหลือเฉพาะตอบรับหรือปฏิเสธเท่านั้น
const requireValidCompanyStatus = (req, res, next) => {
  const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
  const isAccept = ACCEPTED_COMPANY_STATUSES.has(status);
  const isReject = REJECTED_COMPANY_STATUSES.has(status);
  if (!status || (!isAccept && !isReject)) {
    return res.status(400).json({
      success: false,
      message: 'สถานะการตอบรับไม่ถูกต้อง (อนุญาตเฉพาะสถานะตอบรับหรือปฏิเสธจากสถานประกอบการเท่านั้น)',
    });
  }
  const rawCode = req.body?.statusCode;
  if (rawCode !== undefined && rawCode !== null && String(rawCode).trim() !== '') {
    const code = String(rawCode).trim();
    if (!ALLOWED_COMPANY_STATUS_CODES.has(code)) {
      return res.status(400).json({
        success: false,
        message: 'รหัสสถานะการตอบรับไม่ถูกต้อง (อนุญาตเฉพาะ COMPANY_ACCEPTED หรือ COMPANY_REJECTED)',
      });
    }
    if ((code === 'COMPANY_ACCEPTED' && !isAccept) || (code === 'COMPANY_REJECTED' && !isReject)) {
      return res.status(400).json({
        success: false,
        message: 'สถานะและรหัสสถานะไม่สอดคล้องกัน',
      });
    }
    req.body.statusCode = code;
  }
  req.body.status = status;
  next();
};

// ตอบรับต้องระบุผู้ลงนามครบ หรือมีหลักฐาน (ลายเซ็น/ไฟล์แนบ) อย่างใดอย่างหนึ่ง — ปฏิเสธไม่ต้องเซ็น
const requireSignatureForAccept = (req, res, next) => {
  const wantsAccept = req.body?.statusCode === 'COMPANY_ACCEPTED'
    || ACCEPTED_COMPANY_STATUSES.has(req.body?.status);
  const hasProof = req.body?.signature
    || req.body?.acceptanceDocument?.dataUrl
    || req.body?.companyResponse?.acceptanceDocument?.dataUrl;
  const hasSigner = Boolean(req.body?.signerName?.trim()) && Boolean(req.body?.signerPosition?.trim());
  if (wantsAccept && !hasProof && !hasSigner) {
    return res.status(400).json({ success: false, message: 'กรุณากรอกชื่อ-ตำแหน่งผู้ลงนาม ลงนามลายมือชื่อ หรือแนบไฟล์เอกสารตอบรับจากสถานประกอบการ' });
  }
  next();
};

// PATCH /api/public/requests/:id/status — สถานประกอบการตอบรับ/ปฏิเสธ (ต้องมีโทเค็น)
router.patch('/:id/status', requireCompanyResponseToken, requireValidCompanyStatus, requireSignatureForAccept, updateStatusHandler);

module.exports = router;
