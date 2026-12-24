const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { INTERNSHIP_ROUNDS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { getHolidaySet } = require('./holidayRoutes');
const { computeEndDate, isValidYMD, DEFAULT_REQUIRED_HOURS } = require('../utils/workingDays');

const { requireNumericId } = require('../utils/helpers');

// id ในฐานข้อมูลเป็นจำนวนเต็ม — ค่าอื่นถือว่าไม่พบ
router.param('id', requireNumericId);

// รอบปฏิทินฝึกงานกลางต่อภาคการศึกษา (coop.internship_rounds) — แอดมินประกาศครั้งเดียว ระบบเติมวันให้คำร้องทั้งเทอม
// วันสิ้นสุดฝึกงานจากวันเริ่ม + ชั่วโมงตามหลักสูตร (นับเฉพาะ จ.-ศ. และข้ามวันหยุดในตาราง public_holidays)
const calcRoundEndDate = async (startDate, requiredHours) => {
  const holidays = await getHolidaySet();
  return computeEndDate(String(startDate).slice(0, 10), requiredHours, holidays);
};
const normalizeHours = (h) => {
  const n = Math.round(Number(h));
  return Number.isFinite(n) && n > 0 && n <= 5000 ? n : DEFAULT_REQUIRED_HOURS;
};

// GET /api/internship-rounds/preview-end-date?start=YYYY-MM-DD&hours=300 — ตรวจผลคำนวณวันสิ้นสุด (ไม่บันทึก)
router.get('/internship-rounds/preview-end-date', async (req, res) => {
  try {
    const start = String(req.query.start || '').slice(0, 10);
    if (!isValidYMD(start)) return res.status(400).json({ success: false, message: 'รูปแบบวันเริ่มไม่ถูกต้อง' });
    const result = await calcRoundEndDate(start, normalizeHours(req.query.hours));
    res.json({ success: true, data: { startDate: start, requiredHours: normalizeHours(req.query.hours), ...result } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// semester '1'/'2' ↔ details.internshipTerm — คำร้องเก็บได้หลายรูปแบบ
// (ฟอร์มนักศึกษา: 'term1'/'term2', schedule modal แอดมิน: 'ภาคการศึกษาที่ 1'/'ภาคการศึกษาที่ 2')
const SEMESTER_TERM_VARIANTS = {
  '1': ['term1', 'ภาคการศึกษาที่ 1', '1'],
  '2': ['term2', 'ภาคการศึกษาที่ 2', '2'],
  'summer': ['summer', 'ภาคฤดูร้อน'],
};

// สถานะคำร้องที่ยังอยู่ก่อน/รอออกฝึกงาน — apply รอบได้ (ไม่แตะคนที่กำลังฝึก/จบแล้ว)
const APPLICABLE_STATUSES = [
  'อนุมัติแล้ว',
  'อนุมัติแล้ว (รอออกฝึกงาน)',
  'รอออกฝึกงาน',
  'สถานประกอบการตอบรับแล้ว (รอผู้ดูแลระบบกำหนดวัน)',
  'รอแอดมินออกใบส่งตัว',
  'ตอบรับแล้ว',
];

const toYMD = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(d));

// GET /api/internship-rounds — รายการรอบทั้งหมด (อ่านได้ทุกคนเหมือน evaluation-rounds)
router.get('/internship-rounds', async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${INTERNSHIP_ROUNDS} internship_rounds ORDER BY "startDate" DESC, id DESC`);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/internship-rounds/active — รอบที่เปิดใช้งานอยู่ พร้อม flag ว่าอยู่ในช่วงเวลาฝึกไหม
router.get('/internship-rounds/active', async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${INTERNSHIP_ROUNDS} internship_rounds WHERE "isActive" ORDER BY semester ASC, "startDate" ASC`);
    const today = toYMD(new Date());
    const data = rows.map((r) => ({
      ...r,
      isInPeriod: toYMD(r.startDate) <= today && today <= toYMD(r.endDate),
    }));
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/internship-rounds — สร้างรอบใหม่
router.post('/admin/internship-rounds', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { title, academicYear, semester, startDate, note, isActive } = req.body;
    if (!title || !isValidYMD(startDate)) {
      return res.status(400).json({ success: false, message: 'กรุณากรอกชื่อรอบและวันเริ่มฝึกงาน' });
    }
    const requiredHours = normalizeHours(req.body.requiredHours);
    const calc = await calcRoundEndDate(startDate, requiredHours);
    if (!calc) return res.status(400).json({ success: false, message: 'คำนวณวันสิ้นสุดฝึกงานไม่ได้' });

    const [[result]] = await pool.query(
      `INSERT INTO coop.internship_rounds (title, academic_year, semester, start_date, end_date, required_hours, note, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [title, academicYear || null, semester || null, startDate, calc.endDate, requiredHours, note || null, isActive === undefined ? 1 : (isActive ? 1 : 0)]
    );

    const [newRow] = await pool.query(`SELECT * FROM ${INTERNSHIP_ROUNDS} internship_rounds WHERE id = $1`, [result.id]);
    res.status(201).json({ success: true, message: 'สร้างรอบฝึกงานสำเร็จ', data: newRow[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/admin/internship-rounds/:id — แก้ไขรอบ
router.put('/admin/internship-rounds/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { title, academicYear, semester, startDate, note, isActive } = req.body;
    const [existing] = await pool.query(`SELECT * FROM ${INTERNSHIP_ROUNDS} internship_rounds WHERE id = $1`, [req.params.id]);
    if (!existing[0]) return res.status(404).json({ success: false, message: 'ไม่พบรอบฝึกงาน' });
    if (startDate !== undefined && !isValidYMD(startDate)) {
      return res.status(400).json({ success: false, message: 'รูปแบบวันเริ่มฝึกงานไม่ถูกต้อง' });
    }

    // วันสิ้นสุดคำนวณใหม่ทุกครั้งที่แก้วันเริ่มหรือจำนวนชั่วโมง (ไม่รับค่าวันสิ้นสุดจากผู้ใช้)
    let endDate;
    let requiredHours;
    if (startDate !== undefined || req.body.requiredHours !== undefined) {
      const nextStart = startDate !== undefined
        ? startDate
        : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(existing[0].startDate));
      requiredHours = normalizeHours(req.body.requiredHours !== undefined ? req.body.requiredHours : existing[0].requiredHours);
      const calc = await calcRoundEndDate(nextStart, requiredHours);
      if (!calc) return res.status(400).json({ success: false, message: 'คำนวณวันสิ้นสุดฝึกงานไม่ได้' });
      endDate = calc.endDate;
    }

    const updates = [];
    const params = [];
    const set = (column, value) => { params.push(value); updates.push(`${column} = $${params.length}`); };
    if (title !== undefined) set('title', title);
    if (academicYear !== undefined) set('academic_year', academicYear || null);
    if (semester !== undefined) set('semester', semester || null);
    if (startDate !== undefined) set('start_date', startDate);
    if (endDate !== undefined) set('end_date', endDate);
    if (requiredHours !== undefined) set('required_hours', requiredHours);
    if (note !== undefined) set('note', note || null);
    if (isActive !== undefined) set('is_active', isActive ? 1 : 0);

    if (updates.length > 0) {
      params.push(req.params.id);
      await pool.query(`UPDATE coop.internship_rounds SET updated_at = now(), ${updates.join(', ')} WHERE id = $${params.length}`, params);
    }

    const [updated] = await pool.query(`SELECT * FROM ${INTERNSHIP_ROUNDS} internship_rounds WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'อัปเดตรอบฝึกงานสำเร็จ', data: updated[0] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/admin/internship-rounds/:id — ลบรอบ
router.delete('/admin/internship-rounds/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [existing] = await pool.query(`SELECT id FROM ${INTERNSHIP_ROUNDS} internship_rounds WHERE id = $1`, [req.params.id]);
    if (!existing[0]) return res.status(404).json({ success: false, message: 'ไม่พบรอบฝึกงาน' });
    await pool.query(`DELETE FROM coop.internship_rounds WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'ลบรอบฝึกงานสำเร็จ' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/internship-rounds/:id/apply — เติมวันฝึกงานให้คำร้องทั้งเทอมที่ยังไม่ออกฝึก
// body: { overwrite } — false (default) เติมเฉพาะคำร้องที่ยังไม่มีวันทางการ, true เขียนทับทั้งหมด
router.post('/admin/internship-rounds/:id/apply', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${INTERNSHIP_ROUNDS} internship_rounds WHERE id = $1`, [req.params.id]);
    const round = rows[0];
    if (!round) return res.status(404).json({ success: false, message: 'ไม่พบรอบฝึกงาน' });

    const termVariants = SEMESTER_TERM_VARIANTS[String(round.semester || '')];
    if (!termVariants) {
      return res.status(400).json({ success: false, message: 'รอบนี้ไม่ได้ระบุภาคเรียน — ไม่สามารถจับคู่กับคำร้องได้' });
    }

    const overwrite = Boolean(req.body?.overwrite);
    const [, result] = await pool.query(
      `UPDATE coop.internships
       SET updated_at = now(), internship_start_date = $1, internship_end_date = $2
       WHERE (details #>> '{internshipTerm}') = ANY($3)
         AND status = ANY($4)
         ${overwrite ? '' : 'AND internship_start_date IS NULL'}`,
      [round.startDate, round.endDate, termVariants, APPLICABLE_STATUSES]
    );

    res.json({
      success: true,
      message: `นำรอบ "${round.title}" ไปใช้กับคำร้อง ${result.rowCount} รายการแล้ว`,
      data: { updated: result.rowCount, overwrite },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
