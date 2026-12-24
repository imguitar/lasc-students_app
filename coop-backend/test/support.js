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
// ไม่อ่าน .env ของเครื่องและไม่ส่งอีเมล/LINE ออกจริงระหว่างทดสอบ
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
  const pool = require('../src/config/db');
  const run = String(Date.now()).slice(-6);
  const [departments] = await pool.query(
    'SELECT d.id, d.organization_id, o.parent_id AS faculty_id, o.name FROM student_app.departments d JOIN core.organizations o ON o.id = d.organization_id WHERE d.id IN (1, 2) ORDER BY d.id'
  );
  const users = {};

  // บัญชีสมมติ: บุคคล + บัญชี + เซสชันแบบเดียวกับที่ lasc-erp สร้างเมื่อเข้าสู่ระบบ
  const addUser = async (key, { department = 0, staff = false, grant = null, student = false, coopRole = null }) => {
    const user = { id: randomUUID(), person: randomUUID(), token: randomUUID().replaceAll('-', ''), username: `test-${key}-${run}`, department: departments[department] };
    const name = `ทดสอบ ${key}${run}`;
    user.name = name;
    await pool.query("INSERT INTO core.persons (id, source_system, source_reference, thai_name, is_fictional) VALUES ($1, 'coop_test', $2, $3, true)", [user.person, user.person, name]);
    await pool.query('INSERT INTO iam.accounts (id, name, email, username, person_id, is_fictional) VALUES ($1, $2, $3, $4, $5, true)', [user.id, name, `${user.username}@example.test`, user.username, user.person]);
    if (staff) {
      await pool.query("INSERT INTO core.memberships (id, person_id, organization_id, kind, valid_from, source) VALUES (gen_random_uuid(), $1, $2, 'staff', '2020-01-01', '{}')", [user.person, user.department.organization_id]);
    }
    if (grant) {
      await pool.query("INSERT INTO iam.role_grants (id, account_id, module, role, organization_id, provenance) VALUES (gen_random_uuid(), $1, $2, $3, $4, '{}')",
        [user.id, ...grant, grant[1] === 'program_chair' ? user.department.organization_id : user.department.faculty_id]);
    }
    // สิทธิ์ coop ที่หน้าสิทธิ์การใช้งานของ lasc-erp กำหนด (ระดับคณะ)
    if (coopRole) {
      await pool.query("INSERT INTO iam.role_grants (id, account_id, module, role, organization_id, provenance) VALUES (gen_random_uuid(), $1, 'coop', $2, $3, '{}')",
        [user.id, `coop_${coopRole}`, user.department.faculty_id]);
    }
    if (student) {
      user.code = `69${run}${String(Object.keys(users).length).padStart(2, '0')}`;
      const [[row]] = await pool.query(
        "INSERT INTO public.students (student_code, first_name_th, last_name_th, department_id, account_id, person_id, phone, address) VALUES ($1, 'ทดสอบ', $2, $3, $4, $5, '0810000000', 'ที่อยู่เดิม') RETURNING id",
        [user.code, key + run, user.department.organization_id, user.id, user.person]
      );
      user.student = row.id;
    }
    await pool.query("INSERT INTO iam.sessions (id, token, user_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [randomUUID(), user.token, user.id]);
    users[key] = user;
    return user;
  };

  const app = require('../src/server');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const call = async (method, path, as, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(as ? { Cookie: `lasc.session_token=${users[as].token}.signature` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
  };
  const stop = async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    await pool.end();
    // ลบเฉพาะไฟล์ที่การทดสอบรอบนี้สร้าง
    for (const file of listUploads()) {
      const full = path.join(UPLOADS, file);
      if (!existingUploads.has(file) && fs.statSync(full).isFile()) fs.unlinkSync(full);
    }
  };
  return { pool, users, departments, addUser, call, stop };
};

module.exports = { skip, start };
