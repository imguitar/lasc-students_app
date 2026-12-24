// ทดสอบ route คำร้องจริงผ่าน HTTP โดยแทน pool และตัวส่งอีเมล/แจ้งเตือน — ไม่ต่อฐานข้อมูลและไม่อ่าน .env
process.env.COOP_JWT_SECRET = 'test-only-secret';
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const express = require('express');

const WAIT_ADVISOR = 'รออาจารย์ที่ปรึกษาอนุมัติ';
let users; let requests; let writes; let lastList;
const pool = {
  async query(sql, params = []) {
    const text = sql.replace(/\s+/g, ' ').trim();
    if (/^(INSERT|DELETE)/.test(text) || /^UPDATE requests SET .* WHERE id = \?$/.test(text)) {
      writes.push({ text, params });
      const set = /^UPDATE requests SET (.+) WHERE id = \?$/.exec(text);
      if (set) {
        const row = requests.find((r) => String(r.id) === String(params.at(-1)));
        set[1].split(', ').forEach((part, i) => { row[part.split(' = ')[0]] = params[i]; });
      }
      if (text.startsWith('INSERT INTO requests')) requests.push({ id: 100, studentId: params[0], details: params[6], status: params[7] });
      return [{ insertId: 100, affectedRows: 1 }];
    }
    if (text.startsWith('SELECT u.*')) return [users.filter((u) => u.id === params[0])];
    if (/FROM requests( r .*)? WHERE (r\.)?id = \?$/.test(text)) return [requests.filter((r) => String(r.id) === String(params[0])).map((r) => ({ ...r }))];
    if (/FROM requests r .* WHERE 1=1/.test(text)) {
      lastList = { text, params };
      return [requests.filter((r) => !text.includes('r.studentId IN (?)') || params[0].includes(r.studentId))];
    }
    return [[]];
  },
};
const stub = (file, exports) => { const id = require.resolve(file); require.cache[id] = { id, filename: id, loaded: true, exports }; };
stub('../src/config/db', pool);
stub('../src/utils/mailer', {
  sendStatusNotifyEmail: async () => {}, findStudentEmail: async () => null, notifyStudentStatusChange: async () => {},
  notifyAdvisorsNewRequest: async () => {}, notifyAdminsPendingReview: async () => {}, notifyAdminsCompanyResponse: async () => {},
});
stub('../src/utils/notificationService', { createNotification: async () => {}, findUserIdByUsername: async () => null, findUserIdsByRole: async () => [] });

let server; let base;
before(async () => {
  const { authenticate } = require('../src/middlewares/auth');
  const app = express();
  app.use(express.json());
  app.use('/api/requests', authenticate, require('../src/routes/requestRoutes'));
  app.use('/api/public/requests', require('../src/routes/publicRequestRoutes'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => {
  writes = [];
  users = [
    { id: 1, username: 'admin', role: 'admin', isActive: 1 },
    { id: 2, username: '6600001', role: 'student', isActive: 1 },
    { id: 3, username: 'AD001', role: 'advisor', isActive: 1 },
    { id: 4, username: '6600002', role: 'student', isActive: 1 },
    { id: 5, username: 'old-admin', role: 'student', isActive: 1 },
    { id: 6, username: '6600001', role: 'student', isActive: 0 },
  ];
  const details = (extra) => JSON.stringify({ student_info: { name: 'หนึ่ง', phone: '081', email: 'a@x.test' }, companyResponseToken: 'server-token', evaluatorEmail: 'boss@x.test', startDate: '2026-11-01', ...extra });
  requests = [
    { id: 10, studentId: '6600001', company: 'ก', status: WAIT_ADVISOR, details: details(), evaluator_email: 'boss@x.test' },
    { id: 11, studentId: '6600001', company: 'ก', status: 'ไม่อนุมัติ (อาจารย์)', details: details() },
    { id: 12, studentId: '6600001', company: 'ก', status: 'ออกฝึกงาน', details: details() },
    { id: 20, studentId: '6600002', company: 'ข', status: WAIT_ADVISOR, details: details() },
  ];
});

const call = async (method, path, as, body, tokenRole) => {
  const headers = { 'Content-Type': 'application/json' };
  const user = users.find((u) => u.id === as);
  if (user) headers.Authorization = `Bearer ${jwt.sign({ id: user.id, username: user.username, role: tokenRole || user.role }, process.env.COOP_JWT_SECRET)}`;
  const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const byId = (id) => requests.find((r) => r.id === id);
const R = '/api/requests';

test('PUT: ไม่ล็อกอิน 401, แก้ของคนอื่น 403', async () => {
  assert.equal((await call('PUT', `${R}/10`, null, { company: 'x' })).status, 401);
  assert.equal((await call('PUT', `${R}/20`, 2, { company: 'x', studentId: '6600001' })).status, 403);
  assert.equal((await call('PUT', `${R}/10`, 6, { company: 'x' })).status, 401, 'บัญชีที่ถูกระงับ');
  assert.equal((await call('PUT', `${R}/999`, 2, {})).status, 404);
  assert.equal(writes.length, 0);
});

test('PUT: นักศึกษาเปลี่ยนสถานะ ฟิลด์ของเจ้าหน้าที่ หรือเจ้าของคำร้องไม่ได้', async () => {
  for (const body of [{ status: 'approved' }, { status: 'อนุมัติแล้ว' }, { dispatchLetter: 'x' }, { internship_start_date: '2026-01-01' },
    { evaluator_email: 'me@x.test' }, { company_email: 'me@x.test' }, { admin_comment: 'ok' }, { studentId: '6600002' }]) {
    assert.equal((await call('PUT', `${R}/10`, 2, { company: 'x', ...body })).status, 403, JSON.stringify(body));
  }
  assert.equal(writes.length, 0);
});

test('PUT: นักศึกษาแก้คำร้องของตัวเองได้ โดยค่าของเจ้าหน้าที่ใน details ไม่เปลี่ยน', async () => {
  const res = await call('PUT', `${R}/10`, 2, { studentId: '6600001', company: 'ใหม่', status: WAIT_ADVISOR, submittedDate: '2026-12-24',
    details: { description: 'งาน', companyResponseToken: 'forged', evaluatorEmail: 'me@x.test', startDate: '2020-01-01', companyResponse: { ok: 1 } } });
  assert.equal(res.status, 200);
  assert.equal(byId(10).company, 'ใหม่');
  assert.equal(byId(10).status, WAIT_ADVISOR);
  assert.deepEqual(JSON.parse(byId(10).details), { description: 'งาน', companyResponseToken: 'server-token', evaluatorEmail: 'boss@x.test', startDate: '2026-11-01' });
});

test('PUT: คำร้องที่ถูกปฏิเสธยื่นใหม่ได้ กลับไปขั้นแรกเท่านั้น', async () => {
  assert.equal((await call('PUT', `${R}/11`, 2, { status: 'รอผู้ดูแลระบบอนุมัติ' })).status, 403);
  assert.equal((await call('PUT', `${R}/11`, 2, { company: 'ค', status: WAIT_ADVISOR })).status, 200);
  assert.equal(byId(11).status, WAIT_ADVISOR);
});

test('PUT: คำร้องที่ล็อกแล้วซิงก์ได้เฉพาะเบอร์โทรและอีเมล', async () => {
  assert.equal((await call('PUT', `${R}/12`, 2, { company: 'x' })).status, 403);
  const { details } = (await call('GET', `${R}/12`, 2)).body.data;
  assert.equal(details.companyResponseToken, undefined);
  assert.equal((await call('PUT', `${R}/12`, 2, { details: JSON.stringify({ ...details, description: 'แก้' }) })).status, 403);
  assert.equal(writes.length, 0);
  const synced = { ...details, studentPhone: '099', student_info: { ...details.student_info, phone: '099', email: 'b@x.test' } };
  assert.equal((await call('PUT', `${R}/12`, 2, { details: JSON.stringify(synced) })).status, 200);
  assert.deepEqual(JSON.parse(byId(12).details), { ...synced, companyResponseToken: 'server-token' });
});

test('PUT: อาจารย์และแอดมินใช้งานได้ตามเดิม', async () => {
  assert.equal((await call('PUT', `${R}/10`, 3, { status: 'รอผู้ดูแลระบบอนุมัติ' })).status, 200);
  assert.equal((await call('PUT', `${R}/10`, 3, { evaluator_email: 'x@x.test' })).status, 403);
  const res = await call('PUT', `${R}/10`, 1, { company: 'ง', evaluator_email: 'new@x.test', internship_start_date: '2026-12-01', details: { description: 'd' } });
  assert.equal(res.status, 200);
  assert.equal(byId(10).evaluator_email, 'new@x.test');
  assert.deepEqual(JSON.parse(byId(10).details), { description: 'd', companyResponseToken: 'server-token', evaluatorEmail: 'new@x.test' });
});

test('PATCH status และ DELETE: นักศึกษาทำไม่ได้ แม้เป็นคำร้องของตัวเองหรือ JWT เก่าระบุว่าเป็น admin', async () => {
  for (const [method, path] of [['PATCH', '/10/status'], ['DELETE', '/10']]) {
    assert.equal((await call(method, R + path, null, { status: 'อนุมัติแล้ว' })).status, 401);
    assert.equal((await call(method, R + path, 2, { status: 'อนุมัติแล้ว' })).status, 403);
    assert.equal((await call(method, R + path, 5, { status: 'อนุมัติแล้ว' }, 'admin')).status, 403);
  }
  assert.equal((await call('DELETE', `${R}/10`, 3)).status, 403);
  assert.equal(writes.length, 0);
  assert.equal((await call('PATCH', `${R}/10/status`, 3, { status: 'รอผู้ดูแลระบบอนุมัติ', advisor_comment: 'ผ่าน' })).status, 200);
  assert.equal((await call('PATCH', `${R}/10/status`, 3, { status: WAIT_ADVISOR, evaluatorEmail: 'x@x.test' }, 'admin')).status, 403);
  assert.equal((await call('PATCH', `${R}/10/status`, 1, { status: 'อนุมัติแล้ว' })).status, 200);
  assert.equal((await call('DELETE', `${R}/10`, 1)).status, 200);
});

test('GET: นักศึกษาเห็นเฉพาะคำร้องของตัวเอง', async () => {
  assert.equal((await call('GET', `${R}/10`, 2)).status, 200);
  assert.equal((await call('GET', `${R}/20`, 2)).status, 403);
  assert.deepEqual((await call('GET', `${R}?studentId=6600002`, 2)).body.data.map((r) => r.id), [10, 11, 12]);
  assert.match(lastList.text, /r\.studentId IN \(\?\) AND r\.studentId = \?/);
  assert.equal((await call('GET', R, 3)).body.data.length, 4);
  assert.equal((await call('GET', `${R}/20`, 3)).status, 200);
});

test('POST: ยื่นแทนคนอื่นไม่ได้ และตั้งสถานะหรือโทเค็นบริษัทเองไม่ได้', async () => {
  assert.equal((await call('POST', R, 2, { studentId: '6600002', company: 'x' })).status, 403);
  const res = await call('POST', R, 2, { studentId: '6600001', company: 'x', status: 'อนุมัติแล้ว', details: { description: 'd', companyResponseToken: 'forged', companyResponse: {} } });
  assert.equal(res.status, 201);
  assert.equal(byId(100).status, WAIT_ADVISOR);
  assert.deepEqual(JSON.parse(byId(100).details), { description: 'd' });
  assert.equal((await call('PATCH', '/api/public/requests/100/status?responseToken=forged', null, { status: 'ปฏิเสธ' })).status, 403);
});

test('ลิงก์สาธารณะของบริษัทยังใช้ได้', async () => {
  const url = '/api/public/requests/10';
  assert.equal((await call('GET', `${url}?responseToken=server-token`)).status, 200);
  assert.equal((await call('PATCH', `${url}/status?responseToken=server-token`, null, { status: 'ปฏิเสธ' })).status, 200);
  assert.equal(byId(10).status, 'ปฏิเสธ');
});
