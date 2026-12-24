const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { isUniqueViolation } = pool;
const { REQUESTS, CHECKINS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { visibleStudents, assertStudentVisible } = require('../utils/oversight');
const { numericIds, requireNumericId, sendError, studentUuid } = require('../utils/helpers');
const { LATEST_COMPLETED_RELOC_JOIN, ACTIVE_COMPANY_COLS } = require('../utils/activeCompany');

router.param('id', requireNumericId);

// เจ้าหน้าที่จัดการคำร้องดูรายงานได้อย่างเดียว; นักศึกษาเข้าถึงได้เฉพาะของตนเอง อาจารย์เฉพาะนักศึกษาในความรับผิดชอบ
const writers = authorize('admin', 'advisor', 'student', 'alumni');
const assertCheckinsVisible = async (user, ids) => {
  if (await visibleStudents(user) === null) return;
  const [rows] = await pool.query(`SELECT DISTINCT "studentId" FROM ${CHECKINS} c WHERE id = ANY($1)`, [ids]);
  for (const row of rows) await assertStudentVisible(user, row.studentId);
};

// สถานะคำร้องที่อนุญาตเช็คชื่อ/เซ็นย้อนหลัง:
// กำลังฝึก + อนุมัติแล้วรอออกฝึก (วันเริ่มผ่านแล้วแต่ cron ยังไม่ flip) + เฟสประเมิน/ปิดงาน (เซ็นย้อนหลังได้)
const CHECKIN_REQUEST_STATUSES = [
  'ออกฝึกงาน', 'กำลังออกฝึกงาน',
  'INTERNING', 'IN_PROGRESS', 'TRAINING', 'START_INTERNSHIP', // legacy keys
  'อนุมัติแล้ว (รอออกฝึกงาน)', 'รอออกฝึกงาน',
  'รออาจารย์อนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติการออกฝึกงาน',
  'สิ้นสุดการฝึกงาน (รอประเมิน)', 'สิ้นสุดการฝึกงาน', 'ประเมินเสร็จแล้ว',
  'ประเมินจากสถานประกอบการแล้ว', 'ประเมินจากอาจารย์แล้ว',
  'ฝึกงานเสร็จแล้ว', 'เสร็จสิ้นสมบูรณ์',
];
// สถานะก่อนออกฝึก — อนุญาตเฉพาะเมื่อมีวันฝึกทางการแล้ว (ห้าม fallback ไปวันยื่นคำร้อง)
const PRE_ACTIVE_STATUSES = new Set([
  'อนุมัติแล้ว (รอออกฝึกงาน)', 'รอออกฝึกงาน',
  'รออาจารย์อนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติเริ่มฝึกงาน', 'รอแอดมินอนุมัติการออกฝึกงาน',
]);
const todayBangkok = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
// คืน internship_start_date (YYYY-MM-DD) ของคำร้องล่าสุดที่เข้าเกณฑ์เช็คชื่อ หรือ { error }
const getCheckinGuard = async (studentId) => {
  const [reqRows] = await pool.query(
    `SELECT internship_start_date, status, updated_at, "submittedDate" FROM ${REQUESTS} requests
     WHERE "studentId" = $1 AND status = ANY($2) ORDER BY id DESC LIMIT 1`,
    [studentId, CHECKIN_REQUEST_STATUSES]
  );
  const row = reqRows[0];
  if (!row) {
    return { error: 'ยังไม่สามารถเช็คชื่อได้ — คำร้องยังไม่ถึงช่วงออกฝึกงาน' };
  }
  if (PRE_ACTIVE_STATUSES.has(row.status) && !row.internship_start_date) {
    return { error: 'ยังไม่ได้กำหนดวันเริ่มฝึกงานอย่างเป็นทางการ' };
  }
  const startDateStr = row.internship_start_date
    ? new Date(row.internship_start_date).toISOString().slice(0, 10)
    : new Date(row.updated_at || row.submittedDate).toISOString().slice(0, 10);
  return { startDateStr };
};

// GET /api/checkins
router.get('/', authenticate, async (req, res) => {
  try {
    const { studentId, date, status, department, search } = req.query;
    // submittedAt = เวลาที่กดส่งจริง (เวลาไทย)
    // isBackfill = ส่งหลังสิ้นสุดวันของรายงาน — วันใหม่เริ่ม 07:00 น. ตามกติกาหน้ารายงานประจำวัน
    //             (ส่งรายงานของวันที่ D ได้ถึง D+1 เวลา 06:59 โดยยังนับว่าตรงวัน)
    let sql = `SELECT dc.* FROM ${CHECKINS} dc WHERE true`;
    const params = [];
    const bind = (value) => { params.push(value); return `$${params.length}`; };

    const visible = await visibleStudents(req.user);
    if (visible) sql += ` AND dc.student_id = ANY(${bind(visible)})`;
    if (studentId) sql += ` AND dc."studentId" = ${bind(studentId)}`;
    if (date) sql += ` AND dc.date = ${bind(date)}`;
    if (status && status !== 'all') sql += ` AND dc.status = ${bind(status)}`;
    if (department && department !== 'all') sql += ` AND dc.student_id IN (SELECT student_id FROM coop.internships WHERE department_name = ${bind(department)})`;
    if (search) {
      const s = bind(`%${search}%`);
      sql += ` AND (dc."studentName" ILIKE ${s} OR dc."studentId" ILIKE ${s})`;
    }

    sql += ' ORDER BY dc.date DESC, dc."createdAt" DESC';
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    sendError(res, error);
  }
});

// GET /api/checkins/overview — สรุปความคืบหน้าการส่งรายงานรายวัน ต่อนักศึกษา 1 คน (คำร้องล่าสุดที่ถึงช่วงฝึก)
router.get('/overview', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT r.id AS "requestId", r."studentId", r."studentName", r.department, r.company, r.status,${ACTIVE_COMPANY_COLS},
              r.internship_start_date AS "startDate",
              r.internship_end_date AS "endDate",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id) AS "submittedDays",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id AND dc.status = 'present') AS "presentCount",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id AND dc.status = 'late') AS "lateCount",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id AND dc.status = 'absent') AS "absentCount",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id AND dc.status = 'sick') AS "sickCount",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id AND dc.status = 'personal') AS "personalCount",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id AND dc.status = 'holiday') AS "holidayCount",
              (SELECT COUNT(*) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id
                 AND dc.status IN ('present','late','absent')
                 AND (dc.supervisor_signature IS NULL OR dc.supervisor_signature = '')) AS "pendingSignature",
              (SELECT MAX(dc.date) FROM ${CHECKINS} dc WHERE dc.student_id = r.student_id) AS "lastCheckinDate"
       FROM ${REQUESTS} r
       ${LATEST_COMPLETED_RELOC_JOIN('r')}
       INNER JOIN (
         SELECT "studentId", MAX(id) AS "latestId"
         FROM ${REQUESTS} requests
         WHERE status = ANY($1)
         GROUP BY "studentId"
       ) latest ON latest."latestId" = r.id
       WHERE $2::uuid[] IS NULL OR r.student_id = ANY($2)
       ORDER BY r."studentName" ASC`,
      [CHECKIN_REQUEST_STATUSES, await visibleStudents(req.user)]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    sendError(res, error);
  }
});

// GET /api/checkins/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${CHECKINS} daily_checkins WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลเช็คชื่อ' });
    await assertStudentVisible(req.user, rows[0].studentId);
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    sendError(res, error);
  }
});

// POST /api/checkins — บันทึกเช็คชื่อรายวัน
router.post('/', authenticate, writers, async (req, res) => {
  try {
    const { studentId, date, status, note, workExperience, supervisorSignature, supervisorName, supervisorComment } = req.body;
    await assertStudentVisible(req.user, studentId);

    // Check internship window: ต้องมีคำร้องที่ถึงช่วงออกฝึก + ไม่ก่อนวันเริ่ม + ไม่ล่วงหน้า
    if (studentId) {
      const checkinDateStr = String(date).split('T')[0];
      if (checkinDateStr > todayBangkok()) {
        return res.status(400).json({ success: false, message: 'ไม่สามารถเช็คชื่อล่วงหน้าได้' });
      }
      // บันทึกย้อนหลัง — บังคับลายเซ็นพี่เลี้ยงเฉพาะนักศึกษา (admin/advisor bypass จัดการแทนได้)
      const isStaff = ['admin', 'advisor'].includes(req.user?.role);
      if (checkinDateStr < todayBangkok() && !supervisorSignature && !isStaff) {
        return res.status(400).json({
          success: false,
          message: 'การบันทึกย้อนหลังจำเป็นต้องได้รับการลงนามรับรองจากพี่เลี้ยงสถานประกอบการ'
        });
      }
      const guard = await getCheckinGuard(studentId);
      if (guard.error) {
        return res.status(400).json({ success: false, message: guard.error });
      }
      if (checkinDateStr < guard.startDateStr) {
        return res.status(400).json({
          success: false,
          message: `ไม่สามารถบันทึกรายงานก่อนวันเริ่มฝึกงานได้ (วันเริ่มฝึกงานคือ: ${guard.startDateStr})`
        });
      }
    }

    const [existing] = await pool.query(`SELECT id FROM ${CHECKINS} daily_checkins WHERE "studentId" = $1 AND date = $2`, [studentId, date]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'คุณเช็คชื่อของวันนี้ไปแล้ว (จะรีเซ็ตในวันถัดไปหลัง 07:00 น.)' });
    }

    const student = await studentUuid(pool, studentId);
    await pool.query(
      `INSERT INTO coop.daily_checkins (student_id, checkin_date, status, note, work_experience, supervisor_signature, supervisor_name, supervisor_comment, internship_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, (SELECT max(id) FROM coop.internships WHERE student_id = $1))`,
      [student, date, status || 'present', note || null, workExperience || null, supervisorSignature || null, supervisorName || null, supervisorComment || null]
    );
    const [rows] = await pool.query(`SELECT * FROM ${CHECKINS} daily_checkins WHERE "studentId" = $1 AND date = $2`, [studentId, date]);
    res.status(201).json({ success: true, message: 'บันทึกการเช็คชื่อเรียบร้อยแล้ว', data: rows[0] || null });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.status(409).json({ success: false, message: 'คุณเช็คชื่อของวันนี้ไปแล้ว (จะรีเซ็ตในวันถัดไปหลัง 07:00 น.)' });
    }
    sendError(res, error);
  }
});

// PUT /api/checkins/:id — แอดมิน/อาจารย์แก้ไขรายงานทุกฟิลด์ (staff override — ไม่บังคับลายเซ็น)
router.put('/:id', authenticate, async (req, res) => {
  try {
    if (!['admin', 'advisor'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'เฉพาะผู้ดูแลระบบหรืออาจารย์ที่ปรึกษาเท่านั้น' });
    }
    const { date, status, note, workExperience } = req.body;
    if (!date) return res.status(400).json({ success: false, message: 'กรุณาระบุวันที่' });
    await assertCheckinsVisible(req.user, [Number(req.params.id)]);
    const [, result] = await pool.query(
      `UPDATE coop.daily_checkins SET checkin_date = $1, status = $2, note = $3, work_experience = $4 WHERE id = $5`,
      [String(date).split('T')[0], status || 'present', note || null, workExperience || null, req.params.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลเช็คชื่อ' });
    const [rows] = await pool.query(`SELECT * FROM ${CHECKINS} daily_checkins WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'บันทึกข้อมูลสำเร็จเรียบร้อย', data: rows[0] });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return res.status(409).json({ success: false, message: 'นักศึกษาคนนี้มีรายงานในวันที่นี้แล้ว' });
    }
    sendError(res, error);
  }
});

// PATCH /api/checkins/batch-sign — ให้พี่เลี้ยงเซ็นรับรองหลายๆ วันในคราวเดียว
router.patch('/batch-sign', authenticate, writers, async (req, res) => {
  try {
    const { studentId, dates = [], checkinIds = [], supervisorSignature, supervisorName, supervisorComment } = req.body;

    if (!supervisorSignature) {
      return res.status(400).json({ success: false, message: 'กรุณาแนบลายเซ็นพี่เลี้ยง' });
    }

    if ((!dates || dates.length === 0) && (!checkinIds || checkinIds.length === 0)) {
      return res.status(400).json({ success: false, message: 'กรุณาเลือกวันที่ต้องการเซ็นรับรองอย่างน้อย 1 วัน' });
    }

    if (studentId) await assertStudentVisible(req.user, studentId);
    if (checkinIds.length > 0) await assertCheckinsVisible(req.user, numericIds(checkinIds));

    // Filter out dates strictly before internship_start_date และวันล่วงหน้า
    let validDates = dates.filter(d => String(d).split('T')[0] <= todayBangkok());
    if (studentId && dates.length > 0) {
      const guard = await getCheckinGuard(studentId);
      if (guard.error) {
        return res.status(400).json({ success: false, message: guard.error });
      }
      validDates = validDates.filter(d => String(d).split('T')[0] >= guard.startDateStr);
      if (validDates.length === 0) {
        return res.status(400).json({
          success: false,
          message: `ไม่สามารถเซ็นรับรองวันก่อนวันเริ่มฝึกงานได้ (วันเริ่มฝึกงานคือ: ${guard.startDateStr})`
        });
      }
    }

    // 1. If checkinIds provided
    if (checkinIds.length > 0) {
      await pool.query(
        `UPDATE coop.daily_checkins 
         SET supervisor_signature = $1, supervisor_name = $2, supervisor_comment = $3
         WHERE id = ANY($4)`,
        [supervisorSignature, supervisorName || null, supervisorComment || null, numericIds(checkinIds)]
      );
    }

    // 2. If dates & studentId provided (for matching existing or creating entries by date)
    if (validDates.length > 0 && studentId) {
      const student = await studentUuid(pool, studentId);
      for (const date of validDates) {
        await pool.query(
          `INSERT INTO coop.daily_checkins (student_id, checkin_date, status, note, work_experience, supervisor_signature, supervisor_name, supervisor_comment, internship_id)
           VALUES ($1, $2, 'present', 'บันทึกและลงชื่อรับรองย้อนหลังโดยพี่เลี้ยง', 'ปฏิบัติงานประจำวัน', $3, $4, $5, (SELECT max(id) FROM coop.internships WHERE student_id = $1))
           ON CONFLICT (student_id, checkin_date) DO UPDATE
             SET supervisor_signature = excluded.supervisor_signature, supervisor_name = excluded.supervisor_name, supervisor_comment = excluded.supervisor_comment`,
          [student, date, supervisorSignature, supervisorName || null, supervisorComment || null]
        );
      }
    }

    const [rows] = await pool.query(`SELECT * FROM ${CHECKINS} daily_checkins WHERE "studentId" = $1 ORDER BY date DESC`, [studentId]);
    res.json({
      success: true,
      message: `บันทึกลายเซ็นพี่เลี้ยงรับรองเรียบร้อยแล้ว (${dates.length || checkinIds.length} วัน)`,
      data: rows,
    });
  } catch (error) {
    sendError(res, error);
  }
});

// DELETE /api/checkins/:id — เฉพาะ staff (แอดมิน/อาจารย์)
router.delete('/:id', authenticate, async (req, res) => {
  try {
    if (!['admin', 'advisor'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'เฉพาะผู้ดูแลระบบหรืออาจารย์ที่ปรึกษาเท่านั้น' });
    }
    await assertCheckinsVisible(req.user, [Number(req.params.id)]);
    const [, result] = await pool.query(`DELETE FROM coop.daily_checkins WHERE id = $1`, [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลเช็คชื่อ' });
    res.json({ success: true, message: 'ลบเช็คชื่อสำเร็จ' });
  } catch (error) {
    sendError(res, error);
  }
});

// DELETE /api/checkins/student/:studentId — เฉพาะแอดมิน (ลบทั้งชุดอันตราย)
router.delete('/student/:studentId', authenticate, async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'เฉพาะผู้ดูแลระบบเท่านั้น' });
    }
    await pool.query(`DELETE FROM coop.daily_checkins WHERE student_id = (SELECT id FROM public.students WHERE student_code = $1)`, [req.params.studentId]);
    res.json({ success: true, message: 'ลบรายงานประจำวันสำเร็จ' });
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;
