const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { PAYMENTS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { requireNumericId, sendError, studentUuid } = require('../utils/helpers');
const { visibleStudents, assertStudentVisible } = require('../utils/oversight');

router.use(authenticate);
router.param('id', requireNumericId);

const staffOnly = authorize('admin', 'advisor');
const isStaff = (user) => ['admin', 'advisor'].includes(user.role);
// เจ้าหน้าที่จัดการคำร้องดูหลักฐานได้อย่างเดียว
const mayRead = (user) => isStaff(user) || user.role === 'staff';

const byId = async (id) => {
  const [rows] = await pool.query(`SELECT * FROM ${PAYMENTS} p WHERE id = $1`, [id]);
  return rows[0] || null;
};

// GET /api/payments — นักศึกษาเห็นเฉพาะของตนเอง
router.get('/', async (req, res) => {
  try {
    const { status, department } = req.query;
    const studentId = mayRead(req.user) ? req.query.studentId : req.user.studentId;
    const visible = mayRead(req.user) ? await visibleStudents(req.user) : null;
    const conditions = [];
    const params = [];
    const where = (column, value) => { params.push(value); conditions.push(`${column} = $${params.length}`); };

    if (studentId || !mayRead(req.user)) where('"studentId"', studentId);
    if (visible) { params.push(visible); conditions.push(`student_id = ANY($${params.length})`); }
    if (status && status !== 'all') where('status', status);
    if (department && department !== 'all') where('department', department);

    const [rows] = await pool.query(
      `SELECT * FROM ${PAYMENTS} p ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY created_at DESC`,
      params
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    sendError(res, error);
  }
});

// GET /api/payments/:id
router.get('/:id', async (req, res) => {
  try {
    const row = await byId(req.params.id);
    if (!row || (!mayRead(req.user) && row.studentId !== req.user.studentId)) {
      return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลการชำระเงิน' });
    }
    await assertStudentVisible(req.user, row.studentId);
    res.json({ success: true, data: row });
  } catch (error) {
    sendError(res, error);
  }
});

// POST /api/payments — ส่งหลักฐานการชำระเงิน
router.post('/', authorize('admin', 'advisor', 'student', 'alumni'), async (req, res) => {
  try {
    const { studentName, date, department, slipDataUrl, slipFileName } = req.body;
    const studentId = isStaff(req.user) ? req.body.studentId : req.user.studentId;
    await assertStudentVisible(req.user, studentId);
    const student = await studentUuid(pool, studentId);
    const [[created]] = await pool.query(
      `INSERT INTO coop.payment_proofs (student_id, student_name, payment_date_text, department_name, slip_data_url, slip_file_name)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [student, studentName || null, date || null, department || null, slipDataUrl || null, slipFileName || null]
    );
    res.status(201).json({ success: true, message: 'ส่งหลักฐานการชำระเงินสำเร็จ', data: await byId(created.id) });
  } catch (error) {
    sendError(res, error);
  }
});

const setStatus = (status, message) => async (req, res) => {
  try {
    const current = await byId(req.params.id);
    if (current) await assertStudentVisible(req.user, current.studentId);
    await pool.query('UPDATE coop.payment_proofs SET status = $1, updated_at = now() WHERE id = $2', [status, req.params.id]);
    const updated = await byId(req.params.id);
    if (!updated) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลการชำระเงิน' });
    res.json({ success: true, message, data: updated });
  } catch (error) {
    sendError(res, error);
  }
};

// PATCH /api/payments/:id/approve | /reject — เฉพาะเจ้าหน้าที่/อาจารย์
router.patch('/:id/approve', staffOnly, setStatus('approved', 'อนุมัติการชำระเงินเรียบร้อย'));
router.patch('/:id/reject', staffOnly, setStatus('rejected', 'ปฏิเสธการชำระเงินเรียบร้อย'));

// DELETE /api/payments/student/:studentId — ของตนเอง หรือเจ้าหน้าที่
router.delete('/student/:studentId', async (req, res) => {
  try {
    if (!isStaff(req.user) && req.params.studentId !== req.user.studentId) {
      return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์เข้าถึง' });
    }
    await assertStudentVisible(req.user, req.params.studentId);
    await pool.query('DELETE FROM coop.payment_proofs WHERE student_id = (SELECT id FROM public.students WHERE student_code = $1)', [req.params.studentId]);
    res.json({ success: true, message: 'ลบหลักฐานชำระเงินสำเร็จ' });
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;
