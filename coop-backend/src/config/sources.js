/**
 * มุมมองอ่านของตารางใน PostgreSQL ที่ให้ชื่อคอลัมน์ตามสัญญา API เดิมของ coop
 * (studentId, company, supervisionAppointment ...) — ใช้หลัง FROM/JOIN เท่านั้น การเขียนอ้างตารางจริงโดยตรง
 */
const APPOINTMENT_DOCUMENTS = `(SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'type', d.type, 'url', d.url, 'size', d.size, 'mime', d.mime,
    'uploadedBy', coalesce(ua.name, CASE WHEN d.legacy_uploaded_by !~ '^[0-9]{13}$' THEN d.legacy_uploaded_by END), 'uploadedAt', d.uploaded_at) ORDER BY d.uploaded_at, d.id), '[]'::jsonb)
  FROM coop.supervision_documents d LEFT JOIN iam.accounts ua ON ua.id = d.uploaded_by_account_id WHERE d.supervision_id = v.id)`;

// นัดนิเทศล่าสุดที่ยังไม่ถูกยกเลิก — status 'confirmed' ในฐานข้อมูลคือ 'approved' ในคำที่ผู้ใช้เรียก
const APPOINTMENT = (internshipId) => `(SELECT jsonb_strip_nulls(jsonb_build_object('id', v.id, 'date', v.supervision_date, 'startTime', to_char(v.start_time, 'HH24:MI'), 'endTime', to_char(v.end_time, 'HH24:MI'),
    'hours', v.hours, 'hoursSource', v.hours_source, 'mode', v.mode, 'note', v.note, 'advisorId', v.advisor_account_id, 'advisorName', v.advisor_name,
    'status', CASE v.status WHEN 'confirmed' THEN 'approved' ELSE v.status END, 'updatedAt', v.updated_at, 'confirmedAt', v.confirmed_at, 'visitGroupId', v.visit_group_id, 'assignedAt', v.assigned_at,
    'assignedBy', (SELECT name FROM iam.accounts WHERE id = v.assigned_by_account_id), 'documents', ${APPOINTMENT_DOCUMENTS}))
  FROM coop.supervisions v WHERE v.internship_id = ${internshipId} AND v.status <> 'cancelled' ORDER BY v.supervision_date DESC, v.id DESC LIMIT 1)`;

const REQUESTS = `(SELECT i.id, s.student_code AS "studentId", i.student_id, i.student_name AS "studentName", i.department_name AS department,
    s.department_id AS student_organization_id, i.company_id, i.company_name AS company, i.position, i.submitted_at AS "submittedDate", i.status, i.details, i.dispatch_letter AS "dispatchLetter",
    i.admin_comment, i.advisor_comment, i.company_comment, i.internship_start_date, i.internship_end_date, i.evaluator_email, i.company_email, i.created_at, i.updated_at,
    ${APPOINTMENT('i.id')} AS "supervisionAppointment",
    (SELECT jsonb_build_object('id', x.id, 'createdAt', x.created_at) FROM coop.supervision_evaluations x WHERE x.internship_id = i.id ORDER BY x.id DESC LIMIT 1) AS "supervisionReport"
  FROM coop.internships i JOIN public.students s ON s.id = i.student_id)`;

const HAS_EVALUATIONS = `
  EXISTS (SELECT 1 FROM coop.company_evaluations e WHERE e.internship_id = r.id) AS "hasCompanyEval",
  EXISTS (SELECT 1 FROM coop.supervision_evaluations ae WHERE ae.internship_id = r.id) AS "hasAdvisorEval"`;

// ส่งหลังสิ้นสุดวันของรายงาน = ย้อนหลัง: วันใหม่เริ่ม 07:00 น. เวลาไทย
const CHECKINS = `(SELECT c.id, s.student_code AS "studentId", c.student_id, btrim(concat_ws(' ', s.first_name_th, s.last_name_th)) AS "studentName", c.checkin_date AS date, c.status, c.note,
    c.work_experience, c.supervisor_signature, c.supervisor_name, c.supervisor_comment, c.created_at AS "createdAt",
    to_char(c.created_at AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI:SS') AS "submittedAt",
    c.created_at >= ((c.checkin_date + 1) + time '07:00') AT TIME ZONE 'Asia/Bangkok' AS "isBackfill"
  FROM coop.daily_checkins c JOIN public.students s ON s.id = c.student_id)`;

const PAYMENTS = `(SELECT p.id, s.student_code AS "studentId", p.student_id, p.student_name AS "studentName", p.payment_date_text AS date, p.department_name AS department, p.status,
    p.slip_data_url AS "slipDataUrl", p.slip_file_name AS "slipFileName", p.created_at, p.updated_at
  FROM coop.payment_proofs p JOIN public.students s ON s.id = p.student_id)`;

const range = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

const EVALUATIONS = `(SELECT e.id, e.internship_id AS "requestId", s.student_code AS "studentId", e.evaluator_name AS "evaluatorName", e.evaluator_position AS "evaluatorPosition",
    e.evaluator_department AS "evaluatorDepartment", ${range('q', 20).map((q) => `e.${q}`).join(', ')}, e.strengths, e.improvements, e.hire_future AS "hireFuture",
    e.overall_score AS "overallScore", e.project_usage AS "projectUsage", e.other_comments AS "otherComments", e.signature, e.created_at AS "createdAt"
  FROM coop.company_evaluations e JOIN coop.internships i ON i.id = e.internship_id JOIN public.students s ON s.id = i.student_id)`;

const ADVISOR_EVALUATIONS = `(SELECT e.id, e.internship_id AS "requestId", e.supervision_id AS "supervisionId", e.advisor_name AS "advisorName", ${range('c', 17).map((c) => `e.${c}`).join(', ')},
    e.company_comments AS "companyComments", ${range('s', 20).map((c) => `e.${c}`).join(', ')}, e.student_comments AS "studentComments", e.created_at AS "createdAt"
  FROM coop.supervision_evaluations e)`;

const EVALUATION_ROUNDS = `(SELECT id, title, academic_year AS "academicYear", semester, start_date AS "startDate", end_date AS "endDate", is_active AS "isActive", created_at, updated_at FROM coop.evaluation_rounds)`;
const INTERNSHIP_ROUNDS = `(SELECT id, title, academic_year AS "academicYear", semester, start_date AS "startDate", end_date AS "endDate", required_hours AS "requiredHours", note,
    is_active AS "isActive", created_at, updated_at FROM coop.internship_rounds)`;

// คำร้องย้ายที่ฝึก: ชื่อคอลัมน์เดิม internship_request_id / student_id (รหัสนักศึกษา)
const RELOCATIONS = `(SELECT q.id, q.internship_id AS internship_request_id, s.student_code AS student_id, ${[
  'relocation_round', 'reason', 'status', 'return_letter_file', 'return_letter_name', 'new_company_name', 'new_company_address', 'new_company_contact',
  ...['house', 'moo', 'road', 'tambon', 'amphur', 'province', 'postal', 'phone', 'fax'].map((part) => `new_addr_${part}`),
  'mentor_name', 'mentor_position', 'mentor_email', 'mentor_phone', 'days_trained', 'days_remaining', 'semester', 'academic_year', 'student_phone', 'new_start_date', 'new_end_date',
  'student_signature', 'advisor_comment', 'advisor_signature', 'advisor_signed_at', 'admin_comment', 'company_token', 'company_token_used_at', 'company_signer_name', 'company_signer_position',
  'company_signature', 'company_signed_at', 'dean_token', 'dean_token_used_at', 'dean_decision', 'dean_signature', 'dean_signed_at', 'acceptance_token', 'acceptance_token_used_at',
  'acceptance_signer_name', 'acceptance_signer_position', 'acceptance_signature', 'acceptance_signed_at', 'acceptance_department', 'acceptance_allowance', 'acceptance_preparations',
  'acceptance_evaluator_email', 'acceptance_proof_file', 'acceptance_proof_name', 'new_request_letter_file', 'new_acceptance_letter_file', 'new_dispatch_letter_file', 'dispatch_method',
  'recipient_email', 'dispatched_at', 'created_at', 'updated_at'].map((column) => `q.${column}`).join(', ')}
  FROM coop.relocation_requests q JOIN public.students s ON s.id = q.student_id)`;

const COMPANIES = `(SELECT id, name, business_type AS "businessType", address, province, contact_person AS "contactPerson", phone, email, website, positions, benefits, image_url AS "imageUrl", note,
    department, departments, created_at AS "createdAt", updated_at AS "updatedAt" FROM coop.companies)`;

const ANNOUNCEMENTS = `(SELECT id, title, content, category, cover_image AS "coverImage", link_url, is_pinned, is_active, author, created_at, updated_at FROM coop.announcements)`;

// บัญชีกลางของ lasc-erp (student_app.users) โดยคง view กลางไว้เหมือนเดิมเพื่อไม่ให้กระทบ ERP และ profile
// สิทธิ์ใน coop มาจาก iam.role_grants (module 'coop') ที่ยังไม่ถูกถอนและไม่หมดอายุ: coop_admin > coop_staff > coop_advisor → admin / staff / advisor
// นับเฉพาะสิทธิ์ที่ให้ในระดับมหาวิทยาลัยหรือคณะที่มีสาขาของนักศึกษา; แอดมิน ERP และบุคลากรที่ไม่มีสิทธิ์ coop เป็น 'advisor'
// นักศึกษายังเป็นนักศึกษาเสมอแม้ถือสิทธิ์ coop
const COOP_USERS = `(SELECT su.id, su.username, su.email, su.is_active, su.created_at, su.updated_at, su.person_id,
    su.student_id, su.student_code, su.student_status, su.prefix, su.first_name, su.last_name,
    su.phone, su.address, su.avatar_url,
    CASE
      WHEN su.role IN ('student', 'alumni') THEN su.role
      WHEN cg.role IS NOT NULL THEN cg.role
      WHEN su.role = 'admin' THEN 'advisor'
      ELSE su.role
    END AS role,
    su.organization_id, su.department_id, su.department_name, su.is_program_chair, su.chair_department_name, su.student_updated_at
  FROM student_app.users su
  LEFT JOIN LATERAL (SELECT substr(g.role, 6) AS role FROM iam.role_grants g JOIN core.organizations o ON o.id = g.organization_id
    WHERE g.account_id = su.id AND g.module = 'coop' AND g.role IN ('coop_admin', 'coop_staff', 'coop_advisor') AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())
      AND (o.kind = 'university' OR EXISTS (SELECT 1 FROM student_app.departments d JOIN core.organizations b ON b.id = d.organization_id WHERE b.parent_id = o.id))
    ORDER BY array_position(ARRAY['coop_admin', 'coop_staff', 'coop_advisor'], g.role::text) LIMIT 1) cg ON true)`;

const USERS = `(SELECT id, username, email, role, is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt", student_id, student_code AS "studentId", student_code AS profile_id,
    first_name AS firstname, last_name AS lastname, phone, address, avatar_url AS avatar, department_id, department_name AS department, organization_id,
    prefix, student_status, student_updated_at, is_program_chair AS "isDepartmentHead", chair_department_name AS "headOfDepartment" FROM ${COOP_USERS} coop_u)`;

module.exports = {
  ANNOUNCEMENTS, COOP_USERS, USERS, APPOINTMENT, REQUESTS, HAS_EVALUATIONS, CHECKINS, PAYMENTS, EVALUATIONS, ADVISOR_EVALUATIONS, EVALUATION_ROUNDS, INTERNSHIP_ROUNDS, RELOCATIONS, COMPANIES, range,
};
