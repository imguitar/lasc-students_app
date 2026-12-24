// ทดสอบสิทธิ์ของ route จริงผ่าน HTTP โดยแทน pool ด้วยข้อมูลในหน่วยความจำ — ไม่ต่อฐานข้อมูลและไม่อ่าน .env
process.env.COOP_JWT_SECRET = 'test-only-secret';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const express = require('express');

let users; let profiles; let writes; let dupOnUpdate;
const pool = {
  async query(sql, params = []) {
    const text = sql.replace(/\s+/g, ' ').trim();
    if (/^(INSERT|UPDATE|DELETE)/.test(text)) {
      writes.push({ text, params });
      if (dupOnUpdate && text.startsWith('UPDATE `user`')) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
      const set = /^UPDATE `(user|profile)` SET (.+) WHERE id = \?$/.exec(text);
      if (set) {
        const row = (set[1] === 'user' ? users : profiles).find((r) => String(r.id) === String(params.at(-1)));
        set[2].split(', ').forEach((part, i) => { row[/`(\w+)`/.exec(part)[1]] = params[i]; });
      }
      return [{ insertId: 1, affectedRows: 1 }];
    }
    if (text.startsWith('SELECT * FROM `user` WHERE id = ?')) return [users.filter((u) => String(u.id) === String(params[0])).map((u) => ({ ...u }))];
    if (text.startsWith('SELECT id FROM `user` WHERE id <> ?')) return [users.filter((u) => u.id !== params[0] && (u.username === params[1] || u.email === params[1]))];
    if (text.startsWith('SELECT id FROM `profile` WHERE profile_id = ? AND')) return [profiles.filter((p) => p.profile_id === params[0] && p.profile_id !== params[1])];
    if (text.startsWith('SELECT id FROM `profile` WHERE profile_id = ?')) return [profiles.filter((p) => p.profile_id === params[0])];
    if (text.startsWith('SELECT u.*')) return [users.filter((u) => String(u.id) === String(params[0])).map((u) => ({ ...profiles.find((p) => p.profile_id === u.username), ...u }))];
    return [[]];
  },
};
const dbPath = require.resolve('../src/config/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };

let server; let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/users', require('../src/routes/userRoutes'));
  app.use('/api/public', require('../src/routes/companyRoutes'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => {
  writes = []; dupOnUpdate = false;
  users = [
    { id: 1, username: 'admin', email: 'admin@x.test', role: 'admin', isActive: 1 },
    { id: 2, username: '6600001', email: 's1@x.test', role: 'student', isActive: 1, phone: '0810000000' },
    { id: 3, username: 'AD001', email: 'head@x.test', role: 'advisor', isActive: 1 },
  ];
  profiles = [
    { id: 20, profile_id: '6600001', firstname: 'หนึ่ง', lastname: 'ทดสอบ', phone: '0810000000' },
    { id: 30, profile_id: 'AD001', firstname: 'หัวหน้า', lastname: 'สาขา' },
    { id: 40, profile_id: 'AD777', firstname: 'ไม่มี', lastname: 'บัญชี' },
  ];
});

const call = async (method, path, as, body) => {
  const headers = { 'Content-Type': 'application/json' };
  const user = as && users.find((u) => u.id === as);
  if (user) headers.Authorization = `Bearer ${jwt.sign({ id: user.id, username: user.username, role: user.role }, process.env.COOP_JWT_SECRET)}`;
  const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};

test('PUT /users/:id: ไม่ล็อกอิน 401, แก้ของคนอื่น 403', async () => {
  assert.equal((await call('PUT', '/api/users/2', null, { phone: '0811111111' })).status, 401);
  assert.equal((await call('PUT', '/api/users/3', 2, { password: 'hacked' })).status, 403);
  assert.equal((await call('PUT', '/api/users/2', 3, { phone: '0811111111' })).status, 403);
  assert.equal((await call('PUT', '/api/users/2abc', 2, { phone: '0811111111' })).status, 403);
  assert.equal(writes.length, 0);
});

test('PUT /users/:id: เจ้าของเปลี่ยน role / isActive / username ไม่ได้', async () => {
  for (const body of [{ role: 'admin' }, { isActive: 0 }, { username: 'AD001', name: 'ปลอม ชื่อ' }, { role: ['admin'] }]) {
    assert.equal((await call('PUT', '/api/users/2', 2, { phone: '0811111111', ...body })).status, 403, JSON.stringify(body));
  }
  assert.equal(writes.length, 0);
  assert.equal((await call('PUT', '/api/users/2', 2, { role: 'student', isActive: true, phone: '0990000000' })).status, 200);
  assert.equal(users[1].role, 'student');
  assert.equal(users[1].phone, '0990000000');
});

test('PUT /users/:id: เจ้าของแก้ได้เฉพาะเบอร์ ที่อยู่ และรหัสผ่าน', async () => {
  const res = await call('PUT', '/api/users/2', 2, { name: 'ใหม่ นามสกุล', email: 'new@x.test', phone: '0820000000', address: 'ศรีสะเกษ', studentId: '6600001', department: 'วิทยาการคอมพิวเตอร์' });
  assert.equal(res.status, 200);
  assert.deepEqual([users[1].phone, users[1].email, users[1].department], ['0820000000', 's1@x.test', undefined]);
  assert.deepEqual([profiles[0].firstname, profiles[0].address], ['หนึ่ง', 'ศรีสะเกษ']);
  assert.equal((await call('PUT', '/api/users/2', 2, { phone: 'abc' })).status, 400);
  assert.equal((await call('PUT', '/api/users/2', 2, { password: 'NewPass1' })).status, 200);
  assert.match(users[1].password, /^\$2/);
});

test('PUT /users/:id: ค่าว่างไม่ทับข้อมูลเดิม', async () => {
  assert.equal((await call('PUT', '/api/users/2', 2, { email: '', phone: ' ', firstname: '', lastname: null, department: '' })).status, 200);
  assert.equal((await call('PUT', '/api/users/2', 2, { name: 'ชื่อเดียว' })).status, 200);
  assert.deepEqual([users[1].email, users[1].phone, profiles[0].firstname, profiles[0].lastname], ['s1@x.test', '0810000000', 'หนึ่ง', 'ทดสอบ']);
});

test('PUT /users/:id: admin ตั้งข้อมูลซ้ำกับคนอื่นได้ 409', async () => {
  assert.equal((await call('PUT', '/api/users/2', 1, { email: 'head@x.test' })).status, 409);
  assert.equal((await call('PUT', '/api/users/2', 1, { username: 'AD001' })).status, 409);
  assert.equal((await call('PUT', '/api/users/2', 1, { email: 'AD777' })).status, 400);
  assert.equal(writes.length, 0);
  dupOnUpdate = true;
  assert.equal((await call('PUT', '/api/users/2', 1, { email: 'race@x.test' })).status, 409);
});

test('PUT /users/:id: admin แก้บัญชีอื่นและ role ได้ตามเดิม', async () => {
  assert.equal((await call('PUT', '/api/users/2', 1, { role: 'alumni', isActive: false })).status, 200);
  assert.deepEqual([users[1].role, users[1].isActive], ['alumni', false]);
  assert.equal((await call('PUT', '/api/users/99', 1, { phone: '0811111111' })).status, 404);
});

test('/public/companies: อ่านได้ทุกคน เขียนได้เฉพาะ admin', async () => {
  assert.equal((await call('GET', '/api/public/companies')).status, 200);
  assert.equal((await call('GET', '/api/public/companies/abc/students')).status, 200);
  const body = { name: 'บริษัททดสอบ', ids: [1], companies: [{ name: 'บริษัททดสอบ' }] };
  const routes = [['POST', '', 201], ['POST', '/import', 200], ['POST', '/batch-delete', 200], ['PUT', '/1', 200], ['DELETE', '/1', 200], ['PATCH', '/1', 404]];
  for (const [method, path] of routes) {
    const url = `/api/public/companies${path}`;
    assert.equal((await call(method, url, null, body)).status, 401, `${method} ${path}`);
    assert.equal((await call(method, url, 2, body)).status, 403, `${method} ${path}`);
    assert.equal((await call(method, url, 3, body)).status, 403, `${method} ${path}`);
  }
  assert.equal(writes.length, 0);
  for (const [method, path, ok] of routes) assert.equal((await call(method, `/api/public/companies${path}`, 1, body)).status, ok, `${method} ${path}`);
});
