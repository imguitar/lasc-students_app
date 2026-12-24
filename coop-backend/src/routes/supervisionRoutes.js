const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/auth');
const { requireNumericId, sendError } = require('../utils/helpers');
const supervisions = require('../utils/supervisionService');

router.use(authenticate, authorize('admin', 'advisor'));
router.param('id', requireNumericId);

const respond = (status, message, work) => async (req, res) => {
  try {
    res.status(status).json({ success: true, message, data: await work(req) });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/supervisions?status=&from=&to= — รายการนิเทศที่ผู้ใช้เห็นได้
router.get('/', respond(200, undefined, (req) => supervisions.list(req.user, req.query)));

// GET /api/supervisions/hours?from=&to= — ชั่วโมงที่ยืนยันแล้วของตนเอง (นิเทศกลุ่มนับเวลาจริงครั้งเดียว)
router.get('/hours', respond(200, undefined, (req) => supervisions.confirmedHours(req.user, req.query)));

// POST /api/supervisions — { requestIds, date, startTime, endTime, hours?, mode, note, advisorId }
router.post('/', respond(201, 'บันทึกนัดนิเทศสำเร็จ', (req) => supervisions.schedule(req.user, req.body?.requestIds, req.body)));

// PATCH /api/supervisions/:id — แก้เวลา/ชั่วโมง; applyToGroup = ใช้กับทุกคนที่นิเทศพร้อมกัน
router.patch('/:id', respond(200, 'บันทึกเวลานิเทศสำเร็จ', (req) => supervisions.update(req.user, req.params.id, req.body || {})));

// PATCH /api/supervisions/:id/status — { status: 'approved' | 'scheduled' | 'cancelled', applyToGroup? }
router.patch('/:id/status', respond(200, 'บันทึกสถานะการนิเทศสำเร็จ', (req) => supervisions.setStatus(req.user, req.params.id, req.body || {})));

module.exports = router;
