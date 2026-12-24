const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { numbered } = pool;
const { USERS, REQUESTS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { toFrontendUser, USER_SELECT_SQL, DEPARTMENT_MAP, DEPARTMENT_NAME_TO_ID, updateStudent, sendError } = require('../utils/helpers');
const { visibleStudents } = require('../utils/oversight');

router.use(authenticate);

const staffOnly = authorize('admin', 'staff', 'advisor');
const isStaff = (user) => ['admin', 'staff', 'advisor'].includes(user.role);

// นักศึกษาที่กำลังศึกษาตามทะเบียนกลาง ไม่ผูกกับรุ่น: รุ่นใหม่ขึ้นเอง และคนที่ยังไม่จบไม่หายไป
const CURRENT_STUDENTS = `u.role = 'student' AND u.student_status = 'studying'`;

// GET /api/users — รายชื่อผู้ใช้ (อาจารย์/ผู้ดูแลระบบ)
router.get('/', staffOnly, async (req, res) => {
  try {
    const { role, search, department_id, department } = req.query;
    let sql = `${USER_SELECT_SQL} WHERE true`;
    const params = [];

    // อาจารย์เห็นบุคลากรทุกคน แต่เห็นนักศึกษาเฉพาะที่อยู่ในความรับผิดชอบ
    const visible = await visibleStudents(req.user);
    if (visible) { sql += ' AND (u.student_id IS NULL OR u.student_id = ANY(?))'; params.push(visible); }
    if (role) { sql += ' AND u.role = ?'; params.push(role); }
    if (role === 'student') sql += ` AND ${CURRENT_STUDENTS}`;
    // กรองตามสาขา: เทียบชื่อแบบตัด "สาขาวิชา"/ช่องว่าง
    if (department_id || department) {
      const deptName = department || DEPARTMENT_MAP[Number(department_id)] || '';
      sql += ` AND (u.department_id = ? OR strpos(replace(replace(u.department, 'สาขาวิชา', ''), ' ', ''), ?) > 0)`;
      params.push(Number(department_id) || 0, deptName.replace(/สาขาวิชา/g, '').replace(/\s+/g, '') || '-');
    }
    if (search) {
      sql += " AND concat_ws(chr(10), u.username, u.email, u.firstname || ' ' || u.lastname, u.\"studentId\") ILIKE ?";
      params.push(`%${search}%`);
    }
    sql += ' ORDER BY u."createdAt" DESC, u.id';

    const [rows] = await pool.query(numbered(sql), params);
    let users = rows.map(toFrontendUser);

    if (role === 'student' && users.length > 0) {
      // แนบคำร้องล่าสุดของนักศึกษาแต่ละคน (สถานะ/บริษัท/เบอร์โทรจากฟอร์ม) สำหรับหน้าอาจารย์ที่ปรึกษา
      const [reqRows] = await pool.query(
        `SELECT DISTINCT ON (s.student_code) s.student_code, i.id, i.status, i.details,
                coalesce((SELECT rr.new_company_name FROM coop.relocation_requests rr WHERE rr.internship_id = i.id AND rr.status = 'completed'
                          ORDER BY rr.created_at DESC, rr.id DESC LIMIT 1), i.company_name) AS company
         FROM coop.internships i JOIN public.students s ON s.id = i.student_id
         WHERE s.student_code = ANY($1) ORDER BY s.student_code, i.id DESC`,
        [users.map((user) => user.student_code).filter(Boolean)]
      );
      const latest = new Map(reqRows.map((row) => [row.student_code, row]));
      users = users.map((user) => {
        const request = latest.get(user.student_code);
        if (!request) return user;
        const info = request.details?.student_info;
        return {
          ...user,
          latest_request_status: request.status || '',
          company_name: request.company || '',
          request_id: request.id,
          request_phone: info?.phone || info?.tel || request.details?.phone || '',
        };
      });
    }

    res.json({ success: true, data: users });
  } catch (error) {
    sendError(res, error);
  }
});

// GET /api/users/students/paged — รายชื่อนักศึกษาแบบแบ่งหน้า (Admin/Advisor)
// ดึงจากฐานข้อมูลทีละหน้า + แนบคำร้อง/การชำระเงินล่าสุดเฉพาะแถวที่ส่งกลับ (ไม่โหลดทั้งระบบ)
//   page, limit (ค่าเริ่มต้น 20; limit=all ดึงทั้งหมดที่กรองไว้สำหรับ Export), year, department, q,
//   codes (รหัสนักศึกษาคั่นด้วยจุลภาค), includeSlip=1 (แนบรูปสลิปเต็ม — ใช้เฉพาะตอน Export)
router.get('/students/paged', staffOnly, async (req, res) => {
  try {
    const { year, department, q, codes, includeSlip } = req.query;
    const wantAll = String(req.query.limit || '').toLowerCase() === 'all';
    const limit = wantAll ? 5000 : Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 200);
    const page = wantAll ? 1 : Math.max(parseInt(req.query.page, 10) || 1, 1);

    const where = [CURRENT_STUDENTS];
    const params = [];
    const visible = await visibleStudents(req.user);
    if (visible) {
      where.push('u.student_id = ANY(?)');
      params.push(visible);
    }
    if (year && year !== 'all') {
      where.push('starts_with(u."studentId", ?)');
      params.push(String(year).replace(/[^0-9]/g, '').slice(0, 2));
    }
    if (department && department !== 'all') {
      where.push('(u.department = ? OR u.department_id = ?)');
      params.push(department, DEPARTMENT_NAME_TO_ID[department] || 0);
    }
    if (q && String(q).trim()) {
      where.push(`concat_ws(chr(10), u."studentId", u.email, concat_ws(' ', u.firstname, u.lastname)) ILIKE ?`);
      params.push(`%${String(q).trim()}%`);
    }
    if (codes) {
      const list = String(codes).split(',').map((c) => c.trim()).filter(Boolean).slice(0, 1000);
      if (list.length === 0) {
        return res.json({ success: true, data: [], meta: { page: 1, limit, total: 0, totalPages: 1, totalWithSlips: 0, years: [] } });
      }
      where.push('u."studentId" = ANY(?)');
      params.push(list);
    }
    const FILTERED = numbered(`FROM ${USERS} u WHERE ${where.join(' AND ')}`);

    const [[{ total, totalWithSlips }]] = await pool.query(
      `SELECT count(*) AS total, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM coop.payment_proofs p WHERE p.student_id = u.student_id AND p.slip_data_url <> '')) AS "totalWithSlips" ${FILTERED}`,
      params
    );
    const [rows] = await pool.query(
      `SELECT u.* ${FILTERED} ORDER BY u."createdAt" DESC, u.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]
    );
    const students = rows.map(toFrontendUser);
    const pageCodes = students.map((student) => student.student_code);

    const [reqRows] = await pool.query(
      `SELECT DISTINCT ON (s.student_code) s.student_code AS code, i.status, i.department_name AS department, i.details
       FROM coop.internships i JOIN public.students s ON s.id = i.student_id WHERE s.student_code = ANY($1) ORDER BY s.student_code, i.id DESC`,
      [pageCodes]
    );
    const [payRows] = await pool.query(
      `SELECT DISTINCT ON (s.student_code) s.student_code AS code, p.id, p.status, coalesce(p.slip_data_url, '') <> '' AS "hasSlip"${String(includeSlip) === '1' ? ', p.slip_data_url AS "slipDataUrl"' : ''}
       FROM coop.payment_proofs p JOIN public.students s ON s.id = p.student_id WHERE s.student_code = ANY($1) ORDER BY s.student_code, p.created_at DESC, p.id DESC`,
      [pageCodes]
    );
    const latestReq = new Map(reqRows.map((row) => [row.code, row]));
    const latestPay = new Map(payRows.map((row) => [row.code, row]));

    const data = students.map((student) => {
      const request = latestReq.get(student.student_code);
      const pay = latestPay.get(student.student_code);
      const details = request?.details || {};
      const dept = student.major || request?.department || '';
      return {
        ...student,
        phone: details.studentPhone || details.student_info?.phone || details.phone || details.mobile || details.tel || student.phone || '-',
        department: dept,
        major: dept,
        requestStatus: request ? request.status : 'ยังไม่ยื่นคำร้อง',
        paymentStatus: pay ? pay.status : 'ยังไม่ชำระเงิน',
        paymentId: pay ? pay.id : null,
        hasSlip: Boolean(pay?.hasSlip),
        paymentSlip: pay?.slipDataUrl || null,
      };
    });

    const [yearRows] = await pool.query(`SELECT DISTINCT left(u."studentId", 2) AS yr FROM ${USERS} u WHERE ${CURRENT_STUDENTS} AND u."studentId" ~ '^[0-9]{2}' ORDER BY yr`);

    res.json({
      success: true,
      data,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), totalWithSlips, years: yearRows.map((r) => r.yr) },
    });
  } catch (error) {
    sendError(res, error);
  }
});

// ปีการศึกษา พ.ศ. ปัจจุบัน (ปีการศึกษาเริ่มเดือนมิถุนายน)
const currentAcademicYearBE = () => {
  const now = new Date();
  return now.getFullYear() + 543 - (now.getMonth() + 1 < 6 ? 1 : 0);
};

const loadUser = async (id) => {
  const [rows] = await pool.query(`${USER_SELECT_SQL} WHERE u.id = $1`, [id]);
  return rows[0] || null;
};

const selfOrStaff = async (req, res, next) => {
  try {
    if (req.user.id === req.params.id) return next();
    if (!isStaff(req.user)) return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์เข้าถึง' });
    const visible = await visibleStudents(req.user);
    const target = visible && await loadUser(req.params.id);
    if (target?.student_id && !visible.includes(target.student_id)) {
      return res.status(403).json({ success: false, message: 'นักศึกษาคนนี้ไม่ได้อยู่ในความรับผิดชอบของคุณ' });
    }
    next();
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/users/:id/student-profile — ข้อมูลโปรไฟล์นักศึกษาครบทุกส่วน (เจ้าของบัญชี / admin / advisor)
router.get('/:id/student-profile', selfOrStaff, async (req, res) => {
  try {
    const row = await loadUser(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้' });
    const base = toFrontendUser(row);
    const code = String(base.student_code || base.username || '').trim();
    // ตรงกับหน้า Profile (/student-profile/students): แสดง stu<code>@sskru.ac.th เมื่ออีเมลในทะเบียนกลางเป็นค่าเริ่มต้น @student.sskru.ac.th
    const rawEmail = String(base.email || '').trim();
    const displayEmail = rawEmail && !rawEmail.includes('@student.sskru.ac.th')
      ? rawEmail
      : (code ? `stu${code}@sskru.ac.th` : rawEmail);

    const [[facts]] = await pool.query(
      `SELECT (SELECT f.name FROM core.organizations d JOIN core.organizations f ON f.id = d.parent_id WHERE d.id = $2) AS faculty,
         -- เกรดเฉลี่ย: ใช้เฉพาะประวัติการศึกษาระดับปริญญาตรี (ไม่นำเกรดมัธยมมาแสดงเป็น GPAX)
         (SELECT gpa FROM public.student_educations WHERE student_id = $1 AND level LIKE '%ตรี%' AND gpa <> '' ORDER BY order_index, id DESC LIMIT 1) AS gpa,
         (SELECT to_jsonb(a) FROM public.student_addresses a WHERE a.student_id = $1 AND a.type = 'current' ORDER BY a.id DESC LIMIT 1) AS address,
         (SELECT to_jsonb(r) FROM (SELECT status, "supervisionAppointment" ->> 'advisorName' AS advisor FROM ${REQUESTS} q WHERE q.student_id = $1 ORDER BY q.id DESC LIMIT 1) r) AS request`,
      [row.student_id, row.organization_id]
    );
    const a = facts.address;
    const currentAddress = a
      ? {
          house_no: a.house_no || null,
          village_no: a.village_no || null,
          road: a.road || null,
          subdistrict: a.subdistrict || null,
          district: a.district || null,
          province: a.province || null,
          postal_code: a.postal_code || null,
        }
      : null;
    const structured = a
      ? [a.address_line, a.house_no && `เลขที่ ${a.house_no}`, a.village_no && `หมู่ ${a.village_no}`, a.road && `ถนน${a.road}`,
         a.subdistrict && `ต.${a.subdistrict}`, a.district && `อ.${a.district}`, a.province && `จ.${a.province}`, a.postal_code]
          .filter(Boolean).join(' ')
      : '';

    // ชั้นปี: คำนวณจากรหัสนักศึกษา 2 หลักแรก (ปีที่เข้าศึกษา พ.ศ.) เทียบปีการศึกษาปัจจุบัน
    let yearLevel = null;
    const entry = /^(\d{2})\d{5,}$/.exec(code);
    if (entry) {
      const y = currentAcademicYearBE() - (2500 + Number(entry[1])) + 1;
      if (y >= 1 && y <= 8) yearLevel = y;
    }

    res.json({
      success: true,
      data: {
        id: base.id,
        username: base.username,
        email: displayEmail,
        phone: base.phone,
        is_active: base.is_active,
        student_code: code,
        prefix: row.prefix || '',
        firstname: base.firstname,
        lastname: base.lastname,
        department: base.department,
        faculty: facts.faculty || '',
        gpa: facts.gpa || '',
        year_level: yearLevel,
        address: (row.address || '').trim() || structured,
        current_address: currentAddress,
        student_status: row.student_status || '',
        advisor_name: facts.request?.advisor || '',
        latest_request_status: facts.request?.status || '',
        has_request: Boolean(facts.request),
        updated_at: base.updatedAt,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
});

// GET /api/users/:id
router.get('/:id', selfOrStaff, async (req, res) => {
  try {
    const row = await loadUser(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้' });
    res.json({ success: true, data: toFrontendUser(row) });
  } catch (error) {
    sendError(res, error);
  }
});

// บัญชี สิทธิ์ และรหัสผ่านเป็นของ lasc-erp — ระบบนี้แก้ไม่ได้ไม่ว่าบทบาทใด
const ACCOUNT_KEYS = ['username', 'email', 'role', 'isActive', 'password'];
const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

// PUT /api/users/:id — แก้ทะเบียนนักศึกษากลาง (นักศึกษา: เบอร์โทร/ที่อยู่ของตนเอง, ผู้ดูแลระบบ: ชื่อและสาขาด้วย)
router.put('/:id', async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && req.user.id !== req.params.id) {
      return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์แก้ไขบัญชีของผู้อื่น' });
    }
    const current = await loadUser(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: 'ไม่พบผู้ใช้' });

    // Partial update: ค่าว่างไม่เขียนทับข้อมูลเดิม
    const body = Object.fromEntries(Object.entries(req.body || {}).filter(([, value]) => !isBlank(value)));
    const account = ACCOUNT_KEYS.filter((key) => body[key] !== undefined
      && (key === 'isActive' ? ['1', 'true'].includes(String(body[key])) !== Boolean(current.isActive) : String(body[key]) !== String(current[key])));
    if (account.length > 0) {
      return res.status(403).json({ success: false, message: `เปลี่ยน ${account.join(', ')} ได้ที่บัญชีกลางของ LASC ERP เท่านั้น` });
    }
    if (!current.student_id) {
      return res.status(403).json({ success: false, message: 'ข้อมูลบุคลากรแก้ไขที่ LASC ERP' });
    }
    if (body.phone !== undefined && !/^[0-9]{9,10}$/.test(String(body.phone))) {
      return res.status(400).json({ success: false, message: 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 9-10 หลัก' });
    }

    const patch = { phone: body.phone, address: body.address };
    if (isAdmin) {
      const [first, ...rest] = String(body.name || '').trim().split(/\s+/);
      Object.assign(patch, { prefix: body.prefix, first_name_th: body.firstname ?? first, last_name_th: body.lastname ?? rest.join(' ') });
      const departmentId = body.department_id !== undefined ? Number(body.department_id) : DEPARTMENT_NAME_TO_ID[body.department];
      if (departmentId) {
        const [[department]] = await pool.query('SELECT organization_id FROM student_app.departments WHERE id = $1', [departmentId]);
        if (!department) return res.status(400).json({ success: false, message: 'ไม่พบสาขาวิชานี้' });
        patch.department_id = department.organization_id;
      }
    }
    await updateStudent(pool, { studentId: current.student_id, patch, expectedUpdatedAt: body.expectedUpdatedAt, actorId: req.user.id });
    res.json({ success: true, message: 'อัปเดตข้อมูลสำเร็จ', data: toFrontendUser(await loadUser(req.params.id)) });
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;
