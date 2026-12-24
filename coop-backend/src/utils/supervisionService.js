const { randomUUID } = require('node:crypto');
const pool = require('../config/db');
const { COOP_USERS } = require('../config/sources');
const { createNotification, findUserIdByUsername } = require('./notificationService');

/**
 * การนิเทศ (coop.supervisions) — หนึ่งแถวต่อนักศึกษาหนึ่งคนต่อหนึ่งครั้ง
 * - ชั่วโมง = เวลาสิ้นสุด - เวลาเริ่ม (trigger ในฐานข้อมูลคำนวณให้) หรือกำหนดเองได้
 * - นิเทศหลายคนพร้อมกันผูกด้วย visit_group_id และนับเวลาจริงครั้งเดียว (view coop.v_advisor_supervision_hours)
 * - สถานะ 'approved' ใน API คือ 'confirmed' ในฐานข้อมูล: เฉพาะที่ยืนยันแล้วจึงไหลเข้าการประเมินอาจารย์ใน lasc-erp
 */
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const VISITS = `(SELECT v.id, v.internship_id AS "requestId", s.student_code AS "studentId", i.student_name AS "studentName", i.department_name AS department, i.company_name AS company,
    v.supervision_date AS date, to_char(v.start_time, 'HH24:MI') AS "startTime", to_char(v.end_time, 'HH24:MI') AS "endTime", v.hours, v.hours_source AS "hoursSource", v.mode, v.note,
    v.advisor_account_id AS "advisorId", v.advisor_name AS "advisorName", CASE v.status WHEN 'confirmed' THEN 'approved' ELSE v.status END AS status,
    v.confirmed_at AS "confirmedAt", c.name AS "confirmedBy", v.visit_group_id AS "visitGroupId", v.updated_at AS "updatedAt", s.department_id AS organization_id
  FROM coop.supervisions v JOIN coop.internships i ON i.id = v.internship_id JOIN public.students s ON s.id = i.student_id
  LEFT JOIN iam.accounts c ON c.id = v.confirmed_by_account_id)`;

// ผู้มีสิทธิ์กำหนดนัดและยืนยันชั่วโมง: ผู้ดูแลระบบ หรือประธานสาขา (academic:program_chair) ของสาขาที่นักศึกษาสังกัด
const managedOrganizations = async (db, user) => {
  if (user.role === 'admin') return { has: () => true, all: true, list: [] };
  const [rows] = await db.query('SELECT organization_id FROM student_app.program_chairs WHERE account_id = $1', [user.id]);
  const owned = new Set(rows.map((row) => row.organization_id));
  return { has: (organizationId) => owned.has(organizationId), all: false, list: [...owned] };
};

// ห้ามยืนยันชั่วโมงของตนเองทุกบทบาท ต้องเป็นผู้มีสิทธิ์คนอื่น (ฐานข้อมูลมี constraint เดียวกัน)
const assertNotOwn = (user, ...advisorIds) => {
  if (advisorIds.includes(user.id)) throw fail(403, 'ยืนยันหรือแก้ชั่วโมงที่ยืนยันแล้วของตนเองไม่ได้ ต้องให้ผู้ดูแลระบบหรือผู้มีสิทธิ์คนอื่นดำเนินการ');
};

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const has = (body, ...keys) => keys.some((key) => body[key] !== undefined);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

// คืนเฉพาะคอลัมน์ที่ผู้เรียกส่งมา (รองรับชื่อคีย์เดิมของหน้าเว็บ)
const parseVisit = (body = {}) => {
  const visit = {};
  if (has(body, 'date', 'supervision_date')) {
    const date = String(body.date ?? body.supervision_date ?? '').slice(0, 10);
    if (!isDate(date)) throw fail(400, 'โปรดระบุวันที่นิเทศให้ตรงกับวันที่ในเอกสารราชการ/หนังสือนิเทศ');
    visit.supervision_date = date;
  }
  if (has(body, 'startTime', 'endTime')) {
    const [start, end] = [body.startTime, body.endTime].map((value) => (value ? String(value).slice(0, 5) : null));
    if (Boolean(start) !== Boolean(end)) throw fail(400, 'กรุณาระบุเวลาเริ่มและเวลาสิ้นสุดให้ครบทั้งคู่');
    if (start && ![start, end].every((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value))) throw fail(400, 'รูปแบบเวลาไม่ถูกต้อง (ใช้ HH:MM)');
    if (start && end <= start) throw fail(400, 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม');
    visit.start_time = start;
    visit.end_time = end;
  }
  if (has(body, 'hours')) {
    // ค่าว่าง = กลับไปใช้ค่าที่คำนวณจากเวลา
    const hours = body.hours === null || body.hours === '' ? null : Math.round(Number(body.hours) * 100) / 100;
    if (hours !== null && !(hours > 0 && hours <= 24)) throw fail(400, 'จำนวนชั่วโมงต้องมากกว่า 0 และไม่เกิน 24');
    visit.hours = hours;
  }
  if (has(body, 'mode', 'supervision_type')) {
    const mode = text(body.mode ?? body.supervision_type);
    if (mode && !['Online', 'Onsite'].includes(mode)) throw fail(400, 'รูปแบบการนิเทศต้องเป็น Online หรือ Onsite');
    visit.mode = mode;
  }
  if (has(body, 'note')) visit.note = text(body.note);
  const advisorId = text(String(body.advisorId ?? body.advisor_id ?? ''));
  if (advisorId) visit.advisor_account_id = advisorId;
  return visit;
};

const withAdvisor = async (db, visit) => {
  if (!visit.advisor_account_id) return visit;
  const [rows] = await db.query(
    `SELECT a.person_id, btrim(concat_ws(' ', u.first_name, u.last_name)) AS name FROM ${COOP_USERS} u JOIN iam.accounts a ON a.id = u.id
     WHERE u.id = $1 AND u.is_active AND u.role IN ('admin', 'advisor')`,
    [visit.advisor_account_id]
  );
  if (!rows[0]) throw fail(400, 'ไม่พบบัญชีอาจารย์นิเทศที่เลือก');
  return { ...visit, advisor_person_id: rows[0].person_id, advisor_name: rows[0].name };
};

const write = async (db, id, fields) => {
  const columns = Object.keys(fields);
  await db.query(
    `UPDATE coop.supervisions SET updated_at = now()${columns.map((column, index) => `, ${column} = $${index + 2}`).join('')} WHERE id = $1`,
    [id, ...Object.values(fields)]
  );
};

const audit = (db, user, action, visits) => db.query(
  `INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
   SELECT gen_random_uuid(), $1, 'coop', $2, v.id::text, jsonb_build_object('hours', v.hours, 'hoursSource', v.hours_source, 'date', v.supervision_date, 'status', v.status, 'advisorId', v.advisor_account_id)
   FROM coop.supervisions v WHERE v.id = ANY($3)`,
  [user.id, action, visits]
);

const evaluated = async (db, internshipId) => {
  const [rows] = await db.query('SELECT 1 FROM coop.supervision_evaluations WHERE internship_id = $1 LIMIT 1', [internshipId]);
  return rows.length > 0;
};

const assertInPeriod = (internship, date) => {
  const start = internship.internship_start_date || String(internship.details?.startDate || '').slice(0, 10);
  const end = internship.internship_end_date || String(internship.details?.endDate || '').slice(0, 10);
  if (start && date < start) throw fail(400, `วันนิเทศต้องไม่ก่อนวันเริ่มฝึกงาน (${start}) ตามเอกสารราชการ`);
  if (end && date > end) throw fail(400, `วันนิเทศต้องไม่เกินวันสิ้นสุดการฝึกงาน (${end}) ตามเอกสารราชการ`);
};

const loadVisits = async (db, ids) => {
  const [rows] = await db.query(`SELECT * FROM ${VISITS} v WHERE id = ANY($1) ORDER BY "studentId"`, [ids]);
  return rows;
};

// กำหนดนัดนิเทศให้นักศึกษาหนึ่งคนหรือหลายคนพร้อมกัน: นัดที่ยังไม่ยืนยันถูกแก้ไข, นัดที่ยืนยันแล้วถือเป็นคนละครั้ง
const schedule = async (user, internshipIds, body) => {
  const ids = [...new Set((internshipIds || []).map(Number))];
  if (!ids.length || !ids.every((id) => Number.isInteger(id) && id > 0)) throw fail(400, 'กรุณาเลือกคำร้องอย่างน้อย 1 รายการ');
  const visit = parseVisit(body);
  if (!visit.supervision_date) throw fail(400, 'โปรดระบุวันที่นิเทศให้ตรงกับวันที่ในเอกสารราชการ/หนังสือนิเทศ');

  const saved = await pool.transaction(async (db) => {
    const [internships] = await db.query(
      `SELECT i.id, i.internship_start_date, i.internship_end_date, i.details, s.department_id FROM coop.internships i JOIN public.students s ON s.id = i.student_id
       WHERE i.id = ANY($1) ORDER BY i.id FOR UPDATE OF i`,
      [ids]
    );
    if (internships.length !== ids.length) throw fail(404, 'ไม่พบคำร้อง');
    const managed = await managedOrganizations(db, user);
    if (!internships.every((row) => managed.has(row.department_id))) {
      throw fail(403, 'เฉพาะประธานสาขาวิชาเท่านั้นที่มีสิทธิ์กำหนดรายชื่ออาจารย์นิเทศและวันนิเทศก์');
    }
    const fields = await withAdvisor(db, visit);
    const group = ids.length > 1 ? randomUUID() : null;
    const result = [];
    for (const internship of internships) {
      assertInPeriod(internship, fields.supervision_date);
      if (await evaluated(db, internship.id)) throw fail(409, 'คำร้องนี้บันทึกผลการนิเทศแล้ว ไม่สามารถเปลี่ยนนัดหมายหรืออาจารย์นิเทศได้');
      const [[latest]] = await db.query(
        "SELECT id, status, supervision_date, advisor_account_id FROM coop.supervisions WHERE internship_id = $1 AND status <> 'cancelled' ORDER BY supervision_date DESC, id DESC LIMIT 1 FOR UPDATE",
        [internship.id]
      );
      if (latest?.status === 'confirmed' && latest.supervision_date === fields.supervision_date) {
        throw fail(409, 'การนิเทศวันนี้ยืนยันชั่วโมงแล้ว กรุณาแก้ไขจากรายการนิเทศ');
      }
      const row = { ...fields, assigned_by_account_id: user.id, assigned_at: new Date(), ...(group ? { visit_group_id: group } : {}) };
      if (latest?.status === 'scheduled') {
        // ย้ายนัดคนเดียวออกจากกลุ่มเดิม
        const moved = !group && (latest.supervision_date !== fields.supervision_date || (row.advisor_account_id && row.advisor_account_id !== latest.advisor_account_id));
        await write(db, latest.id, { ...row, ...(moved ? { visit_group_id: null } : {}) });
        result.push(latest.id);
        continue;
      }
      if (!row.advisor_account_id) throw fail(400, 'กรุณาเลือกอาจารย์นิเทศ');
      const columns = Object.keys(row);
      const [[created]] = await db.query(
        `INSERT INTO coop.supervisions (internship_id, ${columns.join(', ')}) VALUES ($1, ${columns.map((_, index) => `$${index + 2}`).join(', ')}) RETURNING id`,
        [internship.id, ...Object.values(row)]
      );
      result.push(created.id);
    }
    await db.query('UPDATE coop.internships SET updated_at = now() WHERE id = ANY($1)', [ids]);
    await audit(db, user, 'supervision.scheduled', result);
    return loadVisits(db, result);
  });
  await notifyScheduled(saved);
  return saved;
};

// ล็อกแถวที่จะเปลี่ยน (ทั้งกลุ่มเมื่อ applyToGroup) พร้อมตรวจว่าไม่มีใครแก้ไปก่อน
const lockVisits = async (db, id, { applyToGroup, expectedUpdatedAt }) => {
  const [rows] = await db.query(
    `SELECT v.*, s.department_id, i.internship_start_date, i.internship_end_date, i.details FROM coop.supervisions v
     JOIN coop.internships i ON i.id = v.internship_id JOIN public.students s ON s.id = i.student_id
     WHERE v.id = $1 OR ($2 AND v.status <> 'cancelled' AND v.visit_group_id = (SELECT visit_group_id FROM coop.supervisions WHERE id = $1))
     ORDER BY v.id FOR UPDATE OF v`,
    [id, Boolean(applyToGroup)]
  );
  const target = rows.find((row) => row.id === Number(id));
  if (!target || target.status === 'cancelled') throw fail(404, 'ไม่พบรายการนิเทศ');
  if (expectedUpdatedAt && new Date(expectedUpdatedAt).getTime() !== target.updated_at.getTime()) {
    throw fail(409, 'รายการนี้ถูกแก้ไขโดยผู้อื่นแล้ว กรุณาโหลดข้อมูลใหม่ก่อนบันทึก');
  }
  return rows;
};

// แก้ไขเวลา/ชั่วโมง: อาจารย์ผู้นิเทศแก้ของตนเองได้จนกว่าจะยืนยัน, ผู้มีสิทธิ์ยืนยันแก้ได้เสมอ (บันทึกเป็นผู้ยืนยันคนล่าสุด)
const update = (user, id, body) => pool.transaction(async (db) => {
  const rows = await lockVisits(db, id, body);
  const managed = await managedOrganizations(db, user);
  const visit = await withAdvisor(db, parseVisit(body));
  for (const row of rows) {
    const manager = managed.has(row.department_id);
    if (!manager && row.advisor_account_id !== user.id) throw fail(403, 'แก้ไขได้เฉพาะรายการนิเทศของตนเอง');
    if (!manager && row.status === 'confirmed') throw fail(409, 'รายการนี้ยืนยันชั่วโมงแล้ว ต้องให้ประธานสาขาหรือผู้ดูแลระบบแก้ไข');
    // แก้รายการที่ยืนยันแล้ว = ยืนยันค่าใหม่
    if (row.status === 'confirmed') assertNotOwn(user, row.advisor_account_id, visit.advisor_account_id);
    const moved = (visit.supervision_date && visit.supervision_date !== row.supervision_date)
      || (visit.advisor_account_id && visit.advisor_account_id !== row.advisor_account_id);
    if (moved && !manager) throw fail(403, 'เฉพาะประธานสาขาวิชาเท่านั้นที่เปลี่ยนวันนิเทศหรืออาจารย์นิเทศได้');
    if (moved && await evaluated(db, row.internship_id)) throw fail(409, 'คำร้องนี้บันทึกผลการนิเทศแล้ว ไม่สามารถเปลี่ยนนัดหมายหรืออาจารย์นิเทศได้');
    if (visit.supervision_date) assertInPeriod(row, visit.supervision_date);
    await write(db, row.id, { ...visit, ...(moved && !body.applyToGroup ? { visit_group_id: null } : {}), ...(row.status === 'confirmed' ? { confirmed_by_account_id: user.id, confirmed_at: new Date() } : {}) });
  }
  const ids = rows.map((row) => row.id);
  const [incomplete] = await db.query("SELECT 1 FROM coop.supervisions WHERE id = ANY($1) AND status = 'confirmed' AND hours IS NULL", [ids]);
  if (incomplete.length) throw fail(400, 'รายการที่ยืนยันแล้วต้องมีจำนวนชั่วโมง');
  await audit(db, user, 'supervision.updated', ids);
  return loadVisits(db, ids);
});

const setStatus = (user, id, body) => pool.transaction(async (db) => {
  const status = { approved: 'confirmed', scheduled: 'scheduled', cancelled: 'cancelled' }[body.status];
  if (!status) throw fail(400, 'สถานะต้องเป็น approved, scheduled หรือ cancelled');
  const rows = await lockVisits(db, id, body);
  const managed = await managedOrganizations(db, user);
  if (!rows.every((row) => managed.has(row.department_id))) throw fail(403, 'เฉพาะผู้ดูแลระบบหรือประธานสาขาของนักศึกษาเท่านั้นที่ยืนยันการนิเทศได้');
  if (status === 'confirmed') assertNotOwn(user, ...rows.map((row) => row.advisor_account_id));
  for (const row of rows) {
    if (row.status === status) continue;
    if (status === 'confirmed' && (row.hours === null || !row.advisor_account_id)) throw fail(400, 'ต้องระบุอาจารย์นิเทศและเวลาหรือจำนวนชั่วโมงก่อนยืนยัน');
    if (status === 'cancelled' && await evaluated(db, row.internship_id)) throw fail(409, 'คำร้องนี้บันทึกผลการนิเทศแล้ว ยกเลิกไม่ได้');
    await write(db, row.id, status === 'confirmed'
      ? { status, confirmed_by_account_id: user.id, confirmed_at: new Date() }
      : { status, confirmed_by_account_id: null, confirmed_at: null });
  }
  const ids = rows.map((row) => row.id);
  await audit(db, user, `supervision.${body.status}`, ids);
  return loadVisits(db, ids);
});

// อาจารย์เห็นของตนเอง, ประธานสาขาเห็นของสาขาด้วย, ผู้ดูแลระบบเห็นทั้งหมด
const list = async (user, { status, from, to } = {}) => {
  const managed = await managedOrganizations(pool, user);
  const [rows] = await pool.query(
    `SELECT * FROM ${VISITS} v
     WHERE ($1 OR "advisorId" = $2 OR organization_id = ANY($3)) AND ($4::text IS NULL OR status = $4) AND ($5::date IS NULL OR date >= $5) AND ($6::date IS NULL OR date <= $6)
     ORDER BY date DESC, id DESC LIMIT 1000`,
    [managed.all, user.id, managed.list, text(status), text(from), text(to)]
  );
  return rows.map(({ organization_id: organizationId, ...row }) => ({
    ...row,
    canManage: managed.has(organizationId),
    canConfirm: managed.has(organizationId) && row.advisorId !== user.id,
  }));
};

// ชั่วโมงที่ยืนยันแล้วของอาจารย์ — แหล่งเดียวกับที่ lasc-erp ใช้ประเมิน
const confirmedHours = async (user, { from, to } = {}) => {
  const [[row]] = await pool.query(
    `SELECT coalesce(sum(total_hours), 0) AS hours, coalesce(sum(visit_count), 0) AS visits, coalesce(sum(supervision_count), 0) AS students
     FROM coop.v_advisor_supervision_hours WHERE advisor_account_id = $1 AND ($2::date IS NULL OR supervision_date >= $2) AND ($3::date IS NULL OR supervision_date <= $3)`,
    [user.id, text(from), text(to)]
  );
  return row;
};

const notifyScheduled = async (visits) => {
  for (const visit of visits) {
    const when = `${new Date(visit.date).toLocaleDateString('th-TH', { timeZone: 'UTC' })}${visit.startTime ? ` เวลา ${visit.startTime}-${visit.endTime} น.` : ''} (${visit.mode || '-'})`;
    await createNotification({
      userId: visit.advisorId, type: 'supervision_assigned', title: 'ได้รับมอบหมายนิเทศนักศึกษา',
      message: `คุณได้รับมอบหมายให้นิเทศ ${visit.studentName || visit.studentId} วันที่ ${when}`,
      link: '/advisor-dashboard/supervision', requestId: visit.requestId,
    });
    await createNotification({
      userId: await findUserIdByUsername(visit.studentId), type: 'supervision_assigned', title: 'กำหนดวันนิเทศเรียบร้อยแล้ว',
      message: `อาจารย์${visit.advisorName ? ` ${visit.advisorName} ` : ' '}จะนิเทศคุณวันที่ ${when}`,
      link: '/dashboard', requestId: visit.requestId,
    });
  }
};

module.exports = { schedule, update, setStatus, list, confirmedHours };
