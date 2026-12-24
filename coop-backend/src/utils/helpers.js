const { USERS } = require('../config/sources');

const DEPARTMENT_MAP = {
  1: 'สาขาวิชาวิทยาการคอมพิวเตอร์',
  2: 'สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล',
  3: 'สาขาวิชาสาธารณสุขชุมชน',
  4: 'สาขาวิชาวิทยาศาสตร์การกีฬา',
  5: 'สาขาวิชาเทคโนโลยีการเกษตร',
  6: 'สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร',
  7: 'สาขาวิชาอาชีวอนามัยและความปลอดภัย',
  8: 'สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์',
  9: 'สาขาวิชาวิศวกรรมโลจิสติกส์',
  10: 'สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม',
  11: 'สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ',
  12: 'สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม',
};

const DEPARTMENT_NAME_TO_ID = Object.entries(DEPARTMENT_MAP).reduce((acc, [id, name]) => {
  acc[name] = Number(id);
  return acc;
}, {});

// รหัสย่อสาขาวิชา (ภาษาอังกฤษ) — ใช้แสดงบน Badge โปรไฟล์ผู้ใช้
const DEPARTMENT_SHORT_MAP = {
  1: 'CS',   // วิทยาการคอมพิวเตอร์
  2: 'CT',   // เทคโนโลยีคอมพิวเตอร์และดิจิทัล
  3: 'PH',   // สาธารณสุขชุมชน
  4: 'SS',   // วิทยาศาสตร์การกีฬา
  5: 'AG',   // เทคโนโลยีการเกษตร
  6: 'FT',   // เทคโนโลยีและนวัตกรรมอาหาร
  7: 'OSH',  // อาชีวอนามัยและความปลอดภัย
  8: 'SE',   // วิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์
  9: 'LE',   // วิศวกรรมโลจิสติกส์
  10: 'IE',  // วิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม
  11: 'PD',  // การออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ
  12: 'CA',  // เทคโนโลยีโยธาและสถาปัตยกรรม
};

const normalizeDeptName = (name = '') =>
  String(name || '').replace(/สาขาวิชา/g, '').replace(/\s+/g, '');

const DEPARTMENT_NAME_TO_SHORT = Object.entries(DEPARTMENT_MAP).reduce((acc, [id, name]) => {
  acc[normalizeDeptName(name)] = DEPARTMENT_SHORT_MAP[Number(id)] || '';
  return acc;
}, {});

const toFrontendUser = (row) => {
  if (!row) return null;
  const fullName = (row.firstname && row.lastname)
    ? `${row.firstname} ${row.lastname}`.trim()
    : (row.name || row.username);

  const deptId = row.department_id
    ? Number(row.department_id)
    : (row.department ? (DEPARTMENT_NAME_TO_ID[row.department] || null) : null);

  const deptName = row.department
    ? row.department
    : (deptId && DEPARTMENT_MAP[deptId] ? DEPARTMENT_MAP[deptId] : '');

  const deptIdFromCode = /^DEPT-(\d+)$/i.exec(String(row.department_id || ''));
  const deptShort =
    (deptId && DEPARTMENT_SHORT_MAP[deptId]) ||
    DEPARTMENT_NAME_TO_SHORT[normalizeDeptName(deptName)] ||
    (deptIdFromCode ? DEPARTMENT_SHORT_MAP[Number(deptIdFromCode[1])] : '') ||
    '';

  return {
    id:            String(row.id),
    username:      row.username,
    email:         row.email || '',
    name:          fullName,
    full_name:     fullName,
    role:          row.role,
    studentId:     row.profile_id || row.studentId || (row.role === 'student' ? row.username : ''),
    student_code:  row.profile_id || row.studentId || (row.role === 'student' ? row.username : ''),
    firstname:     row.firstname || '',
    lastname:      row.lastname || '',
    faculty_id:    row.faculty_id || null,
    department_id: deptId,
    department:    deptName,
    major:         deptName,
    major_short:   deptShort,
    address:       row.address || row.profile_address || '',
    phone:         row.phone || '',
    avatar:        row.avatar || null,
    isActive:      row.isActive,
    is_active:     row.isActive,
    // ประธานสาขาตามสิทธิ์ academic:program_chair / ตำแหน่ง branch_chair ใน lasc-erp
    isDepartmentHead: Boolean(row.isDepartmentHead),
    headOfDepartment: row.headOfDepartment || null,
    createdAt:     row.createdAt,
    // นักศึกษา: เวลาของทะเบียนกลาง ส่งกลับเป็น expectedUpdatedAt ตอนบันทึก
    updatedAt:     row.student_updated_at || row.updatedAt,
  };
};

// ผู้ใช้จากบัญชีกลางของ lasc-erp ต่อท้ายด้วย WHERE/ORDER ได้เลย (alias u)
const USER_SELECT_SQL = `SELECT u.* FROM ${USERS} u`;

const requireNumericId = (req, res, next, id) =>
  (/^\d{1,9}$/.test(id) ? next() : res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' }));

const numericIds = (list) => (Array.isArray(list) ? list : []).map(Number).filter((id) => Number.isInteger(id) && id > 0);

// รหัสนักศึกษา → public.students.id (ตัวจริงของทะเบียนกลาง); ไม่พบ = 400 พร้อมข้อความ ไม่สร้างนักศึกษาใหม่เอง
const studentUuid = async (db, code) => {
  const [rows] = await db.query('SELECT id FROM public.students WHERE student_code = $1', [String(code ?? '').trim()]);
  if (!rows[0]) throw Object.assign(new Error('ไม่พบรหัสนักศึกษานี้ในทะเบียนนักศึกษากลาง'), { statusCode: 400 });
  return rows[0].id;
};

// ข้อผิดพลาดที่ผู้ใช้แก้ได้ต้องไม่กลายเป็น 500: LS* = student_app.update_student, 23* / 22* = ข้อมูลไม่ผ่านเงื่อนไขของฐานข้อมูล
const DATABASE_ERRORS = {
  LS404: [404, 'ไม่พบนักศึกษาในทะเบียนกลาง'],
  LS409: [409, 'ข้อมูลนักศึกษาถูกแก้ไขจากระบบอื่นแล้ว กรุณาโหลดข้อมูลใหม่ก่อนบันทึก'],
  LS400: [400, 'มีข้อมูลที่แก้ไขจากระบบนี้ไม่ได้'],
  23505: [409, 'ข้อมูลนี้มีอยู่แล้ว'],
  23503: [409, 'ข้อมูลนี้ถูกใช้งานอยู่ จึงแก้ไขหรือลบไม่ได้'],
  23514: [400, 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบวันที่และตัวเลือกอีกครั้ง'],
  '22P02': [400, 'รูปแบบข้อมูลไม่ถูกต้อง'],
  22007: [400, 'รูปแบบวันที่ไม่ถูกต้อง'],
  22008: [400, 'รูปแบบวันที่ไม่ถูกต้อง'],
};

const sendError = (res, error) => {
  const [status, message] = DATABASE_ERRORS[error.code] || [error.statusCode || error.httpStatus || 500, error.message];
  if (status >= 500) console.error('[API]', error);
  return res.status(status).json({ success: false, message });
};

// แก้ทะเบียนนักศึกษากลางผ่านฟังก์ชันเดียวกับ profile และ lasc-erp: ค่าว่างไม่ทับของเดิม, แก้จากข้อมูลเก่าได้ 409
const updateStudent = async (db, { studentId, patch, expectedUpdatedAt = null, actorId }) => {
  const [[row]] = await db.query('SELECT student_app.update_student($1, $2, $3, $4) AS updated_at', [studentId, JSON.stringify(patch), expectedUpdatedAt || null, actorId]);
  return row.updated_at;
};

// ค่าในคอลัมน์ jsonb: object หรือข้อความ JSON เก็บตามเดิม ข้อความอื่นเก็บเป็น string
const toJson = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return JSON.stringify(value);
  try { JSON.parse(value); return value; } catch (_) { return JSON.stringify(value); }
};

const parseRequestRow = (row) => {
  if (!row) return null;
  const parsed = { ...row };
  if (typeof parsed.details === 'string') {
    try { parsed.details = JSON.parse(parsed.details); } catch (_) {}
  }
  if (typeof parsed.dispatchLetter === 'string') {
    try { parsed.dispatchLetter = JSON.parse(parsed.dispatchLetter); } catch (_) {}
  }
  if (typeof parsed.supervisionAppointment === 'string') {
    try { parsed.supervisionAppointment = JSON.parse(parsed.supervisionAppointment); } catch (_) {}
  }
  if (typeof parsed.supervisionReport === 'string') {
    try { parsed.supervisionReport = JSON.parse(parsed.supervisionReport); } catch (_) {}
  }
  if (parsed.details && typeof parsed.details === 'object') {
    // Sync ทางเดียว: คอลัมน์ทางการ → details (เพื่อแสดงผล)
    // ห้าม sync กลับ details→คอลัมน์ — details.startDate คือวันที่นักศึกษาเสนอ
    // ถ้าดันเข้า internship_start_date ใน response จะทำให้ frontend เข้าใจผิดว่าเป็นวันทางการ
    if (parsed.internship_start_date && !parsed.details.startDate) {
      parsed.details.startDate = parsed.internship_start_date;
    }
    if (parsed.internship_end_date && !parsed.details.endDate) {
      parsed.details.endDate = parsed.internship_end_date;
    }
    // อีเมลผู้ประเมิน: sync ระหว่างคอลัมน์จริงกับค่าเดิมที่เคยฝังอยู่ใน details JSON
    if (parsed.evaluator_email && !parsed.details.evaluatorEmail) {
      parsed.details.evaluatorEmail = parsed.evaluator_email;
    }
    if (!parsed.evaluator_email && (parsed.details.evaluatorEmail || parsed.details.contactEmail)) {
      parsed.evaluator_email = parsed.details.evaluatorEmail || parsed.details.contactEmail;
    }

    // อีเมลสถานประกอบการ: sync ระหว่างคอลัมน์จริงกับค่าเดิมที่เคยฝังอยู่ใน details JSON
    if (parsed.company_email && !parsed.details.companyEmail) {
      parsed.details.companyEmail = parsed.company_email;
    }
    if (!parsed.company_email && (parsed.details.companyEmail || parsed.details.contactEmail)) {
      parsed.company_email = parsed.details.companyEmail || parsed.details.contactEmail;
    }
  } else if (parsed.details === null || parsed.details === undefined) {
    // ไม่มี details เลย — ใส่โครงขั้นต่ำให้ frontend อ่าน evaluatorEmail / companyEmail ได้
    // (ถ้า details เป็น string ที่ parse ไม่ผ่าน จะปล่อยไว้ตามเดิม ไม่ทับข้อมูลดิบทิ้ง)
    parsed.details = {
      evaluatorEmail: parsed.evaluator_email || null,
      companyEmail: parsed.company_email || null
    };
  }
  return parsed;
};

const DEPARTMENT_KEYWORDS = {
  'สาขาวิชาวิทยาการคอมพิวเตอร์': ['คอมพิวเตอร์', 'ซอฟต์แวร์', 'โปรแกรมเมอร์', 'developer', 'software', 'programmer', 'web', 'เว็บ', 'it', 'ไอที', 'ระบบ', 'network', 'เน็ตเวิร์ก', 'เทคโนโลยี', 'database', 'frontend', 'backend', 'fullstack'],
  'สาขาวิชาเทคโนโลยีคอมพิวเตอร์และดิจิทัล': ['คอมพิวเตอร์', 'ดิจิทัล', 'ไอที', 'it', 'network', 'ฮาร์ดแวร์', 'ซ่อมบำรุง', 'สารสนเทศ', 'digital', 'graphic', 'กราฟิก'],
  'สาขาวิชาวิศวกรรมซอฟต์แวร์และปัญญาประดิษฐ์': ['วิศวกรรมซอฟต์แวร์', 'ปัญญาประดิษฐ์', 'ai', 'machine learning', 'software engineer', 'data', 'developer', 'โมบายแอป', 'mobile app'],
  'สาขาวิชาสาธารณสุขชุมชน': ['สาธารณสุข', 'รพ.', 'โรงพยาบาล', 'อนามัย', 'รพ.สต.', 'สุขภาพ', 'คลินิก', 'แพทย์', 'health', 'clinic'],
  'สาขาวิชาอาชีวอนามัยและความปลอดภัย': ['อาชีวอนามัย', 'ความปลอดภัย', 'จป', 'safety', 'สิ่งแวดล้อม', 'hse', 'osh', 'ตรวจความปลอดภัย'],
  'สาขาวิชาวิทยาศาสตร์การกีฬา': ['กีฬา', 'ฟิตเนส', 'การออกกำลังกาย', 'sport', 'fitness', 'gym', 'ยิม', 'เทรนเนอร์', 'กายภาพ'],
  'สาขาวิชาเทคโนโลยีการเกษตร': ['เกษตร', 'ฟาร์ม', 'พืช', 'สัตว์', 'เพาะปลูก', 'agri', 'farm', 'การเกษตร', 'ปศุสัตว์'],
  'สาขาวิชาเทคโนโลยีและนวัตกรรมอาหาร': ['อาหาร', 'เบเกอรี่', 'แปรรูปอาหาร', 'food', 'beverage', 'เครื่องดื่ม', 'โภชนาการ', 'ครัว', 'kitchen'],
  'สาขาวิชาวิศวกรรมโลจิสติกส์': ['โลจิสติกส์', 'คลังสินค้า', 'ขนส่ง', 'logistics', 'supply chain', 'warehouse', 'transport', 'ส่งออก', 'กระจายสินค้า'],
  'สาขาวิชาวิศวกรรมการจัดการอุตสาหกรรมและสิ่งแวดล้อม': ['อุตสาหกรรม', 'โรงงาน', 'การผลิต', 'คิวซี', 'qc', 'qa', 'industrial', 'factory', 'production', 'ควบคุมคุณภาพ'],
  'สาขาวิชาการออกแบบผลิตภัณฑ์และนวัตกรรมวัสดุ': ['ออกแบบ', 'ดีไซน์', 'บรรจุภัณฑ์', 'ผลิตภัณฑ์', 'product design', 'graphic design', 'ux', 'ui', 'creative'],
  'สาขาวิชาเทคโนโลยีโยธาและสถาปัตยกรรม': ['โยธา', 'สถาปัตยกรรม', 'ก่อสร้าง', 'สำรวจ', 'แบบแปลน', 'civil', 'architecture', 'construction', 'ช่างโยธา', 'ผังเมือง'],
};

const inferDepartments = (text = '') => {
  const t = String(text || '').toLowerCase();
  const matched = [];
  for (const [dept, keywords] of Object.entries(DEPARTMENT_KEYWORDS)) {
    if (keywords.some(k => t.includes(k.toLowerCase()))) {
      matched.push(dept);
    }
  }
  return matched;
};

const normalizeCompanyName = (value = '') =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const addCompanyEntry = (map, entry) => {
  const key = normalizeCompanyName(entry.name);
  if (!key) return;

  const extractDepts = (item) => {
    let list = [];
    if (Array.isArray(item.departments)) {
      list = list.concat(item.departments);
    } else if (typeof item.departments === 'string' && item.departments.trim()) {
      try {
        const parsed = JSON.parse(item.departments);
        if (Array.isArray(parsed)) list = list.concat(parsed);
        else list.push(item.departments);
      } catch (_) {
        list = list.concat(item.departments.split(',').map(s => s.trim()));
      }
    }
    if (item.department && typeof item.department === 'string') {
      list = list.concat(item.department.split(',').map(s => s.trim()));
    }
    if (list.length === 0) {
      const combinedText = `${item.name || ''} ${item.businessType || ''} ${item.positions || ''}`;
      const inferred = inferDepartments(combinedText);
      if (inferred.length > 0) list = list.concat(inferred);
    }
    return Array.from(new Set(list.filter(Boolean)));
  };

  const incomingDepts = extractDepts(entry);

  if (map.has(key)) {
    const existing = map.get(key);
    if (
      (!existing.businessType || existing.businessType === 'ไม่ระบุประเภทธุรกิจ') &&
      entry.businessType
    ) {
      existing.businessType = entry.businessType;
    }
    if (!existing.address && entry.address) existing.address = entry.address;
    if (!existing.contactPerson && entry.contactPerson) existing.contactPerson = entry.contactPerson;
    if (!existing.contactPosition && entry.contactPosition) existing.contactPosition = entry.contactPosition;
    if (!existing.phone && entry.phone) existing.phone = entry.phone;
    if (!existing.email && entry.email) existing.email = entry.email;
    if (!existing.contactPhone && entry.contactPhone) existing.contactPhone = entry.contactPhone;
    if (!existing.contactEmail && entry.contactEmail) existing.contactEmail = entry.contactEmail;
    if (!existing.source && entry.source) existing.source = entry.source;
    if (entry.imageUrl) existing.imageUrl = entry.imageUrl;

    const merged = new Set([...(existing.departments || []), ...incomingDepts]);
    existing.departments = Array.from(merged);
    existing.department = existing.departments.join(', ');
    return;
  }

  entry.departments = incomingDepts;
  entry.department = incomingDepts.join(', ');

  map.set(key, { ...entry });
};

module.exports = {
  DEPARTMENT_MAP,
  DEPARTMENT_NAME_TO_ID,
  DEPARTMENT_SHORT_MAP,
  DEPARTMENT_NAME_TO_SHORT,
  DEPARTMENT_KEYWORDS,
  inferDepartments,
  toFrontendUser,
  USER_SELECT_SQL,
  requireNumericId,
  numericIds,
  studentUuid,
  sendError,
  updateStudent,
  toJson,
  parseRequestRow,
  normalizeCompanyName,
  addCompanyEntry,
};
