// ทดสอบสิทธิ์ของ route จริงผ่าน HTTP โดยแทน Prisma ด้วยข้อมูลในหน่วยความจำ — ไม่ต่อฐานข้อมูลและไม่อ่าน .env
process.env.JWT_SECRET = 'test-only-secret';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const express = require('express');

let db; let writes;
const matches = (row, where) => Object.entries(where).every(([k, v]) => (k === 'OR' ? v.some((w) => matches(row, w)) : row[k] === v));
const model = (name) => {
  const write = (op, result) => async (args) => { writes.push({ name, op, args }); return result(args); };
  const find = async ({ where }) => db[name].find((r) => matches(r, where)) || null;
  return {
    findUnique: find, findFirst: find,
    update: write('update', ({ where, data }) => {
      if (name === 'user' && db.user.some((u) => u.id !== where.id && u.email === data.email)) throw Object.assign(new Error('dup'), { code: 'P2002' });
      const row = db[name].find((r) => matches(r, where));
      Object.entries(data).forEach(([k, v]) => { if (v !== undefined) row[k] = v; });
      return row;
    }),
    create: write('create', ({ data }) => ({ id: 99, ...data })),
    upsert: write('upsert', () => ({ id: 99, level: 'x', skill: { id: 1, name: 'JS', category: 'other' } })),
    delete: write('delete', () => ({})),
    deleteMany: write('deleteMany', () => ({ count: 1 })),
  };
};
const prisma = Object.fromEntries(['user', 'profile', 'department', 'skill', 'studentSkill', 'internship', 'studentEducation'].map((n) => [n, model(n)]));
const prismaPath = require.resolve('../prismaClient');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: prisma };

let server; let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/students', require('../routes/student.routes'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => {
  writes = [];
  db = {
    user: [
      { id: 1, username: 'admin', email: 'admin@x.test', role: 'admin', isActive: true },
      { id: 2, username: '6600001', email: 's1@x.test', role: 'student', isActive: true },
      { id: 3, username: '6600002', email: 's2@x.test', role: 'student', isActive: true },
      { id: 4, username: '6000001', email: 'al@x.test', role: 'alumni', isActive: true },
      { id: 5, username: 'AD001', email: 'ad@x.test', role: 'advisor', isActive: true },
    ],
    profile: [
      { id: 20, profile_id: '6600001', firstname: 'หนึ่ง', lastname: 'ทดสอบ', department_id: 1, faculty_id: 1, student_status: 'active' },
      { id: 30, profile_id: '6600002', firstname: 'สอง', lastname: 'ทดสอบ', department_id: 1, faculty_id: 1, student_status: 'active' },
    ],
    department: [{ id: 2, department_id: 'DEPT-2', faculty_id: 1 }],
    skill: [], studentSkill: [],
    internship: [{ id: 7, profile_id: '6600002' }, { id: 8, profile_id: '6600001' }],
    studentEducation: [{ id: 7, profile_id: '6600002' }, { id: 8, profile_id: '6600001' }],
  };
});

const call = async (method, path, as, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (as) headers.Authorization = `Bearer ${jwt.sign({ userId: as }, process.env.JWT_SECRET)}`;
  const res = await fetch(`${base}/api/students${path}`, { method, headers, body: body && JSON.stringify(body) });
  return res.status;
};

test('PUT /students/:id: ไม่ล็อกอิน 401, แก้ของคนอื่น 403', async () => {
  assert.equal(await call('PUT', '/6600001', null, { phone: '1' }), 401);
  for (const id of ['6600002', '30']) assert.equal(await call('PUT', `/${id}`, 2, { phone: '1', student_id: '6600001' }), 403);
  assert.equal(await call('PUT', '/6600002', 4, { phone: '1' }), 403);
  assert.equal(await call('PUT', '/6600002', 5, { phone: '1' }), 403);
  assert.equal(writes.length, 0);
});

test('PUT /students/:id: นักศึกษาแก้ของตัวเองได้ แต่ฟิลด์สิทธิ์ถูกตัดทิ้ง', async () => {
  const body = { first_name: 'ใหม่', phone: '089', email: 'new@x.test', role: 'admin', status: 'Graduated', student_status: 'graduated', graduation_year: 2569, department_id: 'DEPT-2' };
  assert.equal(await call('PUT', '/6600001', 2, body), 200);
  const { role, isActive, email } = db.user[1];
  assert.deepEqual({ role, isActive, email }, { role: 'student', isActive: true, email: 'new@x.test' });
  const { firstname, phone, student_status, graduation_year, department_id } = db.profile[0];
  assert.deepEqual({ firstname, phone, student_status, graduation_year, department_id }, { firstname: 'ใหม่', phone: '089', student_status: 'active', graduation_year: undefined, department_id: 1 });
  assert.equal(await call('PUT', '/20', 2, { first_name: '' }), 200);
  assert.equal(db.profile[0].firstname, 'ใหม่');
});

test('PUT /students/:id: อีเมลผิดรูปแบบ 400, ซ้ำ 409', async () => {
  assert.equal(await call('PUT', '/6600001', 2, { email: 'AD001' }), 400);
  assert.equal(writes.length, 0);
  assert.equal(await call('PUT', '/6600001', 2, { first_name: 'ใหม่', email: 's2@x.test' }), 409);
  assert.equal(writes.length, 0);
});

test('PUT /students/:id: admin แก้ข้อมูล สถานะ และสาขาได้ตามเดิม', async () => {
  assert.equal(await call('PUT', '/6600001', 1, { status: 'Graduated', department_id: 'DEPT-2', graduation_year: 2569 }), 200);
  assert.deepEqual([db.user[1].role, db.user[1].isActive, db.profile[0].department_id, db.profile[0].graduation_year], ['alumni', false, 2, 2569]);
  assert.equal(await call('PUT', '/nobody', 1, {}), 404);
});

test('route ย่อย skills/internships/educations: เขียนได้เฉพาะข้อมูลของตัวเอง', async () => {
  const body = { skill_id: 1, company_name: 'A', position: 'B', level: 'ป.ตรี', institution_name: 'C' };
  const routes = (own) => {
    const s = own ? '6600001' : '6600002'; const c = own ? 8 : 7;
    return [['POST', `/${s}/skills`, 201], ['DELETE', `/${s}/skills/1`, 200],
      ...['internships', 'educations'].flatMap((r) => [['POST', `/${s}/${r}`, 201], ['PUT', `/${s}/${r}/${c}`, 200], ['DELETE', `/${s}/${r}/${c}`, 200]])];
  };
  for (const [m, p] of routes(false)) {
    assert.equal(await call(m, p, null, body), 401, p);
    assert.equal(await call(m, p, 2, body), 403, `${m} ${p}`);
  }
  // ใส่รหัสตัวเองใน path แต่ชี้ id ลูกของคนอื่น
  for (const r of ['internships', 'educations']) for (const m of ['PUT', 'DELETE']) assert.equal(await call(m, `/6600001/${r}/7`, 2, body), 403);
  assert.equal(writes.length, 0);
  for (const [m, p, ok] of routes(true)) assert.equal(await call(m, p, 2, body), ok, `${m} ${p}`);
  for (const [m, p, ok] of routes(false)) assert.equal(await call(m, p, 1, body), ok, `admin ${m} ${p}`);
});
