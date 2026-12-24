const pool = require('../config/db');
const { COOP_USERS } = require('../config/sources');
const { sendError } = require('./helpers');

/**
 * นักศึกษาในความรับผิดชอบของอาจารย์ที่ปรึกษา (account_id, student_id) — แหล่งเดียวที่ใช้ทั้งตรวจสิทธิ์และเลือกผู้รับแจ้งเตือน
 * สาขาที่สังกัด, สาขาที่เป็นประธาน, หมู่เรียนที่เป็นที่ปรึกษา (lasc-erp) และนักศึกษาที่ได้รับมอบหมายให้นิเทศ
 */
const OVERSIGHT = `(
    SELECT u.id AS account_id, s.id AS student_id FROM ${COOP_USERS} u JOIN public.students s ON s.department_id = u.organization_id WHERE u.student_id IS NULL
    UNION SELECT c.account_id, s.id FROM student_app.program_chairs c JOIN public.students s ON s.department_id = c.organization_id
    UNION SELECT a.id, cs.registry_student_id FROM iam.accounts a JOIN academic.student_cohorts c ON c.advisor_person_id = a.person_id
      JOIN student_app.cohort_students cs ON cs.cohort_id = c.id WHERE cs.registry_student_id IS NOT NULL
    UNION SELECT v.advisor_account_id, i.student_id FROM coop.supervisions v JOIN coop.internships i ON i.id = v.internship_id WHERE v.status <> 'cancelled')`;

const forbidden = () => Object.assign(new Error('นักศึกษาคนนี้ไม่ได้อยู่ในความรับผิดชอบของคุณ'), { statusCode: 403 });

/** public.students.id ที่ผู้ใช้เข้าถึงได้; null = ทุกคน (ผู้ดูแลระบบและเจ้าหน้าที่จัดการคำร้อง) */
const visibleStudents = async (user) => {
  if (['admin', 'staff'].includes(user.role)) return null;
  const [rows] = user.role === 'advisor'
    ? await pool.query(`SELECT student_id AS id FROM ${OVERSIGHT} o WHERE account_id = $1`, [user.id])
    : await pool.query('SELECT id FROM public.students WHERE account_id = $1', [user.id]);
  return rows.map((row) => row.id);
};

const assertStudentVisible = async (user, studentCode) => {
  const visible = await visibleStudents(user);
  if (!visible) return;
  const [rows] = await pool.query('SELECT 1 FROM public.students WHERE student_code = $1 AND id = ANY($2)', [String(studentCode ?? '').trim(), visible]);
  if (!rows[0]) throw forbidden();
};

/** คำร้องที่ไม่มีอยู่ปล่อยผ่านให้ route ตอบ 404 เอง */
const assertInternshipVisible = async (user, internshipId) => {
  const visible = await visibleStudents(user);
  if (!visible) return;
  const [rows] = await pool.query('SELECT student_id FROM coop.internships WHERE id = $1', [internshipId]);
  if (rows[0] && !visible.includes(rows[0].student_id)) throw forbidden();
};

const requireVisibleInternship = (param = 'id') => async (req, res, next) => {
  try {
    await assertInternshipVisible(req.user, req.params[param]);
    next();
  } catch (error) {
    sendError(res, error);
  }
};

/** อาจารย์ที่ดูแลเจ้าของคำร้องนี้ (บัญชีที่เปิดใช้งานและมีบทบาทอาจารย์ที่ปรึกษา) */
const findAdvisorsOfInternship = async (internshipId) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.email FROM ${COOP_USERS} u WHERE u.role = 'advisor' AND u.is_active
       AND u.id IN (SELECT o.account_id FROM ${OVERSIGHT} o WHERE o.student_id = (SELECT student_id FROM coop.internships WHERE id = $1))`,
    [internshipId]
  );
  return rows;
};

module.exports = { visibleStudents, assertStudentVisible, assertInternshipVisible, requireVisibleInternship, findAdvisorsOfInternship };
