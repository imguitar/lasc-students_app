/**
 * ทดสอบกับ PostgreSQL จริงที่มี schema ของ lasc-erp (สำเนาชั่วคราวเท่านั้น)
 *   TEST_DATABASE_URL=postgres://...@127.0.0.1:<port>/lasc_erp_migration_copy npm test
 * สำเนานี้สร้างโดย lasc-erp: scripts/student-migration/copy-database.ts
 */
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const url = process.env.TEST_DATABASE_URL || '';
const skip = url ? false : 'ต้องตั้ง TEST_DATABASE_URL';
if (url) {
  const target = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(target.hostname) || target.pathname !== '/lasc_erp_migration_copy') {
    throw new Error('ทดสอบได้เฉพาะฐานข้อมูลสำเนา lasc_erp_migration_copy ในเครื่อง');
  }
  process.env.DATABASE_URL = url;
}

const stub = (name, exports) => {
  const id = require.resolve(name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
// ไม่อ่าน .env ของเครื่องและไม่ส่งอีเมลออกจริงระหว่างทดสอบ
stub('dotenv', { config: () => ({}), parse: () => ({}) });
stub('nodemailer', { createTransport: () => { throw new Error('ห้ามส่งอีเมลระหว่างทดสอบ'); } });
// ไม่ให้ชุดทดสอบเรียก lasc-erp ที่เปิดอยู่บนเครื่อง (พอร์ต 9 ไม่มีบริการ)
process.env.ERP_API_URL = 'http://127.0.0.1:9';
const realFetch = globalThis.fetch;
globalThis.fetch = (target, options) => {
  if (new URL(target).hostname !== '127.0.0.1') throw new Error(`ห้ามเรียกออกนอกเครื่องระหว่างทดสอบ: ${target}`);
  return realFetch(target, options);
};

const UPLOADS = path.join(__dirname, '..', 'uploads');
const listUploads = () => (fs.existsSync(UPLOADS) ? fs.readdirSync(UPLOADS, { recursive: true }).map(String) : []);

const start = async () => {
  const existingUploads = new Set(listUploads());
  const prisma = require('../prismaClient');
  const run = String(Date.now()).slice(-6);
  const departments = await prisma.$queryRaw`
    SELECT d.id, d.organization_id, o.parent_id AS faculty_id, o.name FROM student_app.departments d
    JOIN core.organizations o ON o.id = d.organization_id WHERE d.id IN (1, 2) ORDER BY d.id`;
  const users = {};

  // บัญชีสมมติ: บุคคล + บัญชี + เซสชันแบบเดียวกับที่ lasc-erp สร้างเมื่อเข้าสู่ระบบ
  const addUser = async (key, { department = 0, staff = false, grant = null, student = false, year = '69' }) => {
    const user = { id: randomUUID(), person: randomUUID(), token: randomUUID().replaceAll('-', ''), department: departments[department] };
    const name = `ทดสอบ ${key}${run}`;
    await prisma.$executeRaw`INSERT INTO core.persons (id, source_system, source_reference, thai_name, is_fictional) VALUES (${user.person}::uuid, 'profile_test', ${user.person}, ${name}, true)`;
    await prisma.$executeRaw`INSERT INTO iam.accounts (id, name, email, username, person_id, is_fictional) VALUES (${user.id}, ${name}, ${`test-${key}-${run}@example.test`}, ${`test-${key}-${run}`}, ${user.person}::uuid, true)`;
    if (staff) {
      await prisma.$executeRaw`INSERT INTO core.memberships (id, person_id, organization_id, kind, valid_from, source) VALUES (gen_random_uuid(), ${user.person}::uuid, ${user.department.organization_id}::uuid, 'staff', '2020-01-01', '{}')`;
    }
    if (grant) {
      const scope = grant[1] === 'program_chair' ? user.department.organization_id : user.department.faculty_id;
      await prisma.$executeRaw`INSERT INTO iam.role_grants (id, account_id, module, role, organization_id, provenance) VALUES (gen_random_uuid(), ${user.id}, ${grant[0]}, ${grant[1]}, ${scope}::uuid, '{}')`;
    }
    user.code = user.id;
    if (student) {
      user.code = `${year}${run}${String(Object.keys(users).length).padStart(2, '0')}`;
      const [row] = await prisma.$queryRaw`
        INSERT INTO public.students (student_code, first_name_th, last_name_th, department_id, account_id, person_id, phone, bio)
        VALUES (${user.code}, 'ทดสอบ', ${key + run}, ${user.department.organization_id}::uuid, ${user.id}, ${user.person}::uuid, '0810000000', 'ประวัติเดิม') RETURNING id`;
      user.student = row.id;
    }
    await prisma.$executeRaw`INSERT INTO iam.sessions (id, token, user_id, expires_at) VALUES (${randomUUID()}, ${user.token}, ${user.id}, now() + interval '1 hour')`;
    users[key] = user;
    return user;
  };

  const server = require('../server');
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const cookie = (as) => `lasc.session_token=${users[as].token}.signature`;

  const call = async (method, route, as, body, headers = {}) => {
    const form = body instanceof FormData;
    const res = await fetch(`${origin}/api${route}`, {
      method,
      redirect: 'manual',
      headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(as ? { Cookie: cookie(as) } : {}), ...headers },
      body: body === undefined || form ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) { /* ไฟล์ส่งออกไม่ใช่ JSON */ }
    return { status: res.status, headers: res.headers, body: json, text };
  };

  const stop = async () => {
    const { getIo } = require('../socket');
    await getIo()?.close();
    server.closeAllConnections();
    await prisma.$disconnect();
    // ลบเฉพาะไฟล์ที่การทดสอบรอบนี้สร้าง
    for (const file of listUploads()) {
      const full = path.join(UPLOADS, file);
      if (!existingUploads.has(file) && fs.statSync(full).isFile()) fs.unlinkSync(full);
    }
  };
  return { prisma, users, departments, addUser, call, stop, origin, cookie, run };
};

module.exports = { skip, start };
