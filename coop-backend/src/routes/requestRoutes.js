const crypto = require('crypto');
const { isDeepStrictEqual } = require('util');
const fs = require('fs');
const path = require('path');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { numbered } = pool;
const { REQUESTS, HAS_EVALUATIONS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { parseRequestRow, DEPARTMENT_NAME_TO_ID, numericIds, requireNumericId, sendError, studentUuid, toJson } = require('../utils/helpers');
const supervisions = require('../utils/supervisionService');
const { storeObjectWithFallback } = require('../utils/seaweedStorage');
const { visibleStudents, assertStudentVisible, requireVisibleInternship } = require('../utils/oversight');
const { createNotification, findUserIdByUsername, findUserIdsByRole } = require('../utils/notificationService');
const {
  sendStatusNotifyEmail,
  findStudentEmail,
  notifyStudentStatusChange,
  notifyAdvisorsNewRequest,
  notifyAdminsPendingReview,
  notifyAdminsCompanyResponse,
} = require('../utils/mailer');
const { autoUpdateInternshipStatuses } = require('../utils/internshipAutoUpdate');
const { deleteInternships } = require('../utils/deleteInternships');
const { LATEST_COMPLETED_RELOC_JOIN, ACTIVE_COMPANY_COLS } = require('../utils/activeCompany');

router.param('id', requireNumericId);

const getCompanyResponseToken = (details) => {
  if (!details) return '';
  try {
    const parsed = typeof details === 'object' ? details : JSON.parse(details);
    return parsed.companyResponseToken || '';
  } catch (_) {
    return '';
  }
};

const getCompanyResponseTokenMeta = (details) => {
  if (!details) return {};
  try {
    const parsed = typeof details === 'object' ? details : JSON.parse(details);
    return {
      token: parsed.companyResponseToken || '',
      expiresAt: parsed.companyResponseTokenExpiresAt || null,
      usedAt: parsed.companyResponseTokenUsedAt || null,
    };
  } catch (_) {
    return {};
  }
};

// ลิงก์ตอบรับของสถานประกอบการมีอายุ 7 วัน และใช้ได้ครั้งเดียว
const COMPANY_RESPONSE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const matchesCompanyResponseToken = (details, token) => {
  const storedToken = getCompanyResponseToken(details);
  if (!storedToken || !token) return false;
  const storedBuffer = Buffer.from(storedToken);
  const tokenBuffer = Buffer.from(String(token));
  return storedBuffer.length === tokenBuffer.length && crypto.timingSafeEqual(storedBuffer, tokenBuffer);
};

const isCompanyResponseTokenUsable = (details, token) => {
  const meta = getCompanyResponseTokenMeta(details);
  if (!meta.token || meta.usedAt) return false;
  if (meta.expiresAt && new Date(meta.expiresAt).getTime() <= Date.now()) return false;
  return matchesCompanyResponseToken(details, token);
};

const serializeRequestRow = (row) => {
  const parsed = parseRequestRow(row);
  if (parsed?.details && typeof parsed.details === 'object') {
    delete parsed.details.companyResponseToken;
    delete parsed.details.companyResponseTokenExpiresAt;
    delete parsed.details.companyResponseTokenUsedAt;
  }
  return parsed;
};

// ============ สิทธิ์ของนักศึกษาต่อคำร้อง ============
const INITIAL_STATUS = 'รออาจารย์ที่ปรึกษาอนุมัติ';
// ตรงกับ isStudentEditableStatus ใน coop-frontend (MyRequestsPage.jsx)
const REJECTED_STATUSES = ['REJECTED', 'ไม่อนุมัติ', 'ไม่อนุมัติ (อาจารย์)', 'ไม่อนุมัติ (Admin)', 'ส่งกลับแก้ไข', 'ปฏิเสธ'];
const STUDENT_EDITABLE_STATUSES = [
  'DRAFT', 'PENDING', 'ฉบับร่าง', 'รอตรวจสอบ', 'รออนุมัติ', INITIAL_STATUS,
  'รอผู้ดูแลระบบตรวจสอบ', 'รอผู้ดูแลระบบอนุมัติ', ...REJECTED_STATUSES,
];
const STUDENT_FORBIDDEN_KEYS = [
  'dispatchLetter', 'internship_start_date', 'internship_end_date', 'supervisionAppointment',
  'evaluator_email', 'evaluatorEmail', 'company_email', 'companyEmail',
  'admin_comment', 'advisor_comment', 'company_comment',
];
// โทเค็นลิงก์ตอบรับออกโดยเซิร์ฟเวอร์เท่านั้น — ถ้ารับจาก client ผู้ยื่นจะตอบรับแทนบริษัทเองได้
const TOKEN_DETAIL_KEYS = ['companyResponseToken', 'companyResponseTokenExpiresAt', 'companyResponseTokenUsedAt'];
const STAFF_DETAIL_KEYS = [
  'companyResponse', 'acceptanceDocument', 'signature', 'signerName', 'signerPosition',
  'evaluatorEmail', 'evaluatorName', 'evaluatorPosition', 'studentPreparation', 'internshipDateNote',
];
const OFFICIAL_DETAIL_KEYS = ['startDate', 'endDate', 'companyEmail'];

const isStudentRole = (role) => role === 'student' || role === 'alumni';

const parseDetails = (details) => {
  if (details && typeof details === 'object') return { ...details };
  try { return { ...JSON.parse(details || '{}') }; } catch (_) { return {}; }
};

// คืนค่าเดิมของคีย์ที่ผู้เรียกไม่มีสิทธิ์กำหนด (ไม่มีค่าเดิม = ตัดทิ้ง)
const restoreDetailKeys = (incoming, existing, keys) => {
  const result = { ...incoming };
  for (const key of keys) {
    if (existing[key] !== undefined) result[key] = existing[key];
    else delete result[key];
  }
  return result;
};

// authenticate อ่านบทบาทและรหัสนักศึกษาจากฐานข้อมูลทุกคำขอแล้ว — ไม่เชื่อค่าใน body
const requireActor = (req, res, next) => {
  if (!['student', 'alumni', 'advisor', 'staff', 'admin'].includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์เข้าถึง' });
  }
  const { role, studentId: ownCode } = req.user;
  req.actor = { role, studentId: ownCode, owns: (studentId) => Boolean(ownCode) && String(studentId ?? '').trim() === ownCode };
  next();
};

// เจ้าหน้าที่สำนักงาน: ผู้ดูแลระบบ หรือเจ้าหน้าที่จัดการคำร้อง
const OFFICE_ROLES = ['admin', 'staff'];
const isOffice = (user) => OFFICE_ROLES.includes(user?.role);

// ขั้นที่เป็นของอาจารย์ที่ปรึกษาเท่านั้น: สถานะปัจจุบัน → สถานะที่เปลี่ยนไปได้ (ขั้นอื่นเป็นของเจ้าหน้าที่ สถานประกอบการ หรือระบบ)
const ADVISOR_DECISIONS = ['รอผู้ดูแลระบบอนุมัติ', 'รอผู้ดูแลระบบตรวจสอบ', 'ไม่อนุมัติ (อาจารย์)'];
const ADVISOR_TRANSITIONS = {
  [INITIAL_STATUS]: ADVISOR_DECISIONS,
  'รออนุมัติ': ADVISOR_DECISIONS,
  'ประเมินเสร็จแล้ว': ['ฝึกงานเสร็จแล้ว'],
};
const ADVISOR_STATUS_KEYS = ['status', 'comment', 'advisor_comment'];
// วันฝึกงานและหนังสือส่งตัวเป็นขั้นของเจ้าหน้าที่สำนักงาน
const ADVISOR_FORBIDDEN_KEYS = ['dispatchLetter', 'internship_start_date', 'internship_end_date'];

const advisorStatusError = (current, next) => (ADVISOR_TRANSITIONS[String(current || '').trim()]?.includes(next)
  ? null
  : `อาจารย์ที่ปรึกษาเปลี่ยนสถานะจาก "${current}" เป็น "${next}" ไม่ได้`);

const requireActorRole = (...roles) => [requireActor, (req, res, next) => (roles.includes(req.actor.role)
  ? next()
  : res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์เข้าถึง' }))];

const CONTACT_FIELDS = ['phone', 'email'];
const withoutContact = (details) => {
  const { studentPhone, student_info: info, ...rest } = restoreDetailKeys(details, {}, TOKEN_DETAIL_KEYS);
  const { phone, email, ...infoRest } = info || {};
  return { ...rest, student_info: infoRest };
};

// ตรวจคำขอแก้ไขของนักศึกษา คืน { error } หรือ { body } ที่เหลือเฉพาะฟิลด์ที่แก้ได้
const sanitizeStudentUpdate = (body, row) => {
  const forbidden = STUDENT_FORBIDDEN_KEYS.filter((key) => body[key] !== undefined);
  if (forbidden.length > 0) return { error: `คุณไม่มีสิทธิ์แก้ไข ${forbidden.join(', ')}` };
  if (body.studentId !== undefined && String(body.studentId).trim() !== String(row.studentId).trim()) {
    return { error: 'ไม่สามารถเปลี่ยนเจ้าของคำร้องได้' };
  }

  const current = String(row.status || '').trim();
  const existing = parseDetails(row.details);
  if (!STUDENT_EDITABLE_STATUSES.includes(current)) {
    // คำร้องที่ล็อกแล้ว: หน้าโปรไฟล์ยังซิงก์เบอร์โทร/อีเมลของนักศึกษาได้ อย่างอื่นห้ามเปลี่ยน
    const incoming = parseDetails(body.details);
    const onlyContact = Object.keys(body).every((key) => key === 'details') && body.details !== undefined
      && isDeepStrictEqual(withoutContact(incoming), withoutContact(existing));
    if (!onlyContact) return { error: 'คำร้องนี้อยู่ในขั้นตอนที่แก้ไขไม่ได้แล้ว' };
    const info = { ...existing.student_info };
    for (const key of CONTACT_FIELDS) if (incoming.student_info?.[key] !== undefined) info[key] = incoming.student_info[key];
    return { body: { details: { ...existing, studentPhone: incoming.studentPhone ?? existing.studentPhone, student_info: info } } };
  }

  // เปลี่ยน status ได้ทางเดียว: ยื่นคำร้องที่ถูกส่งกลับ/ปฏิเสธใหม่ → กลับไปขั้นแรก
  const resubmits = body.status === INITIAL_STATUS && REJECTED_STATUSES.includes(current);
  if (body.status !== undefined && body.status !== current && !resubmits) {
    return { error: 'คุณไม่มีสิทธิ์เปลี่ยนสถานะคำร้อง' };
  }
  const { studentName, department, company, position } = body;
  return {
    body: {
      studentName, department, company, position,
      status: resubmits ? INITIAL_STATUS : undefined,
      details: body.details === undefined
        ? undefined
        : restoreDetailKeys(parseDetails(body.details), existing, [...STAFF_DETAIL_KEYS, ...OFFICIAL_DETAIL_KEYS]),
    },
  };
};

// Helper to handle single request fetching
const handleGetSingleRequest = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*, ${ACTIVE_COMPANY_COLS},
             ${HAS_EVALUATIONS}
      FROM ${REQUESTS} r
      ${LATEST_COMPLETED_RELOC_JOIN('r')}
      WHERE r.id = $1
    `, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลคำร้อง' });
    const isPublic = req.baseUrl.includes('public') || req.originalUrl.includes('public');
    if (isPublic && !isCompanyResponseTokenUsable(rows[0].details, req.query.responseToken)) {
      return res.status(403).json({ success: false, message: 'ลิงก์ตอบรับไม่ถูกต้อง หมดอายุ หรือถูกใช้งานไปแล้ว' });
    }
    if (!isPublic && isStudentRole(req.actor?.role) && !req.actor.owns(rows[0].studentId)) {
      return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์ดูคำร้องของผู้อื่น' });
    }
    res.json({ success: true, data: serializeRequestRow(rows[0]) });
  } catch (error) {
    sendError(res, error);
  }
};

// GET /api/requests — ดึงรายการคำร้องทั้งหมด (Authenticated)
router.get('/', authenticate, requireActor, async (req, res) => {
  try {
    // Auto-update request statuses
    try {
      await pool.query(`
        UPDATE coop.internships i SET status = 'ฝึกงานเสร็จแล้ว', updated_at = now()
        WHERE i.status = 'ประเมินเสร็จแล้ว'
          AND EXISTS (SELECT 1 FROM coop.company_evaluations e WHERE e.internship_id = i.id AND e.created_at <= now() - interval '3 days')
      `);
      // เปลี่ยนสถานะเป็น 'ออกฝึกงาน' ตามวันเริ่มฝึกงานที่กำหนด (เวลาไทย)
      await autoUpdateInternshipStatuses();
      // กู้คำร้องที่ประเมินครบทั้งบริษัท+อาจารย์แล้ว แต่สถานะยังค้าง (bug เดิมที่ advisor eval ไม่อัปเดต status)
      await pool.query(`
        UPDATE coop.internships i SET status = 'ฝึกงานเสร็จแล้ว', updated_at = now()
        WHERE i.status IN ('ออกฝึกงาน', 'กำลังออกฝึกงาน', 'ประเมินเสร็จแล้ว', 'สิ้นสุดการฝึกงาน (รอประเมิน)')
          AND EXISTS (SELECT 1 FROM coop.company_evaluations e WHERE e.internship_id = i.id)
          AND EXISTS (SELECT 1 FROM coop.supervision_evaluations ae WHERE ae.internship_id = i.id)
      `);
    } catch (autoErr) {
      console.error('Auto-update query error:', autoErr);
    }

    const { studentId, status, department, search } = req.query;
    let sql = `
      SELECT r.*, ${ACTIVE_COMPANY_COLS},
             ${HAS_EVALUATIONS}
      FROM ${REQUESTS} r
      ${LATEST_COMPLETED_RELOC_JOIN('r')}
      WHERE true
    `;
    const params = [];

    // นักศึกษาเห็นเฉพาะคำร้องของตัวเอง ไม่ว่าจะส่ง filter ใดมา
    if (isStudentRole(req.actor.role)) {
      sql += ' AND r."studentId" = ?';
      params.push(req.actor.studentId);
    } else {
      // อาจารย์เห็นเฉพาะนักศึกษาในความรับผิดชอบ
      const visible = await visibleStudents(req.user);
      if (visible) {
        sql += ' AND r.student_id = ANY(?)';
        params.push(visible);
      }
    }
    if (studentId) {
      sql += ' AND r."studentId" = ?';
      params.push(studentId);
    }
    if (status && status !== 'all') {
      sql += ' AND r.status = ?';
      params.push(status);
    }
    if (department && department !== 'all') {
      // ชื่อสาขาอาจเก็บต่างกัน (มี/ไม่มี "สาขาวิชา" นำหน้า หรือเว้นวรรคต่างกัน)
      // เทียบแบบ normalize: ตัด "สาขาวิชา" + ช่องว่าง แล้ว LIKE ทั้งสองทิศ
      const deptCore = String(department).replace(/สาขาวิชา/g, '').replace(/\s+/g, '');
      // fallback: คำร้องที่ไม่ได้เก็บ department — ใช้สาขาของนักศึกษาในทะเบียนกลางแทน
      const deptId = DEPARTMENT_NAME_TO_ID[department] || DEPARTMENT_NAME_TO_ID[`สาขาวิชา${deptCore}`];
      const deptFallback = deptId
        ? ` OR ((r.department IS NULL OR TRIM(r.department) = '')
             AND r.student_organization_id = (SELECT organization_id FROM student_app.departments WHERE id = ?))`
        : '';

      sql += ` AND (
        REPLACE(REPLACE(TRIM(r.department), 'สาขาวิชา', ''), ' ', '') = ?
        OR REPLACE(REPLACE(TRIM(r.department), 'สาขาวิชา', ''), ' ', '') LIKE CONCAT('%', ?::text, '%')
        OR ?::text LIKE '%' || NULLIF(REPLACE(REPLACE(TRIM(r.department), 'สาขาวิชา', ''), ' ', ''), '') || '%'
        ${deptFallback}
      )`;
      params.push(deptCore, deptCore, deptCore);
      if (deptId) params.push(deptId);
    }
    if (search) {
      sql += ' AND (r."studentName" ILIKE ? OR r."studentId" ILIKE ? OR r.company ILIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    sql += ' ORDER BY r.updated_at DESC, r.id DESC';
    const [rows] = await pool.query(numbered(sql), params);
    res.json({ success: true, data: rows.map(serializeRequestRow) });
  } catch (error) {
    sendError(res, error);
  }
});

router.post('/:id/response-qr', authenticate, authorize(...OFFICE_ROLES), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT details FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูลคำร้อง' });

    let details = {};
    if (rows[0].details) {
      try {
        details = typeof rows[0].details === 'object' ? rows[0].details : JSON.parse(rows[0].details);
      } catch (_) {}
    }

    let { token, expiresAt, usedAt } = getCompanyResponseTokenMeta(details);
    const isExpired = expiresAt && new Date(expiresAt).getTime() <= Date.now();
    // ออกโทเค็นใหม่เมื่อยังไม่มี หมดอายุ หรือถูกใช้งานไปแล้ว
    if (!token || isExpired || usedAt) {
      token = crypto.randomBytes(32).toString('hex');
      expiresAt = new Date(Date.now() + COMPANY_RESPONSE_TOKEN_TTL_MS).toISOString();
      details.companyResponseToken = token;
      details.companyResponseTokenExpiresAt = expiresAt;
      delete details.companyResponseTokenUsedAt;
      await pool.query(`UPDATE coop.internships SET updated_at = now(), details = $1 WHERE id = $2`, [JSON.stringify(details), req.params.id]);
    }

    const responsePath = `/coop/public/request/${req.params.id}?responseToken=${encodeURIComponent(token)}`;
    res.json({
      success: true,
      data: { token, responseUrl: responsePath, expiresAt }
    });
  } catch (error) {
    sendError(res, error);
  }
});

// GET /api/requests/:id — Private เท่านั้น (public แยกไปที่ publicRequestRoutes)
router.get('/:id', authenticate, requireActor, requireVisibleInternship(), (req, res) => handleGetSingleRequest(req, res));

// POST /api/requests — ยื่นคำร้องใหม่
router.post('/', authenticate, requireActor, async (req, res) => {
  try {
    const {
      studentId, studentName, department, company, position,
      submittedDate, details, status, company_email, companyEmail
    } = req.body;

    if (!studentId || !company) {
      return res.status(400).json({ success: false, message: 'กรุณากรอกข้อมูลสำคัญให้ครบถ้วน' });
    }
    const isStudent = isStudentRole(req.actor.role);
    if (isStudent && !req.actor.owns(studentId)) {
      return res.status(403).json({ success: false, message: 'ยื่นคำร้องแทนผู้อื่นไม่ได้' });
    }
    await assertStudentVisible(req.user, studentId);

    let initialCompanyEmail = (company_email !== undefined ? company_email : companyEmail) || null;
    let detailsObj = null;
    if (typeof details === 'object' && details !== null) {
      detailsObj = { ...details };
    } else if (typeof details === 'string') {
      try { detailsObj = JSON.parse(details); } catch (_) {}
    }
    if (detailsObj && typeof detailsObj === 'object') {
      detailsObj = restoreDetailKeys(detailsObj, {}, [...TOKEN_DETAIL_KEYS, ...(isOffice(req.actor) ? [] : STAFF_DETAIL_KEYS)]);
    }
    if (!initialCompanyEmail && detailsObj?.contactEmail) {
      initialCompanyEmail = detailsObj.contactEmail;
    }
    if (initialCompanyEmail && detailsObj && !detailsObj.companyEmail) {
      detailsObj.companyEmail = initialCompanyEmail;
    }
    const detailsStr = JSON.stringify(detailsObj || {});
    const submitted = new Date(submittedDate || Date.now());
    // สถานะเริ่มต้น Hardcode — นักศึกษาไม่สามารถกำหนดสถานะเองได้ (กันคำร้องเด้งข้าม flow)
    // internship_start_date / dispatchLetter เริ่มต้น NULL ตาม schema — เขียนได้เฉพาะแอดมินรอบที่ 2
    const initialStatus = isOffice(req.actor)
      ? (status || 'รอผู้ดูแลระบบตรวจสอบ')
      : INITIAL_STATUS;

    const [[result]] = await pool.query(
      `INSERT INTO coop.internships (student_id, student_name, department_name, company_name, position, submitted_at, details, status, company_email)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [
        await studentUuid(pool, studentId),
        studentName || null,
        department || null,
        company,
        position || null,
        Number.isNaN(submitted.getTime()) ? new Date() : submitted,
        detailsStr,
        initialStatus,
        initialCompanyEmail ? String(initialCompanyEmail).trim() : null
      ]
    );

    const [newRow] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [result.id]);

    // ส่งอีเมลยืนยันการยื่นคำร้องให้นักศึกษา — ล้มเหลวได้โดยไม่กระทบการบันทึก
    try {
      const recipient = await findStudentEmail(studentId);
      if (recipient) {
        await sendStatusNotifyEmail({
          to: recipient,
          studentName,
          studentId,
          requestId: result.id,
          status: `ยื่นคำร้องสำเร็จ (${initialStatus})`,
          company,
          position,
        });
      }
    } catch (mailErr) {
      console.error('[Mailer] ส่งอีเมลยืนยันการยื่นคำร้องล้มเหลว:', mailErr.message);
    }

    // แจ้งอาจารย์ที่ปรึกษาว่ามีคำร้องใหม่รออนุมัติ (เฉพาะคำร้องที่นักศึกษายื่นเอง)
    if (initialStatus === 'รออาจารย์ที่ปรึกษาอนุมัติ' && newRow[0]) {
      notifyAdvisorsNewRequest(newRow[0]).catch((mailErr) =>
        console.error('[Mailer] แจ้งอาจารย์เรื่องคำร้องใหม่ล้มเหลว:', mailErr.message)
      );
    }

    res.status(201).json({ success: true, message: 'ยื่นคำร้องสำเร็จ', data: serializeRequestRow(newRow[0]) });
  } catch (error) {
    sendError(res, error);
  }
});

// PATCH /api/requests/batch/internship-period — กำหนดวันฝึกงานให้หลายคำร้องพร้อมกัน (Admin)
router.patch('/batch/internship-period', authenticate, authorize(...OFFICE_ROLES), async (req, res) => {
  try {
    const { ids, startDate, endDate } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุรายการคำร้องที่ต้องการอัปเดต' });
    }
    if (!startDate || !endDate) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุวันเริ่มต้นและวันสิ้นสุดฝึกงาน' });
    }

    const [rows] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = ANY($1)`, [numericIds(ids)]);

    for (const row of rows) {
      let details = {};
      if (row.details) {
        try {
          details = typeof row.details === 'object' ? row.details : JSON.parse(row.details);
        } catch (_) {}
      }
      details.startDate = startDate;
      details.endDate = endDate;

      await pool.query(
        `UPDATE coop.internships SET updated_at = now(), internship_start_date = $1, internship_end_date = $2, details = $3 WHERE id = $4`,
        [startDate, endDate, JSON.stringify(details), row.id]
      );
    }

    const [updated] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = ANY($1)`, [numericIds(ids)]);
    res.json({
      success: true,
      message: `กำหนดวันฝึกงานให้ ${updated.length} คำร้องเรียบร้อยแล้ว`,
      data: updated.map(serializeRequestRow),
    });
  } catch (error) {
    sendError(res, error);
  }
});

// PATCH /api/requests/batch/status — เปลี่ยนสถานะหลายคำร้องพร้อมกัน (Admin)
router.patch('/batch/status', authenticate, authorize(...OFFICE_ROLES), async (req, res) => {
  try {
    const { ids, status } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุรายการคำร้องที่ต้องการอัปเดต' });
    }
    if (!status) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุสถานะที่ต้องการอัปเดต' });
    }

    const [before] = await pool.query(`SELECT id, status FROM ${REQUESTS} requests WHERE id = ANY($1)`, [numericIds(ids)]);
    const previousById = new Map(before.map((r) => [r.id, r.status]));
    await pool.query(`UPDATE coop.internships SET updated_at = now(), status = $1 WHERE id = ANY($2)`, [status, numericIds(ids)]);
    const [updated] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = ANY($1)`, [numericIds(ids)]);

    for (const row of updated) {
      await notifyStudentStatusChange({
        request: row,
        previousStatus: previousById.get(row.id),
        newStatus: status,
      });
    }
    res.json({
      success: true,
      message: `อัปเดตสถานะให้ ${updated.length} คำร้องเรียบร้อยแล้ว`,
      data: updated.map(serializeRequestRow),
    });
  } catch (error) {
    sendError(res, error);
  }
});

// PATCH /api/requests/:id/status — Private (ต้อง login ผ่าน authenticate ที่ mount + ที่ route)
// PATCH /api/public/requests/:id/status — สถานประกอบการตอบรับ/ปฏิเสธ ผ่าน publicRequestRoutes (บังคับ responseToken)
const updateStatusHandler = async (req, res) => {
  const isPublic = req.baseUrl.includes('public') || req.originalUrl.includes('public');

  {
    try {
      const { status, comment, admin_comment, advisor_comment, company_comment, dispatchLetter, startDate, endDate, internshipTerm, evaluatorEmail, evaluator_email, evaluatorName, evaluatorPosition, company_email, companyEmail } = req.body;
      const [rows] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
      if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบคำร้อง' });
      // public mount: บังคับโทเค็นที่ใช้ได้เสมอ — ปิดช่อง anonymous status change
      const publicTokenIssued = isPublic;
      if (isPublic && !isCompanyResponseTokenUsable(rows[0].details, req.query.responseToken)) {
        return res.status(403).json({ success: false, message: 'ลิงก์ตอบรับไม่ถูกต้อง หมดอายุ หรือถูกใช้งานไปแล้ว' });
      }

      const byAdvisor = !isPublic && req.user.role === 'advisor';
      if (byAdvisor) {
        const denied = Object.keys(req.body).filter((key) => !ADVISOR_STATUS_KEYS.includes(key));
        const message = denied.length > 0 ? `อาจารย์ที่ปรึกษาไม่มีสิทธิ์แก้ไข ${denied.join(', ')}` : advisorStatusError(rows[0].status, status);
        if (message) return res.status(403).json({ success: false, message });
      }

      const updates = ['status = ?'];
      const params = [status];

      let details = {};
      if (rows[0].details) {
        try {
          details = typeof rows[0].details === 'object' ? rows[0].details : JSON.parse(rows[0].details);
        } catch (_) {}
      }

      // One-time usage: ตัดสิทธิ์โทเค็นทันทีเมื่อสถานประกอบการตอบรับ/ปฏิเสธผ่านลิงก์สาธารณะ
      if (publicTokenIssued) {
        details.companyResponseTokenUsedAt = new Date().toISOString();
      }

      // อีเมลติดต่อของสถานประกอบการ / ผู้ประสานงาน
      const targetCompanyEmail = company_email !== undefined ? company_email : companyEmail;
      const hasCompanyEmail = targetCompanyEmail !== undefined;
      if (hasCompanyEmail) {
        const cleanCompEmail = targetCompanyEmail ? String(targetCompanyEmail).trim() : null;
        updates.push('company_email = ?');
        params.push(cleanCompEmail);
        details.companyEmail = cleanCompEmail;
        if (cleanCompEmail) {
          details.contactEmail = cleanCompEmail;
        }

        // หากมีการจัดเก็บ Master Data ของตารางสถานประกอบการ (companies) ให้อัปเดตจำอีเมลล่าสุดของสถานประกอบการแห่งนี้ไว้ด้วย
        if (cleanCompEmail && rows[0].company) {
          try {
            await pool.query(
              `UPDATE coop.companies SET updated_at = now(), email = $1 WHERE TRIM(name) = TRIM($2)`,
              [cleanCompEmail, rows[0].company]
            );
          } catch (compErr) {
            console.warn('[Company Update] Failed to update company email in companies table:', compErr.message);
          }
        }
      }

      // อีเมลผู้ประเมิน — เฉพาะ admin (สำนักงานคณบดี) หรือบริษัทผ่าน public response token เท่านั้น
      // (นักศึกษา/อาจารย์แก้ไม่ได้ — บริษัทเป็นผู้ประเมินอยู่แล้วจึงระบุอีเมลผู้ประเมินของตัวเองได้)
      // ตรวจการมีคีย์แยกจากค่า เพื่อให้ส่งค่าว่างมาเพื่อล้างอีเมลได้
      const hasEvalEmail = evaluatorEmail !== undefined || evaluator_email !== undefined;
      const targetEvalEmail = evaluatorEmail !== undefined ? evaluatorEmail : evaluator_email;
      if (hasEvalEmail) {
        if (!isOffice(req.user) && !isPublic) {
          return res.status(403).json({ success: false, message: 'เฉพาะเจ้าหน้าที่สำนักงานคณบดี (Admin) เท่านั้นที่แก้ไขอีเมลผู้ประเมินได้' });
        }
        updates.push('evaluator_email = ?');
        params.push(targetEvalEmail || null);
        details.evaluatorEmail = targetEvalEmail || null;
        // ชื่อ/ตำแหน่งผู้ประเมินเก็บไว้ใน details เพราะไม่ได้ใช้ค้นหา
        if (evaluatorName !== undefined) details.evaluatorName = evaluatorName || null;
        if (evaluatorPosition !== undefined) details.evaluatorPosition = evaluatorPosition || null;
      }

      if (startDate !== undefined) {
        updates.push('internship_start_date = ?');
        params.push(startDate || null);
        details.startDate = startDate;
      } else if (status === 'ออกฝึกงาน') {
        updates.push("internship_start_date = COALESCE(internship_start_date, (now() AT TIME ZONE 'Asia/Bangkok')::date)");
      }

      if (endDate !== undefined) {
        updates.push('internship_end_date = ?');
        params.push(endDate || null);
        details.endDate = endDate;
      }

      if (req.body.studentPreparation !== undefined) details.studentPreparation = req.body.studentPreparation;
      if (req.body.signature !== undefined) details.signature = req.body.signature;
      if (req.body.signerName !== undefined) details.signerName = req.body.signerName;
      if (req.body.signerPosition !== undefined) details.signerPosition = req.body.signerPosition;
      if (req.body.companyResponse !== undefined) details.companyResponse = req.body.companyResponse;

      // เอกสารแนบยืนยันการตอบรับ (ใช้แทน/ประกอบลายเซ็นได้) — เขียนไฟล์ลง uploads/acceptance/ แล้วเก็บ url ใน details
      if (req.body.acceptanceDocument !== undefined) {
        const doc = req.body.acceptanceDocument;
        const parsed = parseDataUrl(doc?.dataUrl);
        if (!parsed || !ACCEPTANCE_DOC_MIME[parsed.mime] || parsed.buffer.length > MAX_ACCEPTANCE_DOC_BYTES) {
          return res.status(400).json({ success: false, message: 'ไฟล์หลักฐานการตอบรับไม่ถูกต้อง รองรับเฉพาะ PDF, JPG, PNG ขนาดไม่เกิน 10MB' });
        }
        const filename = `acceptance-${req.params.id}-${Date.now()}${ACCEPTANCE_DOC_MIME[parsed.mime]}`;
        const origName = String(doc.fileName || `เอกสารตอบรับ${ACCEPTANCE_DOC_MIME[parsed.mime]}`).slice(0, 255);
        const stored = await storeObjectWithFallback({
          visibility: 'private',
          folder: 'acceptance',
          originalFilename: origName,
          contentType: parsed.mime,
          buffer: parsed.buffer,
          localDir: ACCEPTANCE_DOC_DIR,
          localFilename: filename,
          legacyUrlPrefix: '/uploads/acceptance',
        });
        details.acceptanceDocument = {
          fileName: origName,
          url: stored.url,
          object_key: stored.object_key,
          storage_provider: stored.storage_provider,
          size: stored.file_size,
          mime: stored.mime_type,
          uploadedAt: new Date().toISOString()
        };
        if (details.companyResponse) details.companyResponse.acceptanceDocument = details.acceptanceDocument;
      }

      if (
        publicTokenIssued ||
        startDate !== undefined ||
        endDate !== undefined ||
        internshipTerm !== undefined ||
        hasEvalEmail ||
        hasCompanyEmail ||
        req.body.studentPreparation !== undefined ||
        req.body.signature !== undefined ||
        req.body.signerName !== undefined ||
        req.body.signerPosition !== undefined ||
        req.body.companyResponse !== undefined ||
        req.body.acceptanceDocument !== undefined
      ) {
        updates.push('details = ?');
        params.push(JSON.stringify(details));
      }

      if (dispatchLetter !== undefined) {
        updates.push('dispatch_letter = ?');
        params.push(toJson(dispatchLetter));
      }

      const c = comment || admin_comment || advisor_comment || company_comment;
      if (c) {
        if (isOffice(req.user) || admin_comment) {
          updates.push('admin_comment = ?');
        } else if (req.user?.role === 'advisor' || advisor_comment) {
          updates.push('advisor_comment = ?');
        } else {
          updates.push('company_comment = ?');
        }
        params.push(c);
      }

      params.push(req.params.id);
      // อาจารย์: เขียนเฉพาะเมื่อคำร้องยังอยู่ขั้นเดิมที่ตรวจไว้ กันทับขั้นที่เจ้าหน้าที่เพิ่งเปลี่ยน
      if (byAdvisor) params.push(rows[0].status);
      const [, written] = await pool.query(numbered(`UPDATE coop.internships SET updated_at = now(), ${updates.join(', ')} WHERE id = ?${byAdvisor ? ' AND status = ?' : ''}`), params);
      if (!written.rowCount) return res.status(409).json({ success: false, message: 'สถานะคำร้องเพิ่งถูกเปลี่ยน กรุณาโหลดข้อมูลใหม่' });

      const [updated] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);

      // แจ้งเตือนเมื่อสถานประกอบการตอบกลับคำร้องผ่านลิงก์สาธารณะ — ล้มเหลวได้โดยไม่กระทบการอัปเดตสถานะ
      if (publicTokenIssued && updated[0]) {
        try {
          const requestRow = updated[0];
          const accepted = String(req.body.statusCode) === 'COMPANY_ACCEPTED'
            || String(status || '').includes('ตอบรับ');
          const companyName = requestRow.company || 'สถานประกอบการ';
          const studentLabel = requestRow.studentName
            ? `${requestRow.studentName} (${requestRow.studentId || '-'})`
            : (requestRow.studentId || 'นักศึกษา');
          const title = accepted
            ? 'สถานประกอบการตอบรับคำร้องฝึกงาน'
            : 'สถานประกอบการปฏิเสธคำร้องฝึกงาน';
          const message = accepted
            ? `${companyName} ตอบรับนักศึกษา ${studentLabel} เข้าฝึกงานแล้ว`
            : `${companyName} ปฏิเสธคำร้องของ ${studentLabel}${c ? ` — เหตุผล: ${c}` : ''}`;
          const requestLink = `/dashboard/request/${requestRow.id}`;

          const adminIds = await findUserIdsByRole(...OFFICE_ROLES);
          for (const adminId of adminIds) {
            await createNotification({
              userId: adminId,
              type: 'company_response',
              title,
              message,
              link: requestLink,
              requestId: requestRow.id,
            });
          }

          const studentUserId = await findUserIdByUsername(requestRow.studentId);
          if (studentUserId) {
            await createNotification({
              userId: studentUserId,
              type: 'company_response',
              title: accepted ? 'สถานประกอบการตอบรับคำร้องของคุณแล้ว' : 'สถานประกอบการปฏิเสธคำร้องของคุณ',
              message: accepted
                ? `${companyName} ยืนยันรับคุณเข้าฝึกงานแล้ว`
                : `${companyName} ปฏิเสธคำร้องฝึกงานของคุณ${c ? ` — เหตุผล: ${c}` : ''}`,
              link: '/dashboard',
              requestId: requestRow.id,
            });
          }
        } catch (notifyErr) {
          console.error('[Notification] แจ้งเตือนผลตอบรับสถานประกอบการล้มเหลว:', notifyErr.message);
        }
      }

      // แจ้งเตือนในแอปเมื่ออนุมัติพร้อมแนบหนังสือส่งตัว — ให้นักศึกษาไปดาวน์โหลดเอกสาร
      // (ใช้ startsWith กัน 'ไม่อนุมัติ' ที่มี substring 'อนุมัติ' เหมือนกัน)
      const isApprovedWithLetter =
        updated[0] && dispatchLetter && status &&
        (String(status).startsWith('อนุมัติแล้ว') || status === 'รอออกฝึกงาน' || status === 'ออกฝึกงาน');
      if (isApprovedWithLetter) {
        try {
          const studentUserId = await findUserIdByUsername(updated[0].studentId);
          if (studentUserId) {
            await createNotification({
              userId: studentUserId,
              type: 'request_status',
              title: 'คำร้องได้รับการอนุมัติแล้ว',
              message: `คำร้อง #${updated[0].id} ได้รับการอนุมัติแล้ว กรุณาดาวน์โหลดหนังสือส่งตัวเพื่อนำไปยื่น ณ สถานประกอบการ`,
              link: '/dashboard',
              requestId: updated[0].id,
            });
          }
        } catch (notifyErr) {
          console.error('[Notification] แจ้งเตือนอนุมัติ+หนังสือส่งตัวล้มเหลว:', notifyErr.message);
        }
      }

      // อีเมลแจ้งสถานะ — ส่งเฉพาะเมื่อสถานะเปลี่ยนจริงและเป็นสถานะที่นักศึกษาควรรู้
      // ล้มเหลวได้โดยไม่กระทบการอัปเดตสถานะ
      if (updated[0] && status) {
        const previousStatus = rows[0].status;
        await notifyStudentStatusChange({
          request: updated[0],
          previousStatus,
          newStatus: status,
          comment: c,
        });

        if (String(previousStatus) !== String(status)) {
          try {
            if (status === 'รอผู้ดูแลระบบตรวจสอบ') {
              await notifyAdminsPendingReview(updated[0]);
            }
            if (publicTokenIssued) {
              const accepted = String(req.body.statusCode) === 'COMPANY_ACCEPTED'
                || String(status || '').includes('ตอบรับ');
              await notifyAdminsCompanyResponse(updated[0], { accepted, comment: c });
            }
          } catch (mailErr) {
            console.error('[Mailer] ส่งอีเมลแจ้งแอดมินล้มเหลว:', mailErr.message);
          }
        }
      }

      res.json({ success: true, message: 'อัปเดตสถานะสำเร็จ', data: serializeRequestRow(updated[0]) });
    } catch (error) {
      sendError(res, error);
    }
  }
};

// อาจารย์และแอดมินเท่านั้น — นักศึกษายื่นใหม่ผ่าน PUT /:id
router.patch('/:id/status', authenticate, requireActorRole(...OFFICE_ROLES, 'advisor'), requireVisibleInternship(), updateStatusHandler);

// PATCH /api/requests/:id/internship-period — กำหนดวันฝึกงาน (Admin)
router.patch('/:id/internship-period', authenticate, authorize(...OFFICE_ROLES), async (req, res) => {
  try {
    const { startDate, endDate, internshipTerm, note } = req.body;
    const [rows] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบคำร้อง' });

    let details = {};
    if (rows[0].details) {
      try {
        details = typeof rows[0].details === 'object' ? rows[0].details : JSON.parse(rows[0].details);
      } catch (_) {}
    }

    if (startDate !== undefined) details.startDate = startDate;
    if (endDate !== undefined) details.endDate = endDate;
    if (internshipTerm !== undefined) details.internshipTerm = internshipTerm;
    if (note !== undefined) details.internshipDateNote = note;

    const sDate = startDate || details.startDate || rows[0].internship_start_date || null;
    const eDate = endDate || details.endDate || rows[0].internship_end_date || null;

    await pool.query(
      `UPDATE coop.internships SET updated_at = now(), internship_start_date = $1, internship_end_date = $2, details = $3 WHERE id = $4`,
      [sDate, eDate, JSON.stringify(details), req.params.id]
    );

    const [updated] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'บันทึกกำหนดวันฝึกงานสำเร็จ', data: serializeRequestRow(updated[0]) });
  } catch (error) {
    sendError(res, error);
  }
});

// PATCH /api/requests/:id/appointment หรือ /api/requests/:id/supervision/schedule — กำหนดอาจารย์นิเทศและวันนิเทศ
// เฉพาะ admin หรือประธานสาขาของนักศึกษา (ตรวจใน supervisionService)
const handleSupervisionAppointment = async (req, res) => {
  try {
    const body = req.body?.supervisionAppointment || req.body || {};
    await supervisions.schedule(req.user, [req.params.id], body);
    const [rows] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'บันทึกวันนัดหมายและอาจารย์นิเทศสำเร็จ', data: serializeRequestRow(rows[0]) });
  } catch (error) {
    sendError(res, error);
  }
};

router.patch('/:id/appointment', authenticate, handleSupervisionAppointment);
router.post('/:id/appointment', authenticate, handleSupervisionAppointment);
router.put('/:id/appointment', authenticate, handleSupervisionAppointment);
router.patch('/:id/supervision/schedule', authenticate, handleSupervisionAppointment);
router.post('/:id/supervision/schedule', authenticate, handleSupervisionAppointment);
router.put('/:id/supervision/schedule', authenticate, handleSupervisionAppointment);

// ============ เอกสารการนิเทศ (Supervision Documents) ============
const ACCEPTANCE_DOC_MIME = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' };
const ACCEPTANCE_DOC_DIR = path.join(__dirname, '..', '..', 'uploads', 'acceptance');
const MAX_ACCEPTANCE_DOC_BYTES = 10 * 1024 * 1024; // 10MB

const SUPERVISION_DOC_MIME = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' };
const SUPERVISION_DOC_DIR = path.join(__dirname, '..', '..', 'uploads', 'supervision');
const MAX_SUPERVISION_DOC_BYTES = 10 * 1024 * 1024; // 10MB

const parseDataUrl = (dataUrl) => {
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(dataUrl || '');
  if (!match) return null;
  return { mime: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
};

// เอกสารนิเทศผูกกับนัดนิเทศล่าสุดของคำร้อง
const latestSupervisionId = async (requestId) => {
  const [rows] = await pool.query(
    "SELECT id FROM coop.supervisions WHERE internship_id = $1 AND status <> 'cancelled' ORDER BY supervision_date DESC, id DESC LIMIT 1",
    [requestId]
  );
  return rows[0]?.id || null;
};

// POST /api/requests/:id/supervision-documents - แนบเอกสารนิเทศ (PDF/PNG/JPG ≤10MB)
router.post('/:id/supervision-documents', authenticate, requireVisibleInternship(), async (req, res) => {
  try {
    if (!['admin', 'advisor'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'เฉพาะอาจารย์หรือผู้ดูแลระบบเท่านั้น' });
    }
    const { document_name, document_type, data_url } = req.body || {};
    if (!data_url || !document_name) {
      return res.status(400).json({ success: false, message: 'กรุณาแนบไฟล์เอกสารนิเทศ' });
    }
    const parsed = parseDataUrl(data_url);
    const ext = parsed ? SUPERVISION_DOC_MIME[parsed.mime] : null;
    if (!parsed || !ext) {
      return res.status(400).json({ success: false, message: 'รองรับเฉพาะไฟล์ PDF, PNG, JPG เท่านั้น' });
    }
    if (parsed.buffer.length > MAX_SUPERVISION_DOC_BYTES) {
      return res.status(400).json({ success: false, message: 'ไฟล์ต้องมีขนาดไม่เกิน 10MB' });
    }

    const supervisionId = await latestSupervisionId(req.params.id);
    if (!supervisionId) return res.status(409).json({ success: false, message: 'กรุณากำหนดวันนิเทศก่อนแนบเอกสาร' });

    const filename = `req${req.params.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const origName = String(document_name).slice(0, 255);
    const stored = await storeObjectWithFallback({
      visibility: 'private',
      folder: 'supervision',
      originalFilename: origName,
      contentType: parsed.mime,
      buffer: parsed.buffer,
      localDir: SUPERVISION_DOC_DIR,
      localFilename: filename,
      legacyUrlPrefix: '/uploads/supervision',
    });

    const doc = {
      id: crypto.randomBytes(8).toString('hex'),
      name: origName,
      type: String(document_type || 'เอกสารนิเทศ').slice(0, 50),
      url: stored.url,
      object_key: stored.object_key,
      storage_provider: stored.storage_provider,
      size: stored.file_size,
      mime: stored.mime_type,
      uploadedBy: req.user.name,
      uploadedAt: new Date().toISOString()
    };
    await pool.query(
      `INSERT INTO coop.supervision_documents (id, supervision_id, name, type, url, mime, size, uploaded_by_account_id, uploaded_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [doc.id, supervisionId, doc.name, doc.type, doc.url, doc.mime, doc.size, req.user.id, doc.uploadedAt]
    );

    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    console.error('Supervision doc upload error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// DELETE /api/requests/:id/supervision-documents/:docId - ลบเอกสารนิเทศ
router.delete('/:id/supervision-documents/:docId', authenticate, requireVisibleInternship(), async (req, res) => {
  try {
    if (!['admin', 'advisor'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'เฉพาะอาจารย์หรือผู้ดูแลระบบเท่านั้น' });
    }
    const [[doc]] = await pool.query(
      'SELECT d.id, d.url FROM coop.supervision_documents d JOIN coop.supervisions v ON v.id = d.supervision_id WHERE d.id = $1 AND v.internship_id = $2',
      [req.params.docId, req.params.id]
    );
    if (!doc) return res.status(404).json({ success: false, message: 'ไม่พบเอกสาร' });

    // ลบไฟล์เฉพาะที่อยู่ใต้ /uploads/supervision/ เท่านั้น (กัน path traversal)
    if (doc.url && doc.url.startsWith('/uploads/supervision/')) {
      const filePath = path.join(SUPERVISION_DOC_DIR, path.basename(doc.url));
      await fs.promises.unlink(filePath).catch(() => {});
    }
    await pool.query('DELETE FROM coop.supervision_documents WHERE id = $1', [doc.id]);

    res.json({ success: true });
  } catch (error) {
    console.error('Supervision doc delete error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// PUT /api/requests/:id — นักศึกษาเจ้าของคำร้อง (จำกัดฟิลด์และสถานะ), อาจารย์, แอดมิน
router.put('/:id', authenticate, requireActor, requireVisibleInternship(), async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ success: false, message: 'ไม่พบคำร้อง' });

    let input = req.body || {};
    if (isStudentRole(req.actor.role)) {
      if (!req.actor.owns(rows[0].studentId)) {
        return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์แก้ไขคำร้องของผู้อื่น' });
      }
      const { error, body } = sanitizeStudentUpdate(input, rows[0]);
      if (error) return res.status(403).json({ success: false, message: error });
      input = body;
    } else if (!isOffice(req.actor)) {
      const denied = ADVISOR_FORBIDDEN_KEYS.filter((key) => input[key] !== undefined);
      const message = denied.length > 0
        ? `อาจารย์ที่ปรึกษาไม่มีสิทธิ์แก้ไข ${denied.join(', ')}`
        : input.status !== undefined && input.status !== rows[0].status && advisorStatusError(rows[0].status, input.status);
      if (message) return res.status(403).json({ success: false, message });
    }

    const {
      studentId, studentName, department, company, position, status,
      details, dispatchLetter, internship_start_date, internship_end_date,
      evaluator_email, evaluatorEmail, company_email, companyEmail
    } = input;

    const updates = [];
    const params = [];

    if (studentId !== undefined) await assertStudentVisible(req.user, studentId);
    if (studentId !== undefined) { updates.push('student_id = ?'); params.push(await studentUuid(pool, studentId)); }
    if (studentName !== undefined) { updates.push('student_name = ?'); params.push(studentName); }
    if (department !== undefined) { updates.push('department_name = ?'); params.push(department); }
    if (company !== undefined) { updates.push('company_name = ?'); params.push(company); }
    if (position !== undefined) { updates.push('position = ?'); params.push(position); }
    if (status !== undefined) { updates.push('status = ?'); params.push(status); }
    if (internship_start_date !== undefined) { updates.push('internship_start_date = ?'); params.push(internship_start_date || null); }
    if (internship_end_date !== undefined) { updates.push('internship_end_date = ?'); params.push(internship_end_date || null); }

    // อีเมลสถานประกอบการ
    const targetCompEmail = company_email !== undefined ? company_email : companyEmail;
    if (targetCompEmail !== undefined) {
      const cleanCompEmail = targetCompEmail ? String(targetCompEmail).trim() : null;
      updates.push('company_email = ?');
      params.push(cleanCompEmail);
    }

    // อีเมลผู้ประเมิน — เฉพาะ admin (สำนักงานคณบดี) เท่านั้นที่เขียนได้
    // ตรวจการมีคีย์แยกจากค่า เพื่อให้ส่งค่าว่างมาเพื่อล้างอีเมลได้
    const hasEvalEmail = evaluator_email !== undefined || evaluatorEmail !== undefined;
    const targetEmail = evaluator_email !== undefined ? evaluator_email : evaluatorEmail;
    if (hasEvalEmail && !isOffice(req.actor)) {
      return res.status(403).json({ success: false, message: 'เฉพาะเจ้าหน้าที่สำนักงานคณบดี (Admin) เท่านั้นที่แก้ไขอีเมลผู้ประเมินได้' });
    }
    if (hasEvalEmail) {
      updates.push('evaluator_email = ?');
      params.push(targetEmail || null);
    }

    if (details !== undefined) {
      let detailsObj = {};
      if (typeof details === 'object' && details !== null) {
        detailsObj = { ...details };
      } else if (typeof details === 'string') {
        try { detailsObj = JSON.parse(details) || {}; } catch (_) { detailsObj = {}; }
      }

      if (targetCompEmail !== undefined) {
        const cleanCompEmail = targetCompEmail ? String(targetCompEmail).trim() : null;
        detailsObj.companyEmail = cleanCompEmail;
        if (cleanCompEmail) detailsObj.contactEmail = cleanCompEmail;
      }

      detailsObj = restoreDetailKeys(detailsObj, parseDetails(rows[0].details), [...TOKEN_DETAIL_KEYS, ...(isOffice(req.actor) ? [] : STAFF_DETAIL_KEYS)]);

      if (hasEvalEmail) {
        detailsObj.evaluatorEmail = targetEmail || null;
      } else {
        // ผู้ที่แก้ไม่ได้ (เช่น นักศึกษา) ต้องไม่ลบอีเมลเดิมทิ้งผ่านการแก้ details
        let existingDetails = {};
        if (typeof rows[0].details === 'string') {
          try { existingDetails = JSON.parse(rows[0].details || '{}') || {}; } catch (_) {}
        } else if (rows[0].details && typeof rows[0].details === 'object') {
          existingDetails = rows[0].details;
        }
        const preserved = rows[0].evaluator_email || existingDetails.evaluatorEmail;
        if (preserved) detailsObj.evaluatorEmail = preserved;
      }

      updates.push('details = ?');
      params.push(JSON.stringify(detailsObj));
    }
    if (dispatchLetter !== undefined) {
      updates.push('dispatch_letter = ?');
      params.push(toJson(dispatchLetter));
    }

    if (updates.length > 0) {
      params.push(req.params.id);
      await pool.query(numbered(`UPDATE coop.internships SET updated_at = now(), ${updates.join(', ')} WHERE id = ?`), params);
    }

    const [updated] = await pool.query(`SELECT * FROM ${REQUESTS} requests WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'แก้ไขคำร้องสำเร็จ', data: serializeRequestRow(updated[0]) });
  } catch (error) {
    sendError(res, error);
  }
});

// DELETE /api/requests/:id (Admin)
router.delete('/:id', authenticate, requireActorRole('admin'), async (req, res) => {
  try {
    await pool.transaction((db) => deleteInternships(db, [Number(req.params.id)]));
    res.json({ success: true, message: 'ลบคำร้องสำเร็จ' });
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;
// ใช้ร่วมกับ publicRequestRoutes — public mount ต้องผ่าน token gate เสมอ
module.exports.publicInternals = {
  handleGetSingleRequest,
  updateStatusHandler,
  isCompanyResponseTokenUsable,
};
