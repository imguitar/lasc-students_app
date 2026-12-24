const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorize } = require('../middlewares/auth');
const { sendError } = require('../utils/helpers');
const { deleteInternships } = require('../utils/deleteInternships');

// บัญชีกลางใช้ร่วมกับ lasc-erp: ถ้าเจ้าของเป็นบุคลากรหรือถือสิทธิ์ใด ๆ อยู่ coop ปิดบัญชีให้ไม่ได้
const assertStudentOnlyAccounts = async (db, studentIds) => {
  const [blocked] = await db.query(
    `SELECT s.student_code FROM public.students s JOIN iam.accounts a ON a.id = s.account_id
     WHERE s.id = ANY($1) AND (
       EXISTS (SELECT 1 FROM iam.role_grants g WHERE g.account_id = a.id AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now()))
       OR EXISTS (SELECT 1 FROM core.memberships m WHERE m.person_id = a.person_id AND m.kind = 'staff' AND m.revoked_at IS NULL AND (m.valid_to IS NULL OR m.valid_to > (now() AT TIME ZONE 'Asia/Bangkok')::date)))
     ORDER BY s.student_code`,
    [studentIds]
  );
  if (!blocked[0]) return;
  const codes = blocked.map((row) => row.student_code).join(', ');
  throw Object.assign(new Error(`ปิดบัญชีไม่ได้ เพราะบัญชีของรหัส ${codes} มีสิทธิ์บุคลากรหรือสิทธิ์ใน LASC ERP อยู่ด้วย กรุณาจัดการบัญชีในระบบ LASC ERP (ยังไม่มีข้อมูลใดถูกลบ)`), { statusCode: 409 });
};

// POST /api/admin/delete-student-data — ลบข้อมูลฝึกงานของนักศึกษาแบบกลุ่ม
// ทะเบียนนักศึกษาและบัญชีเป็นของกลางที่ profile/lasc-erp ใช้ร่วมกัน: deleteUser จึงเป็นการปิดบัญชี ไม่ใช่ลบระเบียน
router.post('/delete-student-data', authenticate, authorize('admin'), async (req, res) => {
  const { studentIds, deleteRequests = true, deleteCheckins = true, deletePayments = true, deleteUser = false } = req.body;

  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ success: false, message: 'กรุณาระบุรายชื่อนักศึกษาที่ต้องการลบ' });
  }

  try {
    await pool.transaction(async (db) => {
      const [students] = await db.query('SELECT id, account_id FROM public.students WHERE student_code = ANY($1)', [studentIds.map(String)]);
      const ids = students.map((student) => student.id);
      if (deleteUser) await assertStudentOnlyAccounts(db, ids);

      if (deleteRequests) {
        const [requests] = await db.query('SELECT id FROM coop.internships WHERE student_id = ANY($1)', [ids]);
        await deleteInternships(db, requests.map((request) => request.id));
      }
      if (deleteCheckins) await db.query('DELETE FROM coop.daily_checkins WHERE student_id = ANY($1)', [ids]);
      if (deletePayments) await db.query('DELETE FROM coop.payment_proofs WHERE student_id = ANY($1)', [ids]);
      if (deleteUser) {
        const accounts = students.map((student) => student.account_id).filter(Boolean);
        await db.query('UPDATE iam.accounts SET active = false, updated_at = now() WHERE id = ANY($1)', [accounts]);
        await db.query('DELETE FROM iam.sessions WHERE user_id = ANY($1)', [accounts]);
      }
      await db.query(
        `INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
         SELECT gen_random_uuid(), $1, 'coop', 'student_data.deleted', id::text, $3::jsonb FROM unnest($2::uuid[]) id`,
        [req.user.id, ids, JSON.stringify({ deleteRequests, deleteCheckins, deletePayments, accountDisabled: deleteUser })]
      );
    });
    return res.json({ success: true, message: deleteUser ? 'ลบข้อมูลฝึกงานและปิดบัญชีที่เลือกเรียบร้อยแล้ว' : 'ลบข้อมูลที่เลือกเรียบร้อยแล้ว' });
  } catch (err) {
    return sendError(res, err);
  }
});

module.exports = router;
