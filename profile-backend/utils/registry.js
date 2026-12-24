const { randomUUID } = require('node:crypto');

/**
 * การเขียนทะเบียนนักศึกษากลาง (public.students) ของระบบ profile ทั้งหมดอยู่ที่นี่
 * ใช้ฟังก์ชัน student_app.update_student เดียวกับ coop และ lasc-erp:
 * ค่าว่างไม่ทับของเดิม และแก้จากข้อมูลเก่า (expectedUpdatedAt ไม่ตรง) ได้ 409
 */
const FIELD = {
  first_name: 'first_name_th',
  firstname: 'first_name_th',
  last_name: 'last_name_th',
  lastname: 'last_name_th',
  student_status: 'status',
};
const COLUMNS = new Set(['prefix', 'first_name_th', 'last_name_th', 'first_name_en', 'last_name_en', 'phone', 'address', 'birth_date', 'avatar_url', 'bio',
  'linkedin_url', 'github_url', 'portfolio_url', 'graduation_year', 'graduation_batch', 'graduation_date', 'status', 'department_id', 'entry_year']);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// 'active' เป็นคำของหน้าเว็บ profile ส่วนทะเบียนกลางใช้คำเดียวกับ มคอ.5 คือ 'studying'
const toRegistryStatus = (status) => (String(status).toLowerCase() === 'active' ? 'studying' : String(status).toLowerCase());

const toDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, 'รูปแบบวันที่ไม่ถูกต้อง');
  return date.toISOString().slice(0, 10);
};

const toPatch = (fields) => {
  const patch = {};
  for (const [key, value] of Object.entries(fields)) {
    const column = FIELD[key] || key;
    if (value === undefined || value === null || value === '' || !COLUMNS.has(column)) continue;
    if (column === 'status') patch.status = toRegistryStatus(value);
    else if (column === 'graduation_date' || column === 'birth_date') patch[column] = toDate(value);
    else if (column === 'graduation_year' || column === 'entry_year') {
      const year = Number(value);
      if (!Number.isInteger(year)) throw new HttpError(400, 'ปี พ.ศ. ไม่ถูกต้อง');
      patch[column] = year;
    } else patch[column] = value;
  }
  return patch;
};

/** แก้ข้อมูลนักศึกษา: `department_id` ต้องเป็น uuid ของหน่วยงาน, `clear` คือชื่อคอลัมน์ที่ตั้งใจล้างค่า */
const updateStudent = async (db, { studentId, fields, clear = [], expectedUpdatedAt = null, actorId }) => {
  const expected = expectedUpdatedAt ? new Date(expectedUpdatedAt) : null;
  if (expected && Number.isNaN(expected.getTime())) throw new HttpError(400, 'expected_updated_at ไม่ถูกต้อง');
  const [row] = await db.$queryRaw`SELECT student_app.update_student(${studentId}::uuid, ${JSON.stringify(toPatch(fields))}::jsonb, ${expected}::timestamptz, ${actorId}, ${clear}::text[]) AS updated_at`;
  return row.updated_at;
};

const audit = (db, actorId, action, studentId, details) => db.$executeRaw`
  INSERT INTO audit.events (id, actor_account_id, module, action, resource_id, provenance)
  VALUES (gen_random_uuid(), ${actorId}, 'core', ${action}, ${studentId}, ${JSON.stringify(details)}::jsonb)`;

/**
 * ลงทะเบียนนักศึกษา ถ้ารหัสอยู่ในทะเบียนกลางแล้ว (เช่น มาจากหมู่เรียนใน lasc-erp) และยังไม่มีบัญชี จะเปิดบัญชีบนรายการเดิมเมื่อชื่อ-นามสกุลตรงกัน
 * ชื่อไม่ตรง = อาจเป็นคนละคน จึงตอบ 409 ให้เจ้าหน้าที่ตรวจ ไม่เดาให้
 * บุคคล + บัญชี (ไม่มีรหัสผ่าน เข้าระบบผ่านช่องทางของ lasc-erp) + ทะเบียนกลาง */
const registerStudent = async (db, { code, email, fields, actorId }) => {
  const patch = toPatch(fields);
  const username = code.toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(username)) throw new HttpError(400, 'รหัสนักศึกษาไม่ถูกต้อง');
  const name = [patch.first_name_th, patch.last_name_th].filter(Boolean).join(' ').trim();
  const [listed] = await db.$queryRaw`
    SELECT id, student_code, account_id, person_id, student_app.bare_name(first_name_th || coalesce(last_name_th, '')) = student_app.bare_name(${name}) AS same_name
    FROM public.students WHERE lower(student_code) = ${username} FOR UPDATE`;
  if (listed?.account_id) throw new HttpError(400, 'รหัสนักศึกษานี้มีอยู่แล้ว');
  if (listed && !listed.same_name) throw new HttpError(409, 'รหัสนักศึกษานี้อยู่ในทะเบียนกลางด้วยชื่ออื่น กรุณาตรวจสอบรหัสและชื่อก่อนเปิดบัญชี');
  const [taken] = await db.$queryRaw`
    SELECT EXISTS (SELECT 1 FROM iam.accounts WHERE username = ${username} OR lower(email) = ${email.toLowerCase()}) AS account`;
  if (taken.account) throw new HttpError(409, 'ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้งานแล้ว');

  const ids = { student: listed?.id || randomUUID(), person: listed?.person_id || randomUUID(), account: randomUUID() };
  const entryYear = /^\d{10}$/.test(code) ? 2500 + Number(code.slice(0, 2)) : null;
  if (!listed?.person_id) await db.$executeRaw`INSERT INTO core.persons (id, thai_name, source_system, source_reference) VALUES (${ids.person}::uuid, ${name}, 'lasc_students', ${code})`;
  await db.$executeRaw`INSERT INTO iam.accounts (id, name, email, username, display_username, person_id, active) VALUES (${ids.account}, ${name}, ${email.toLowerCase()}, ${username}, ${code}, ${ids.person}::uuid, true)`;
  if (listed) await db.$executeRaw`UPDATE public.students SET account_id = ${ids.account}, person_id = ${ids.person}::uuid, updated_at = greatest(clock_timestamp(), updated_at + interval '1 millisecond') WHERE id = ${ids.student}::uuid`;
  else await db.$executeRaw`INSERT INTO public.students (id, student_code, account_id, person_id, first_name_th, entry_year) VALUES (${ids.student}::uuid, ${code}, ${ids.account}, ${ids.person}::uuid, ${patch.first_name_th}, ${entryYear}::smallint)`;
  await updateStudent(db, { studentId: ids.student, fields, actorId });
  await db.$executeRaw`SELECT student_app.link_cohort_students(${code})`;
  await audit(db, actorId, listed ? 'student.account_opened' : 'student.registered', ids.student, { source: 'profile' });
  return ids.student;
};

/** แอดมินเปิด/ปิดบัญชีหรือแก้อีเมลของนักศึกษา; บัญชีที่เป็นเจ้าหน้าที่ด้วยต้องจัดการใน lasc-erp */
const updateStudentAccount = async (db, { studentId, email, active, actorId }) => {
  const user = await db.user.findFirst({ where: { student_id: studentId } });
  if (!user) return null;
  const changes = {
    ...(email && email.toLowerCase() !== (user.email || '').toLowerCase() ? { email: email.toLowerCase() } : {}),
    ...(active !== undefined && active !== user.isActive ? { active } : {}),
  };
  if (!Object.keys(changes).length) return user;
  if (!['student', 'alumni'].includes(user.role)) throw new HttpError(403, 'บัญชีนี้เป็นของเจ้าหน้าที่ กรุณาจัดการในระบบ LASC ERP');
  if (changes.email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(changes.email)) throw new HttpError(400, 'รูปแบบอีเมลไม่ถูกต้อง');
    const [owner] = await db.$queryRaw`SELECT 1 AS found FROM iam.accounts WHERE lower(email) = ${changes.email} AND id <> ${user.id}`;
    if (owner) throw new HttpError(409, 'อีเมลนี้ถูกใช้งานแล้ว');
    await db.$executeRaw`UPDATE iam.accounts SET email = ${changes.email}, email_verified = false, updated_at = now() WHERE id = ${user.id}`;
  }
  if (changes.active !== undefined) {
    await db.$executeRaw`UPDATE iam.accounts SET active = ${changes.active}, updated_at = now() WHERE id = ${user.id}`;
    if (!changes.active) await db.$executeRaw`DELETE FROM iam.sessions WHERE user_id = ${user.id}`;
  }
  await audit(db, actorId, 'student.account_updated', studentId, { fields: Object.keys(changes) });
  return { ...user, email: changes.email || user.email, isActive: changes.active ?? user.isActive };
};

const DATABASE_ERRORS = {
  LS404: [404, 'ไม่พบนักศึกษาในทะเบียนกลาง'],
  LS409: [409, 'ข้อมูลนักศึกษาถูกแก้ไขจากระบบอื่นแล้ว กรุณาโหลดข้อมูลใหม่ก่อนบันทึก'],
  LS400: [400, 'มีข้อมูลที่แก้ไขจากระบบนี้ไม่ได้'],
  23505: [409, 'ข้อมูลนี้มีอยู่แล้ว'],
  23503: [409, 'ข้อมูลนี้ถูกใช้งานอยู่ จึงแก้ไขหรือลบไม่ได้'],
  23514: [400, 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'],
  '22P02': [400, 'รูปแบบข้อมูลไม่ถูกต้อง'],
  22007: [400, 'รูปแบบวันที่ไม่ถูกต้อง'],
  22008: [400, 'รูปแบบวันที่ไม่ถูกต้อง'],
  P2002: [409, 'ข้อมูลนี้มีอยู่แล้ว'],
  P2003: [409, 'ข้อมูลนี้ถูกใช้งานอยู่ จึงแก้ไขหรือลบไม่ได้'],
  P2025: [404, 'ไม่พบข้อมูล'],
};

/** ข้อผิดพลาดที่ผู้ใช้แก้ได้ต้องไม่กลายเป็น 500 และข้อความภายในฐานข้อมูลต้องไม่หลุดไปถึงหน้าเว็บ */
const sendError = (res, error, message = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง') => {
  if (error instanceof HttpError) return res.status(error.status).json({ success: false, message: error.message });
  const code = error.code === 'P2010' ? error.meta?.code : error.code || /code: "(\w{5})"/.exec(error.message || '')?.[1];
  const known = DATABASE_ERRORS[code];
  if (known) return res.status(known[0]).json({ success: false, message: known[1] });
  if (error.name === 'PrismaClientValidationError') return res.status(400).json({ success: false, message: 'รูปแบบข้อมูลไม่ถูกต้อง' });
  console.error(message, error);
  return res.status(500).json({ success: false, message });
};

module.exports = { HttpError, updateStudent, registerStudent, updateStudentAccount, sendError };
