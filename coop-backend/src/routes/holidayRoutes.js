const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorize } = require('../middlewares/auth');
const SEED_HOLIDAYS = require('../utils/thaiHolidaysSeed');
const { isValidYMD } = require('../utils/workingDays');
const { requireNumericId } = require('../utils/helpers');

// id ในฐานข้อมูลเป็นจำนวนเต็ม — ค่าอื่นถือว่าไม่พบ
router.param('id', requireNumericId);

// วันหยุดนักขัตฤกษ์ที่แอดมินจัดการเองได้ (coop.public_holidays) ใช้ทั้งปฏิทินรายงานประจำวันและการคำนวณวันสิ้นสุดฝึกงาน
/** ชุดวันที่วันหยุดทั้งหมด (Set ของ 'YYYY-MM-DD') — ใช้คำนวณวันทำการในไฟล์อื่น */
const getHolidaySet = async () => {
  const [rows] = await pool.query('SELECT holiday_date AS date FROM coop.public_holidays WHERE is_active');
  return new Set(rows.map((r) => r.date));
};

// GET /api/holidays?year=2026 — รายการวันหยุด (อ่านได้ทุกคน เพราะปฏิทินหน้านักศึกษาใช้ด้วย)
router.get('/holidays', async (req, res) => {
  try {
    const year = Number(req.query.year);
    let sql = 'SELECT id, holiday_date AS date, name, is_active AS "isActive" FROM coop.public_holidays';
    const params = [];
    if (year >= 1900 && year <= 3000) {
      sql += ' WHERE extract(year FROM holiday_date) = $1';
      params.push(year);
    }
    sql += ' ORDER BY holiday_date ASC';
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/holidays — เพิ่มวันหยุด { date: 'YYYY-MM-DD', name }
router.post('/admin/holidays', authenticate, authorize('admin'), async (req, res) => {
  try {
    const date = String(req.body?.date || '').slice(0, 10);
    const name = String(req.body?.name || '').trim();
    if (!isValidYMD(date) || !name) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุวันที่และชื่อวันหยุด' });
    }
    const [dup] = await pool.query(`SELECT id FROM coop.public_holidays WHERE holiday_date = $1`, [date]);
    if (dup[0]) return res.status(409).json({ success: false, message: 'มีวันหยุดในวันที่นี้อยู่แล้ว' });
    const [[result]] = await pool.query(`INSERT INTO coop.public_holidays (holiday_date, name) VALUES ($1, $2) RETURNING id`, [date, name]);
    res.status(201).json({ success: true, message: 'เพิ่มวันหยุดสำเร็จ', data: { id: result.id, date, name } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/admin/holidays/:id — ลบวันหยุด
router.delete('/admin/holidays/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [, result] = await pool.query(`DELETE FROM coop.public_holidays WHERE id = $1`, [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: 'ไม่พบวันหยุด' });
    res.json({ success: true, message: 'ลบวันหยุดเรียบร้อยแล้ว' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PATCH /api/admin/holidays/:id — เปิด/ปิดการใช้งานวันหยุดรายการนั้น { isActive }
router.patch('/admin/holidays/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const active = req.body?.isActive ? 1 : 0;
    const [, result] = await pool.query(`UPDATE coop.public_holidays SET is_active = $1 WHERE id = $2`, [active, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: 'ไม่พบวันหยุด' });
    res.json({ success: true, message: active ? 'เปิดใช้งานวันหยุดแล้ว' : 'ปิดใช้งานวันหยุดแล้ว' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/admin/holidays/sync — ซิงค์วันหยุดของปีที่เลือกจากชุดมาตรฐาน (เพิ่มเฉพาะวันที่ยังไม่มี ไม่แตะรายการเดิม)
// body: { year } (ค.ศ.) — ชุดมาตรฐานครอบคลุมปี 2568-2570
router.post('/admin/holidays/sync', authenticate, authorize('admin'), async (req, res) => {
  try {
    const year = Number(req.body?.year);
    const rows = Object.entries(SEED_HOLIDAYS)
      .filter(([date]) => Number(date.slice(0, 4)) === year);
    if (!rows.length) {
      return res.status(400).json({ success: false, message: 'ไม่มีชุดวันหยุดมาตรฐานสำหรับปีนี้' });
    }
    const [, result] = await pool.query(
      `INSERT INTO coop.public_holidays (holiday_date, name) SELECT * FROM unnest($1::date[], $2::text[]) ON CONFLICT (holiday_date) DO NOTHING`,
      [rows.map(([date]) => date), rows.map(([, name]) => name)]
    );
    const added = result.rowCount;
    res.json({
      success: true,
      message: added ? `ซิงค์วันหยุดปี ${year + 543} เพิ่ม ${added} วัน` : `วันหยุดปี ${year + 543} ครบอยู่แล้ว`,
      data: { added, total: rows.length },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
module.exports.getHolidaySet = getHolidaySet;
