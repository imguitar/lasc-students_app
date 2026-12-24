const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { skip, start } = require('./support');

const PNG = `data:image/png;base64,${Buffer.from('test').toString('base64')}`;
const day = (offset) => new Date(Date.now() + 7 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);

describe('coop API บน PostgreSQL กลาง', { skip, concurrency: false }, () => {
  let t; let call; let users; let pool;
  const requests = {};

  const ok = async (status, method, path, as, body) => {
    const res = await call(method, path, as, body);
    assert.equal(res.status, status, `${method} ${path} (${as}): ${JSON.stringify(res.body)?.slice(0, 300)}`);
    return res.body;
  };
  // เปิดไฟล์แบบเดียวกับเบราว์เซอร์: คุกกี้เซสชัน (ถ้ามี) หรือ token ของลิงก์สาธารณะ
  const open = async (url, as, query = '') => (await call('GET', `${url}${query}`, as));
  const submit = async (as) => {
    const { data } = await ok(201, 'POST', '/requests', as, {
      studentId: users[as].code, studentName: `ทดสอบ ${as}`, department: `สาขาวิชา${users[as].department.name}`, company: `บริษัททดสอบ ${as}`, position: 'นักศึกษาฝึกงาน',
      details: { student_info: { phone: '0890000000' }, startDate: day(-30), endDate: day(30) },
    });
    return data.id;
  };

  before(async () => {
    t = await start();
    ({ call, users, pool } = t);
    await t.addUser('admin', { staff: true, coopRole: 'admin' });
    await t.addUser('office', { staff: true, coopRole: 'staff' });
    await t.addUser('erpadmin', { staff: true, grant: ['iam', 'iam_admin'] });
    await t.addUser('chair', { staff: true, grant: ['academic', 'program_chair'] });
    await t.addUser('advisor', { staff: true });
    await t.addUser('other', { staff: true, department: 1 });
    await t.addUser('s1', { student: true });
    await t.addUser('s2', { student: true });
    await t.addUser('s3', { student: true, department: 1 });
  });
  after(() => t.stop());

  test('เซสชันของ lasc-erp ใช้ได้โดยตรง และ coop อ่านบทบาทจาก iam.role_grants (module coop)', async () => {
    assert.equal((await call('GET', '/auth/me')).status, 401);
    assert.equal((await call('GET', '/auth/me', null, undefined, { Cookie: 'lasc.session_token=none.x' })).status, 401);
    for (const [as, role] of [['admin', 'admin'], ['erpadmin', 'advisor'], ['chair', 'advisor'], ['advisor', 'advisor'], ['s1', 'student']]) {
      const { user } = await ok(200, 'GET', '/auth/me', as);
      assert.deepEqual([user.id, user.role, Boolean(user.isDepartmentHead)], [users[as].id, role, as === 'chair']);
    }
    const login = await call('GET', '/auth/login?next=/dashboard');
    assert.equal(login.status, 302);
    assert.match(login.headers.get('location'), /\/api\/student-apps\/open\?to=http.*%2Fcoop%2Fdashboard$/);
  });

  test('บัญชีของตนเอง: ส่งต่อไปที่ lasc-erp ด้วยเซสชันของผู้ใช้ และแก้บทบาท/สาขาไม่ได้', async () => {
    for (const [method, path] of [['GET', '/auth/contact'], ['PATCH', '/auth/contact'], ['POST', '/auth/password'], ['PUT', '/auth/avatar'], ['DELETE', '/auth/avatar']]) {
      assert.equal((await call(method, path)).status, 401, path);
    }
    for (const locked of [{ role: 'admin' }, { department: 'x' }, { department_id: 2 }, { studentId: '1' }, { username: 'x' }]) {
      assert.equal((await call('PATCH', '/auth/contact', 's1', { ...locked, phone: '0811111111' })).status, 403);
    }
    // ไม่มี lasc-erp ให้เรียกระหว่างทดสอบ: ตอบ 503 พร้อมข้อความ ไม่ใช่ 500 หรือ 401 ที่ทำให้หน้าเว็บเด้งไปเข้าสู่ระบบ
    assert.equal((await call('POST', '/auth/password', 's1', { currentPassword: 'x', newPassword: 'y' })).status, 503);
  });

  test('สิทธิ์ coop มาจาก iam.role_grants เท่านั้น: แอดมิน ERP ไม่ใช่แอดมิน coop, ถอน/หมดอายุ/ผิดคณะไม่มีผล, นักศึกษายังเป็นนักศึกษา', async () => {
    const roleOf = async (as) => (await ok(200, 'GET', '/auth/me', as)).user.role;
    const grant = async (as, role, { organization = users[as].department.faculty_id, expires = null } = {}) => (await pool.query(
      "INSERT INTO iam.role_grants (id, account_id, module, role, organization_id, expires_at, provenance) VALUES (gen_random_uuid(), $1, 'coop', $2, $3, $4, '{}') RETURNING id",
      [users[as].id, role, organization, expires]))[0][0].id;
    const revoke = (id) => pool.query('UPDATE iam.role_grants SET revoked_at = now() WHERE id = $1', [id]);
    assert.deepEqual([await roleOf('admin'), await roleOf('office'), await roleOf('erpadmin'), await roleOf('advisor')], ['admin', 'staff', 'advisor', 'advisor']);
    await ok(403, 'GET', '/settings', 'erpadmin');
    await ok(403, 'POST', '/admin/holidays', 'erpadmin', { date: '2030-01-02', name: 'x' });
    const listed = (await ok(200, 'GET', '/users?role=advisor', 'admin')).data.map((user) => user.id);
    assert.deepEqual([listed.includes(users.erpadmin.id), listed.includes(users.admin.id), listed.includes(users.office.id)], [true, false, false]);
    const { findUserIdsByRole } = require('../src/utils/notificationService');
    assert.ok(!(await findUserIdsByRole('admin')).includes(users.erpadmin.id));

    const admin = await grant('erpadmin', 'coop_admin');
    const lower = await grant('erpadmin', 'coop_advisor');
    assert.equal(await roleOf('erpadmin'), 'admin'); // หลายสิทธิ์: ใช้สิทธิ์สูงสุด
    await ok(200, 'GET', '/settings', 'erpadmin');
    await revoke(admin);
    assert.equal(await roleOf('erpadmin'), 'advisor'); // มีผลทันทีในเซสชันเดิม
    await revoke(lower);

    const [[elsewhere]] = await pool.query(`SELECT o.id FROM core.organizations o WHERE o.kind = 'faculty'
      AND NOT EXISTS (SELECT 1 FROM student_app.departments d JOIN core.organizations b ON b.id = d.organization_id WHERE b.parent_id = o.id) LIMIT 1`);
    for (const options of [{ expires: new Date(Date.now() - 1000) }, { organization: elsewhere.id }, { organization: users.advisor.department.organization_id }]) {
      const id = await grant('advisor', 'coop_admin', options);
      assert.equal(await roleOf('advisor'), 'advisor');
      await revoke(id);
    }
    const student = await grant('s1', 'coop_admin');
    assert.equal(await roleOf('s1'), 'student');
    await ok(403, 'GET', '/settings', 's1');
    await revoke(student);
    // ตารางเดิมเลิกใช้แล้ว: แถวใหม่ไม่ให้สิทธิ์
    await pool.query("INSERT INTO coop.staff_roles (account_id, role) VALUES ($1, 'admin')", [users.erpadmin.id]);
    assert.equal(await roleOf('erpadmin'), 'advisor');
    await assert.rejects(pool.query("INSERT INTO iam.role_grants (id, account_id, module, role, organization_id, provenance) VALUES (gen_random_uuid(), $1, 'iam', 'coop_admin', $2, '{}')", [users.admin.id, users.admin.department.faculty_id]), /role_grants_coop_exact/);
  });

  test('เซสชันหมดอายุ บัญชีถูกปิด หรือออกจากระบบแล้ว ใช้ไม่ได้ทันที', async () => {
    const user = await t.addUser('temp', { student: true });
    await ok(200, 'GET', '/auth/me', 'temp');
    await pool.query('UPDATE iam.accounts SET active = false WHERE id = $1', [user.id]);
    await ok(401, 'GET', '/auth/me', 'temp');
    await pool.query('UPDATE iam.accounts SET active = true WHERE id = $1', [user.id]);
    await pool.query("UPDATE iam.sessions SET updated_at = now() - interval '2 hours' WHERE user_id = $1", [user.id]);
    assert.match((await call('GET', '/auth/me', 'temp')).headers.get('set-cookie'), /lasc\.session_token=.*Max-Age=28800/);
    await ok(200, 'POST', '/auth/logout', 'temp');
    await ok(401, 'GET', '/auth/me', 'temp');
  });

  test('ผู้ใช้: รายชื่อเฉพาะเจ้าหน้าที่ และค้นหา/แบ่งหน้าได้', async () => {
    await ok(403, 'GET', '/users?role=advisor', 's1');
    const advisors = (await ok(200, 'GET', '/users?role=advisor', 'chair')).data;
    assert.ok(advisors.some((user) => user.id === users.advisor.id));
    assert.ok(advisors.every((user) => !('password' in user)));
    assert.equal((await ok(200, 'GET', `/users?role=student&search=${users.s1.code}`, 'advisor')).data.length, 1);
    const page = await ok(200, 'GET', `/users/students/paged?q=${users.s1.code}&year=69&department=${encodeURIComponent(`สาขาวิชา${users.s1.department.name}`)}`, 'admin');
    assert.deepEqual([page.meta.total, page.data[0].student_code], [1, users.s1.code]);
    await ok(200, 'GET', '/users/students/paged?limit=all&includeSlip=1', 'admin');
    await ok(200, 'GET', `/users?department=${encodeURIComponent('วิทยาการคอมพิวเตอร์')}`, 'admin');
    await ok(403, 'GET', `/users/${users.s2.id}`, 's1');
    // ทุกรุ่นที่กำลังศึกษาตามทะเบียน (ไม่ผูกปีในโค้ด) คนที่จบแล้วไม่ขึ้น
    const code = users.s1.code;
    const setStudent = (next, status) => pool.query('UPDATE public.students SET student_code = $1, status = $2 WHERE id = $3', [next, status, users.s1.student]);
    try {
      for (const year of ['65', '70']) {
        const next = year + code.slice(2);
        await setStudent(next, 'studying');
        const found = await ok(200, 'GET', `/users/students/paged?q=${next}&year=${year}`, 'admin');
        assert.deepEqual([found.meta.total, found.meta.years.includes(year)], [1, true]);
        assert.equal((await ok(200, 'GET', `/users?role=student&search=${next}`, 'advisor')).data.length, 1);
      }
      await setStudent(code, 'graduated');
      assert.equal((await ok(200, 'GET', `/users/students/paged?q=${code}`, 'admin')).meta.total, 0);
    } finally {
      await setStudent(code, 'studying');
    }
    await ok(200, 'GET', `/users/${users.s1.id}/student-profile`, 's1');
    await ok(404, 'GET', '/users/ไม่มีบัญชีนี้', 'admin');
  });

  test('แก้ข้อมูลนักศึกษา: ลงทะเบียนกลาง ค่าว่างไม่ทับ แก้จากข้อมูลเก่าได้ 409', async () => {
    const path = `/users/${users.s1.id}`;
    const first = (await ok(200, 'GET', path, 's1')).data;
    await ok(200, 'PUT', path, 's1', { phone: '0820000000', address: '', name: 'ชื่อ ปลอม', expectedUpdatedAt: first.updatedAt });
    const [[row]] = await pool.query('SELECT phone, address, first_name_th FROM public.students WHERE id = $1', [users.s1.student]);
    assert.deepEqual(row, { phone: '0820000000', address: 'ที่อยู่เดิม', first_name_th: 'ทดสอบ' });
    await ok(409, 'PUT', path, 's1', { phone: '0830000000', expectedUpdatedAt: first.updatedAt });
    await ok(400, 'PUT', path, 's1', { phone: 'abc' });
    for (const body of [{ role: 'admin' }, { password: 'NewPassword1' }, { email: 'x@example.test' }, { isActive: false }]) await ok(403, 'PUT', path, 's1', body);
    await ok(403, 'PUT', path, 's2', { phone: '0830000000' });
    await ok(403, 'PUT', path, 'advisor', { phone: '0830000000' });
    await ok(200, 'PUT', path, 'admin', { prefix: 'นาย', name: 'ทดสอบ นามสกุลใหม่', department: 'เทคโนโลยีคอมพิวเตอร์และดิจิทัล' });
    await ok(200, 'PUT', path, 'admin', { department_id: 1 });
    await ok(403, 'PUT', `/users/${users.advisor.id}`, 'advisor', { phone: '0830000000' });
  });

  test('คำร้อง: ยื่น อ่าน แก้ไข ตามสิทธิ์', async () => {
    for (const as of ['s1', 's2', 's3']) requests[as] = await submit(as);
    await ok(403, 'POST', '/requests', 's1', { studentId: users.s2.code, company: 'x' });
    assert.deepEqual((await ok(200, 'GET', '/requests', 's1')).data.map((row) => row.id), [requests.s1]);
    await ok(200, 'GET', `/requests/${requests.s1}`, 's1');
    await ok(403, 'GET', `/requests/${requests.s1}`, 's2');
    await ok(200, 'GET', `/requests?department=${encodeURIComponent(users.s1.department.name)}&search=${users.s1.code}`, 'advisor');
    await ok(200, 'GET', '/requests?status=all', 'admin');
    await ok(200, 'PUT', `/requests/${requests.s1}`, 's1', { position: 'ผู้ช่วยนักพัฒนา' });
    await ok(403, 'PATCH', `/requests/${requests.s1}/status`, 's1', { status: 'อนุมัติแล้ว' });
    await ok(404, 'GET', '/requests/99999999', 'admin');
    const bad = await call('GET', '/requests/abc', 'admin');
    assert.ok([400, 404].includes(bad.status));
    for (const as of ['s1', 's2', 's3']) {
      await ok(200, 'PATCH', `/requests/${requests[as]}/status`, 'admin', { status: 'ออกฝึกงาน', startDate: day(-30), endDate: day(30), dispatchLetter: { url: '/uploads/x.pdf' } });
    }
    await ok(200, 'PATCH', `/requests/${requests.s1}/internship-period`, 'admin', { startDate: day(-30), endDate: day(30), internship_start_date: day(-30), internship_end_date: day(30) });
    await ok(200, 'PATCH', '/requests/batch/internship-period', 'admin', { ids: [requests.s1, requests.s2], startDate: day(-30), endDate: day(30), internship_start_date: day(-30), internship_end_date: day(30) });
    await ok(200, 'PATCH', '/requests/batch/status', 'admin', { ids: [requests.s1, requests.s2], status: 'ออกฝึกงาน' });
    const saved = (await ok(200, 'GET', `/requests/${requests.s1}`, 'admin')).data;
    assert.deepEqual([saved.internship_start_date, saved.dispatchLetter.url, saved.studentId], [day(-30), '/uploads/x.pdf', users.s1.code]);
    const student = (await ok(200, 'GET', `/users?role=student&search=${users.s1.code}`, 'admin')).data[0];
    assert.equal(student.latest_request_status, 'ออกฝึกงาน');
  });

  test('อาจารย์เห็นและจัดการเฉพาะนักศึกษาในความรับผิดชอบ', async () => {
    const list = async (as) => (await ok(200, 'GET', '/requests', as)).data.map((row) => row.id);
    const advisor = await list('advisor');
    assert.deepEqual([advisor.includes(requests.s1), advisor.includes(requests.s2), advisor.includes(requests.s3)], [true, true, false]);
    assert.deepEqual((await list('other')).filter((id) => Object.values(requests).includes(id)), [requests.s3]);
    const path = `/requests/${requests.s3}`;
    await ok(200, 'GET', path, 'other');
    await ok(403, 'GET', path, 'advisor');
    await ok(403, 'PATCH', `${path}/status`, 'advisor', { status: 'ปฏิเสธ' });
    await ok(403, 'PUT', path, 'advisor', { company: 'x' });
    await ok(403, 'PUT', `/requests/${requests.s1}`, 'advisor', { studentId: users.s3.code });
    await ok(403, 'POST', '/requests', 'advisor', { studentId: users.s3.code, company: 'x' });
    await ok(403, 'POST', `${path}/supervision-documents`, 'advisor', { document_name: 'x', data_url: PNG });
    await ok(403, 'GET', `/evaluations/request/${requests.s3}`, 'advisor');
    await ok(403, 'GET', `/advisor-evaluations/request/${requests.s3}`, 'advisor');
    await ok(403, 'POST', '/internship/status-notify', 'advisor', { studentId: users.s3.code, status: 'x' });
    for (const suffix of ['', '/student-profile']) await ok(403, 'GET', `/users/${users.s3.id}${suffix}`, 'advisor');
    await ok(200, 'GET', `/users/${users.other.id}`, 'advisor');
    assert.equal((await ok(200, 'GET', `/users?role=student&search=${users.s3.code}`, 'advisor')).data.length, 0);
    assert.equal((await ok(200, 'GET', `/users/students/paged?q=${users.s3.code}`, 'advisor')).meta.total, 0);
    assert.equal((await ok(200, 'GET', `/checkins?studentId=${users.s3.code}`, 'advisor')).data.length, 0);
    await ok(403, 'POST', '/checkins', 'advisor', { studentId: users.s3.code, date: day(-1), status: 'present' });
    const { findAdvisorsOfInternship } = require('../src/utils/oversight');
    const ids = (await findAdvisorsOfInternship(requests.s3)).map((row) => row.id);
    assert.deepEqual([ids.includes(users.other.id), ids.includes(users.advisor.id), ids.includes(users.admin.id)], [true, false, false]);

    // ที่ปรึกษาหมู่เรียนในทะเบียนวิชาการเห็นนักศึกษาของหมู่ แม้อยู่คนละสาขา
    const organization = users.other.department.organization_id;
    const [[cohort]] = await pool.query(
      "INSERT INTO academic.student_cohorts (id, organization_id, department_id, section_code, advisor_name, advisor_person_id) VALUES (gen_random_uuid(), $1, $1, $2, 'ที่ปรึกษา สมมติ', $3) RETURNING id",
      [organization, `T${users.s3.code}`, users.advisor.person]);
    const [[member]] = await pool.query("INSERT INTO academic.cohort_students (id, organization_id, cohort_id, student_code, first_name) VALUES (gen_random_uuid(), $1, $2, $3, 'ทดสอบ') RETURNING id", [organization, cohort.id, users.s3.code]);
    await pool.query("INSERT INTO public.cohort_student_links (cohort_student_id, student_id, match_method) VALUES ($1, $2, 'code_and_name')", [member.id, users.s3.student]);
    await ok(200, 'GET', path, 'advisor');
    await pool.query('UPDATE academic.student_cohorts SET advisor_person_id = NULL WHERE id = $1', [cohort.id]);
    await ok(403, 'GET', path, 'advisor');
  });

  test('อาจารย์เปลี่ยนสถานะได้เฉพาะขั้นของอาจารย์', async () => {
    const { data } = await ok(201, 'POST', '/requests', 's2', { studentId: users.s2.code, company: 'x' });
    const path = `/requests/${data.id}`;
    const set = (status) => pool.query('UPDATE coop.internships SET status = $1 WHERE id = $2', [status, data.id]);
    const current = async () => (await pool.query('SELECT status, advisor_comment, dispatch_letter FROM coop.internships WHERE id = $1', [data.id]))[0][0];
    const waiting = 'รออาจารย์ที่ปรึกษาอนุมัติ';
    for (const status of ['อนุมัติแล้ว', 'ออกฝึกงาน', 'รอสถานประกอบการตอบรับ', 'ฝึกงานเสร็จแล้ว', 'ไม่อนุมัติ (Admin)', 'อะไรก็ได้', undefined, '']) {
      await ok(403, 'PATCH', `${path}/status`, 'advisor', { status });
      if (status) await ok(403, 'PUT', path, 'advisor', { status });
    }
    for (const extra of [{ dispatchLetter: { url: 'x' } }, { startDate: day(0) }, { admin_comment: 'x' }, { company_email: 'x@example.test' }]) {
      await ok(403, 'PATCH', `${path}/status`, 'advisor', { status: 'รอผู้ดูแลระบบอนุมัติ', ...extra });
    }
    for (const extra of [{ dispatchLetter: { url: 'x' } }, { internship_start_date: day(0) }]) await ok(403, 'PUT', path, 'advisor', extra);
    assert.deepEqual(await current(), { status: waiting, advisor_comment: null, dispatch_letter: null });

    for (const next of ['รอผู้ดูแลระบบอนุมัติ', 'รอผู้ดูแลระบบตรวจสอบ', 'ไม่อนุมัติ (อาจารย์)']) {
      await set(waiting);
      await ok(200, 'PATCH', `${path}/status`, 'advisor', { status: next, advisor_comment: 'ความเห็น' });
      assert.deepEqual([(await current()).status, (await current()).advisor_comment], [next, 'ความเห็น']);
    }
    // ส่งต่อแล้วเป็นขั้นของเจ้าหน้าที่ อาจารย์ย้อนหรือข้ามไม่ได้ แต่แอดมินยังทำได้
    for (const from of ['รอผู้ดูแลระบบอนุมัติ', 'รอผู้ดูแลระบบตรวจสอบ', 'รอสถานประกอบการตอบรับ', 'อนุมัติแล้ว', 'รออาจารย์อนุมัติเริ่มฝึกงาน', 'ออกฝึกงาน']) {
      await set(from);
      for (const status of ['ออกฝึกงาน', 'ไม่อนุมัติ (อาจารย์)', 'ฝึกงานเสร็จแล้ว']) await ok(403, 'PATCH', `${path}/status`, 'advisor', { status });
    }
    await set('ประเมินเสร็จแล้ว');
    await ok(200, 'PATCH', `${path}/status`, 'advisor', { status: 'ฝึกงานเสร็จแล้ว' });
    await ok(200, 'PATCH', `${path}/status`, 'admin', { status: 'อนุมัติแล้ว' });
    await ok(200, 'DELETE', path, 'admin');
  });

  test('อีเมลแจ้งสถานะ: ผู้รับมาจากฐานข้อมูลเท่านั้น', async () => {
    const send = (status, as, body) => ok(status, 'POST', '/internship/status-notify', as, { status: 'ทดสอบ', ...body });
    const printed = [];
    const log = console.log;
    console.log = (...args) => printed.push(args.join(' '));
    try {
      for (const as of ['admin', 'office', 'advisor', 's1']) {
        await send(400, as, { to: 'outsider@example.test' });
        await send(400, as, { to: 'outsider@example.test', studentId: users.s1.code, requestId: requests.s1 });
      }
      await send(400, 'advisor', {});
      await send(400, 'admin', { requestId: requests.s1, studentId: users.s2.code });
      await send(404, 'admin', { studentId: '0000000000' });
      await send(404, 'admin', { requestId: 99999999 });
      await send(403, 'advisor', { requestId: requests.s3 });
      await send(403, 's1', { requestId: requests.s2 });
      await send(200, 'advisor', { requestId: requests.s1 });
    } finally {
      console.log = log;
    }
    assert.ok(!printed.join('\n').includes('outsider@example.test'));
    assert.ok(printed.join('\n').includes(`${users.s1.username}@example.test`));
  });

  test('รายชื่อนักศึกษาของบริษัท: สาธารณะเห็นแค่จำนวน', async () => {
    const path = `/public/companies/${encodeURIComponent('บริษัททดสอบ s1')}/students`;
    await ok(401, 'GET', path);
    await ok(403, 'GET', path, 's1');
    const codes = async (as) => (await ok(200, 'GET', path, as)).data.map((row) => row.studentId);
    for (const as of ['admin', 'office', 'advisor']) assert.ok((await codes(as)).includes(users.s1.code));
    assert.ok(!(await codes('other')).includes(users.s1.code));
    const listed = await ok(200, 'GET', '/public/companies');
    assert.ok(listed.data.find((row) => row.name === 'บริษัททดสอบ s1').studentCount >= 1);
    const text = JSON.stringify(listed);
    assert.ok(!/student(Id|Name)/.test(text) && ['s1', 's2', 's3'].every((as) => !text.includes(users[as].code)));
  });

  test('เจ้าหน้าที่จัดการคำร้อง: จัดการคำร้องได้ทั้งหมด แต่ตั้งค่าระบบและลบไม่ได้', async () => {
    const path = `/requests/${requests.s2}`;
    const all = (await ok(200, 'GET', '/requests', 'office')).data.map((row) => row.id);
    for (const id of Object.values(requests)) assert.ok(all.includes(id));
    await ok(200, 'PATCH', `${path}/status`, 'office', { status: 'ออกฝึกงาน', startDate: day(-30), endDate: day(30), evaluatorEmail: 'boss@example.test', comment: 'ตรวจแล้ว' });
    assert.equal((await ok(200, 'GET', path, 'office')).data.admin_comment, 'ตรวจแล้ว');
    await ok(200, 'PATCH', '/requests/batch/status', 'office', { ids: [requests.s2], status: 'ออกฝึกงาน' });
    await ok(200, 'PATCH', `${path}/internship-period`, 'office', { startDate: day(-30), endDate: day(30), internship_start_date: day(-30), internship_end_date: day(30) });
    await ok(200, 'GET', '/payments', 'office');
    await ok(200, 'GET', '/relocations', 'office');
    await ok(200, 'GET', `/users/${users.s2.id}/student-profile`, 'office');
    for (const [method, target, body] of [
      ['DELETE', path], ['POST', '/admin/delete-student-data', {}], ['GET', '/settings'], ['PUT', '/settings/x', { value: '1' }], ['GET', '/banners'],
      ['POST', '/public/companies', { name: 'x' }], ['POST', '/admin/holidays', { date: '2030-01-02', name: 'x' }], ['POST', '/admin/internship-rounds', {}], ['POST', '/admin/evaluation-rounds', {}],
      ['GET', '/evaluations/analytics'], ['GET', `/admin/requests/${requests.s2}/evaluation-link`], ['GET', `/evaluations/request/${requests.s2}`],
      ['POST', '/supervisions', { requestIds: [requests.s2] }], ['POST', '/checkins', { studentId: users.s2.code, date: day(-1) }], ['POST', '/payments', { studentId: users.s2.code }],
      ['PATCH', '/payments/1/approve'], ['PUT', `/users/${users.s2.id}`, { phone: '0830000000' }],
    ]) await ok(403, method, target, 'office', body);
  });

  test('คำร้อง: นักศึกษาตั้งค่าของเจ้าหน้าที่เองไม่ได้ และแก้คำร้องที่ล็อกแล้วไม่ได้', async () => {
    const waiting = 'รออาจารย์ที่ปรึกษาอนุมัติ';
    const { data } = await ok(201, 'POST', '/requests', 's2', {
      studentId: users.s2.code, company: 'x', status: 'อนุมัติแล้ว', details: { description: 'd', companyResponseToken: 'forged', companyResponse: {} },
    });
    const path = `/requests/${data.id}`;
    const stored = async () => (await pool.query('SELECT status, company_name, details FROM coop.internships WHERE id = $1', [data.id]))[0][0];
    assert.deepEqual(await stored(), { status: waiting, company_name: 'x', details: { description: 'd' } });
    await ok(403, 'PATCH', `/public/requests/${data.id}/status?responseToken=forged`, null, { status: 'ปฏิเสธ' });
    for (const body of [{ status: 'อนุมัติแล้ว' }, { dispatchLetter: 'x' }, { internship_start_date: '2026-01-01' }, { evaluator_email: 'me@example.test' }, { admin_comment: 'ok' }, { studentId: users.s1.code }]) {
      await ok(403, 'PUT', path, 's2', { company: 'y', ...body });
    }
    await ok(401, 'PUT', path, null, { company: 'y' });
    await ok(200, 'PUT', path, 's2', { company: 'ใหม่', status: waiting, details: { description: 'งาน', companyResponseToken: 'forged', evaluatorEmail: 'me@example.test' } });
    assert.deepEqual(await stored(), { status: waiting, company_name: 'ใหม่', details: { description: 'งาน' } });
    await ok(403, 'PUT', path, 'advisor', { evaluator_email: 'x@example.test' });
    await ok(200, 'PUT', path, 'admin', { company: 'ง', evaluator_email: 'boss@example.test', internship_start_date: day(-1), internship_end_date: '' });
    await ok(200, 'PATCH', `${path}/status`, 'admin', { status: 'อนุมัติแล้ว' });
    await ok(403, 'PUT', path, 's2', { company: 'z' });
    await ok(200, 'DELETE', path, 'admin');
  });

  test('สถานประกอบการตอบรับด้วยลิงก์ token โดยไม่มีบัญชี', async () => {
    const id = requests.s3;
    await pool.query("UPDATE coop.internships SET status = 'รอสถานประกอบการตอบรับ' WHERE id = $1", [id]);
    const { data } = await ok(200, 'POST', `/requests/${id}/response-qr`, 'admin');
    const token = new URL(data.responseUrl, 'http://x').searchParams.get('responseToken');
    const [[{ before }]] = await pool.query('SELECT count(*) AS before FROM iam.accounts');
    assert.ok([401, 403].includes((await call('GET', `/public/requests/${id}?responseToken=wrong`)).status));
    await ok(200, 'GET', `/public/requests/${id}?responseToken=${token}`);
    // ไม่อนุญาตให้ส่งสถานะมั่วหรือสถานะข้ามขั้นตอนผ่านลิงก์สาธารณะ (ต้องได้ 400 และโทเค็นยังไม่ถูกใช้)
    for (const invalid of [
      { status: 'อนุมัติแล้ว' },
      { status: 'ออกฝึกงาน' },
      { status: 'สถานะมั่ว' },
      { status: '' },
      {},
      { status: 'ปฏิเสธ', statusCode: 'COMPANY_ACCEPTED' },
      { status: 'สถานประกอบการตอบรับแล้ว', statusCode: 'COMPANY_REJECTED' },
      { status: 'สถานประกอบการตอบรับแล้ว', statusCode: 'INVALID_CODE' },
    ]) {
      await ok(400, 'PATCH', `/public/requests/${id}/status?responseToken=${token}`, null, invalid);
    }
    await ok(200, 'PATCH', `/public/requests/${id}/status?responseToken=${token}`, null, { status: 'สถานประกอบการตอบรับแล้ว', statusCode: 'COMPANY_ACCEPTED', signature: PNG, signerName: 'พี่เลี้ยง สมมติ', signerPosition: 'หัวหน้า', acceptanceDocument: { fileName: 'a.png', dataUrl: PNG } });
    // บริษัทเปิดเอกสารที่ตัวเองแนบได้จากหน้าผลลัพธ์ จนกว่าลิงก์จะหมดอายุ
    const [[{ file }]] = await pool.query("SELECT details #>> '{acceptanceDocument,url}' AS file FROM coop.internships WHERE id = $1", [id]);
    for (const [query, as, status] of [['', null, 401], [`?token=${token}`, null, 200], ['', 's3', 200], ['', 's1', 403]]) assert.equal((await open(file, as, query)).status, status);
    await ok(403, 'GET', `/public/requests/${id}?responseToken=${token}`); // ใช้ได้ครั้งเดียว
    // ทดสอบสถานประกอบการปฏิเสธผ่านลิงก์ใหม่ (ไม่ต้องเซ็น)
    const rejectId = await submit('s2');
    await pool.query("UPDATE coop.internships SET status = 'รอสถานประกอบการตอบรับ' WHERE id = $1", [rejectId]);
    const { data: rejectQr } = await ok(200, 'POST', `/requests/${rejectId}/response-qr`, 'admin');
    const rejectToken = new URL(rejectQr.responseUrl, 'http://x').searchParams.get('responseToken');
    await ok(200, 'PATCH', `/public/requests/${rejectId}/status?responseToken=${rejectToken}`, null, { status: 'ปฏิเสธ', company_comment: 'รับครบแล้ว' });
    await ok(403, 'GET', `/public/requests/${rejectId}?responseToken=${rejectToken}`); // ใช้ได้ครั้งเดียว
    const [[{ now }]] = await pool.query('SELECT count(*) AS now FROM iam.accounts');
    assert.equal(now, before);
    await ok(200, 'PATCH', `/requests/${id}/status`, 'admin', { status: 'ออกฝึกงาน' });
  });

  test('นัดนิเทศ: เฉพาะประธานสาขาของนักศึกษาและแอดมิน, คำนวณชั่วโมงและแก้เองได้', async () => {
    const visit = { date: day(-5), startTime: '09:00', endTime: '11:30', mode: 'Onsite', advisorId: users.advisor.id };
    await ok(403, 'POST', '/supervisions', 's1', { requestIds: [requests.s1], ...visit });
    await ok(403, 'POST', '/supervisions', 'advisor', { requestIds: [requests.s1], ...visit });
    await ok(403, 'POST', '/supervisions', 'chair', { requestIds: [requests.s1, requests.s3], ...visit }); // s3 อยู่ต่างสาขา
    for (const wrong of [{ date: '' }, { date: day(90) }, { endTime: '08:00' }, { endTime: '' }, { hours: 30 }, { mode: 'x' }, { advisorId: users.s2.id }, { advisorId: '' }]) {
      await ok(400, 'POST', '/supervisions', 'chair', { requestIds: [requests.s1], ...visit, ...wrong });
    }
    const [one] = (await ok(201, 'POST', '/supervisions', 'chair', { requestIds: [requests.s1], ...visit })).data;
    assert.deepEqual([one.hours, one.hoursSource, one.status], [2.5, 'computed', 'scheduled']);
    const manual = (await ok(200, 'PATCH', `/supervisions/${one.id}`, 'advisor', { hours: 3 })).data[0];
    assert.deepEqual([manual.hours, manual.hoursSource], [3, 'manual']);
    assert.equal((await ok(200, 'PATCH', `/supervisions/${one.id}`, 'advisor', { hours: null })).data[0].hours, 2.5);
    await ok(409, 'PATCH', `/supervisions/${one.id}`, 'advisor', { note: 'x', expectedUpdatedAt: one.updatedAt });
    await ok(403, 'PATCH', `/supervisions/${one.id}`, 'advisor', { date: day(-4) });
    await ok(403, 'PATCH', `/supervisions/${one.id}`, 'other', { note: 'x' });
  });

  test('นิเทศกลุ่มนับเวลาจริงครั้งเดียว และนับเฉพาะที่ประธานสาขา/แอดมินยืนยัน', async () => {
    const hours = async () => (await ok(200, 'GET', '/supervisions/hours', 'advisor')).data.hours;
    const group = (await ok(201, 'POST', '/supervisions', 'chair', {
      requestIds: [requests.s1, requests.s2], date: day(-3), startTime: '13:00', endTime: '15:00', mode: 'Onsite', advisorId: users.advisor.id,
    })).data;
    assert.equal(group.length, 2);
    assert.ok(group[0].visitGroupId && group[0].visitGroupId === group[1].visitGroupId);
    assert.equal(await hours(), 0);
    for (const as of ['advisor', 'other']) await ok(403, 'PATCH', `/supervisions/${group[0].id}/status`, as, { status: 'approved' });
    await ok(403, 'PATCH', `/supervisions/${group[0].id}/status`, 's1', { status: 'approved' });
    await ok(400, 'PATCH', `/supervisions/${group[0].id}/status`, 'chair', { status: 'done' });
    const approved = (await ok(200, 'PATCH', `/supervisions/${group[0].id}/status`, 'chair', { status: 'approved', applyToGroup: true })).data;
    assert.ok(approved.every((visit) => visit.status === 'approved' && visit.confirmedBy === users.chair.name));
    assert.equal(await hours(), 2);
    await ok(409, 'PATCH', `/supervisions/${group[0].id}`, 'advisor', { hours: 9 });
    await ok(200, 'PATCH', `/supervisions/${group[0].id}`, 'admin', { hours: 1.5, applyToGroup: true });
    assert.equal(await hours(), 1.5);
    await ok(200, 'PATCH', `/supervisions/${group[0].id}/status`, 'admin', { status: 'scheduled', applyToGroup: true });
    assert.equal(await hours(), 0);
    await ok(200, 'PATCH', `/supervisions/${group[0].id}/status`, 'admin', { status: 'approved', applyToGroup: true });

    const mine = (await ok(200, 'GET', '/supervisions', 'advisor')).data;
    assert.ok(mine.length >= 2 && mine.every((visit) => visit.advisorId === users.advisor.id && !visit.canConfirm));
    assert.equal((await ok(200, 'GET', '/supervisions', 'other')).data.length, 0);
    assert.ok((await ok(200, 'GET', '/supervisions?status=approved', 'chair')).data.every((visit) => visit.canConfirm && visit.status === 'approved'));
    const [[{ audited }]] = await pool.query("SELECT count(*) AS audited FROM audit.events WHERE module = 'coop' AND action = 'supervision.approved' AND resource_id = $1", [String(group[0].id)]);
    assert.equal(audited, 2);
  });

  test('ห้ามยืนยันชั่วโมงนิเทศของตัวเอง แต่ยืนยันของอาจารย์คนอื่นได้', async () => {
    const book = async (advisor, date) => (await ok(201, 'POST', '/supervisions', 'chair', { requestIds: [requests.s1], date, startTime: '09:00', endTime: '12:00', mode: 'Onsite', advisorId: users[advisor].id })).data[0].id;
    const status = (code, id, as, value) => ok(code, 'PATCH', `/supervisions/${id}/status`, as, { status: value });
    const own = await book('chair', day(-2));
    await status(403, own, 'chair', 'approved');
    await ok(403, 'PATCH', `/supervisions/${own}/status`, 'chair', { status: 'approved', applyToGroup: true });
    const shown = (await ok(200, 'GET', '/supervisions', 'chair')).data.find((visit) => visit.id === own);
    assert.deepEqual([shown.status, shown.canManage, shown.canConfirm], ['scheduled', true, false]);
    await ok(200, 'PATCH', `/supervisions/${own}`, 'chair', { hours: 2 }); // ก่อนยืนยันยังแก้ของตัวเองได้
    await status(200, own, 'admin', 'approved');
    await ok(403, 'PATCH', `/supervisions/${own}`, 'chair', { hours: 9 }); // แก้หลังยืนยัน = ยืนยันค่าใหม่เอง
    assert.equal((await ok(200, 'GET', '/supervisions/hours', 'chair')).data.hours, 2);

    const other = await book('advisor', day(-1));
    await status(200, other, 'chair', 'approved');
    await ok(403, 'PATCH', `/supervisions/${other}`, 'chair', { advisorId: users.chair.id }); // โอนรายการที่ยืนยันแล้วมาเป็นของตัวเอง
    const byAdmin = await book('admin', day(0));
    await status(403, byAdmin, 'admin', 'approved');
    await status(200, byAdmin, 'chair', 'approved');
    await assert.rejects(pool.query('UPDATE coop.supervisions SET confirmed_by_account_id = advisor_account_id WHERE id = $1', [byAdmin]), /supervisions_not_self_confirmed/);
    for (const id of [own, other, byAdmin]) { await status(200, id, 'admin', 'scheduled'); await status(200, id, 'admin', 'cancelled'); }
  });

  test('หน้าเดิมยังนัดนิเทศผ่านคำร้องได้ และแนบ/ลบเอกสารนิเทศได้', async () => {
    const path = `/requests/${requests.s3}`;
    await ok(400, 'PATCH', `${path}/appointment`, 'admin', { advisorId: users.other.id });
    const { data } = await ok(200, 'PATCH', `${path}/appointment`, 'admin', { advisorId: users.other.id, supervision_date: day(-1), supervision_type: 'Online', note: 'ห้องประชุม' });
    assert.deepEqual([data.supervisionAppointment.date, data.supervisionAppointment.mode, data.supervisionAppointment.advisorId, data.supervisionAppointment.status], [day(-1), 'Online', users.other.id, 'scheduled']);
    const { data: doc } = await ok(201, 'POST', `${path}/supervision-documents`, 'other', { document_name: 'ภาพนิเทศ', data_url: PNG });
    assert.equal((await ok(200, 'GET', path, 'other')).data.supervisionAppointment.documents.length, 1);
    // เอกสารส่วนตัว: เจ้าของ อาจารย์ที่ดูแล และแอดมิน/เจ้าหน้าที่เท่านั้น ทั้งทาง /uploads และ /files/download
    const download = `/files/download?key=${encodeURIComponent(doc.url)}`;
    for (const url of [doc.url, download]) {
      assert.equal((await open(url)).status, 401);
      assert.equal((await open(url, null, `${url.includes('?') ? '&' : '?'}token=wrong`)).status, 401);
      for (const as of ['s1', 'advisor']) assert.equal((await open(url, as)).status, 403, as);
      for (const as of ['s3', 'other', 'admin', 'office']) {
        const res = await open(url, as);
        assert.deepEqual([res.status, res.headers.get('cache-control')], [200, 'private, no-store']);
      }
    }
    for (const odd of [doc.url.replace('/uploads/', '/uploads/banners/%2e%2e/'), doc.url.replace('/uploads/', '/uploads/banners%2f..%2f'), doc.url.replace('supervision', 'Supervision'), `/files/download?key=${encodeURIComponent(doc.url.replace('supervision', 'Supervision'))}`, '/files/download?key=private/documents/x.pdf']) {
      assert.ok([400, 401, 404].includes((await open(odd)).status), odd);
    }
    // URL แบบ object key (SeaweedFS) ใช้กฎเจ้าของเดียวกัน: ผ่านสิทธิ์แล้วจึงถึงขั้นอ่านพื้นที่จัดเก็บ (503 = ยังไม่ได้ตั้งค่า)
    const object = '/files/download?key=private%2Fsupervision%2Fa1.png&name=x.png&disposition=inline';
    await pool.query('UPDATE coop.supervision_documents SET url = $1 WHERE id = $2', [`/api${object}`, doc.id]);
    for (const [as, status] of [[null, 401], ['s1', 403], ['advisor', 403], ['s3', 503], ['other', 503]]) assert.equal((await open(object, as)).status, status, String(as));
    await pool.query('UPDATE coop.supervision_documents SET url = $1 WHERE id = $2', [doc.url, doc.id]);
    // อาจารย์อ้างไฟล์ของคนอื่นใส่คำร้องของนักศึกษาตัวเองเพื่อขอเปิดไม่ได้
    const { data: own } = await ok(200, 'GET', `/requests/${requests.s1}`, 'chair');
    await ok(200, 'PUT', `/requests/${requests.s1}`, 'chair', { details: { ...own.details, acceptanceDocument: { url: doc.url } } });
    assert.equal((await open(doc.url, 'chair')).status, 403);
    await ok(200, 'DELETE', `${path}/supervision-documents/${doc.id}`, 'other');
    assert.equal((await ok(200, 'GET', path, 'other')).data.supervisionAppointment.documents.length, 0);
    const inbox = (await ok(200, 'GET', '/notifications', 'other')).data;
    assert.ok(JSON.stringify(inbox).includes('ได้รับมอบหมายนิเทศนักศึกษา'));
    await ok(200, 'PATCH', '/notifications/read-all', 'other');
    await ok(200, 'GET', '/notifications/settings', 'other');
  });

  test('ประเมิน: สถานประกอบการไม่มีบัญชี, อาจารย์ที่ได้รับมอบหมายเท่านั้น, ครบสองฝ่ายปิดงาน', async () => {
    const id = requests.s3;
    const round = { title: 'รอบทดสอบ', academicYear: '2569', semester: '1', startDate: day(-10), endDate: day(10), isActive: true };
    const created = await ok(201, 'POST', '/admin/evaluation-rounds', 'admin', round);
    await ok(200, 'PUT', `/admin/evaluation-rounds/${created.data.id}`, 'admin', { ...round, title: 'รอบทดสอบ 2' });
    assert.equal((await ok(200, 'GET', '/evaluation-rounds/active')).data.title, 'รอบทดสอบ 2');
    await ok(200, 'GET', '/evaluation-rounds');
    const company = { studentId: users.s3.code, evaluatorName: 'ผู้ประเมิน สมมติ', q1: 5, q2: 4, hireFuture: 'รับ', overallScore: 90, strengths: 'ดี' };
    const linkOf = async (request) => new URL((await ok(200, 'GET', `/admin/requests/${request}/evaluation-link`, 'admin')).data.url);
    const link = await linkOf(id);
    const otherToken = (await linkOf(requests.s1)).searchParams.get('token');
    const token = link.searchParams.get('token');
    assert.ok(link.pathname.endsWith(`/public/evaluate/${id}`) && token.length >= 43 && token !== otherToken);
    assert.equal((await linkOf(id)).href, link.href); // เปิดดูซ้ำต้องไม่ทำให้ลิงก์ที่ส่งไปแล้วใช้ไม่ได้
    const read = (suffix = '', request = id) => `/public/evaluate/request/${request}${suffix}`;
    const send = (suffix = '', request = id) => `/public/evaluate/${request}${suffix}`;
    for (const [method, path] of [['GET', read], ['POST', send]]) {
      const body = method === 'POST' ? company : undefined;
      for (const missing of ['', '?token=']) await ok(401, method, path(missing), null, body);
      for (const wrong of ['?token=wrong', `?token=${otherToken}`, `?token=${token}x`, `?token=${token}&token=${token}`]) await ok(403, method, path(wrong), null, body);
      await ok(403, method, path(`?token=${token}`, 999999), null, body); // เลขคำร้องที่ไม่มีต้องตอบเหมือน token ผิด
      await ok(401, method, path(), 'admin', body); // เข้าสู่ระบบอยู่ก็ยังต้องใช้ลิงก์เต็ม
    }
    for (const as of ['s3', 'other', 'chair']) await ok(403, 'GET', `/admin/requests/${id}/evaluation-link`, as);
    for (const as of ['s3', 'other', 'admin']) assert.ok(!JSON.stringify(await ok(200, 'GET', `/requests/${id}`, as)).includes(token));
    const logged = []; const print = console.log; console.log = (...args) => logged.push(args.join(' '));
    try { await call('POST', `/admin/requests/${id}/evaluation-link/resend`, 'admin', { email: 'mentor@example.test' }); } finally { console.log = print; }
    assert.ok(logged.join().includes('token=***') && !logged.join().includes(token));
    await ok(400, 'POST', send(`?token=${token}`), null, company); // ยังไม่ถึงวันสิ้นสุดฝึกงาน
    await ok(200, 'PATCH', `/requests/${id}/internship-period`, 'admin', { startDate: day(-30), endDate: day(0), internship_start_date: day(-30), internship_end_date: day(0) });
    const { data: form } = await ok(200, 'GET', read(`?token=${token}`));
    assert.deepEqual([form.studentId, form.internship_end_date, Object.keys(form.details)], [users.s3.code, day(0), ['endDate']]);
    const sent = await Promise.all([1, 2].map(() => call('POST', send(`?token=${token}`), null, company)));
    assert.deepEqual(sent.map((res) => res.status).sort(), [201, 409]); // กดส่งซ้ำพร้อมกันบันทึกครั้งเดียว
    assert.equal((await ok(200, 'GET', read(`?token=${token}`))).evaluated, true);
    await ok(403, 'GET', `/evaluations/request/${id}`, 's3');
    await ok(200, 'GET', `/evaluations/request/${id}`, 'other');
    await ok(403, 'POST', `/advisor-evaluations/request/${id}`, 'advisor', { c1: 5 });
    await ok(201, 'POST', `/advisor-evaluations/request/${id}`, 'other', { c1: 5, s1: 4, companyComments: 'ดี', studentComments: 'ดี' });
    const [[row]] = await pool.query('SELECT e.advisor_account_id, e.supervision_id IS NOT NULL AS linked, i.status FROM coop.supervision_evaluations e JOIN coop.internships i ON i.id = e.internship_id WHERE i.id = $1', [id]);
    assert.deepEqual([row.advisor_account_id, Boolean(row.linked), row.status], [users.other.id, true, 'ฝึกงานเสร็จแล้ว']);
    await ok(200, 'GET', `/advisor-evaluations/request/${id}`, 'admin');
    await ok(200, 'GET', '/evaluations/analytics', 'admin');
    await ok(409, 'PATCH', `/requests/${id}/appointment`, 'admin', { advisorId: users.advisor.id, date: day(-1) });
    await ok(200, 'DELETE', `/admin/evaluation-rounds/${created.data.id}`, 'admin');
  });

  test('เช็คชื่อ ชำระเงิน และข้อมูลสาธารณะ', async () => {
    const code = users.s1.code;
    await ok(400, 'POST', '/checkins', 's1', { studentId: code, date: day(-1), status: 'present' });
    const { data } = await ok(201, 'POST', '/checkins', 's1', { studentId: code, date: day(-1), status: 'present', supervisorSignature: PNG, supervisorName: 'พี่เลี้ยง' });
    await ok(409, 'POST', '/checkins', 's1', { studentId: code, date: day(-1), status: 'present', supervisorSignature: PNG });
    assert.equal(data.date, day(-1));
    await ok(200, 'GET', `/checkins?studentId=${code}`, 's1');
    await ok(200, 'GET', '/checkins/overview', 'advisor');
    await ok(200, 'GET', `/checkins/${data.id}`, 's1');
    // นักศึกษาคนอื่นและอาจารย์นอกความรับผิดชอบอ่านหรือเซ็นไม่ได้
    assert.equal((await ok(200, 'GET', `/checkins?studentId=${code}`, 's2')).data.length, 0);
    for (const as of ['s2', 'other']) {
      await ok(403, 'GET', `/checkins/${data.id}`, as);
      await ok(403, 'PATCH', '/checkins/batch-sign', as, { checkinIds: [data.id], supervisorSignature: PNG });
      await ok(403, 'PATCH', '/checkins/batch-sign', as, { studentId: code, dates: [day(-1)], supervisorSignature: PNG });
    }
    await ok(403, 'DELETE', `/checkins/${data.id}`, 'other');
    assert.ok(!(await ok(200, 'GET', '/checkins/overview', 's2')).data.some((row) => row.studentId === code));
    await ok(200, 'PUT', `/checkins/${data.id}`, 'admin', { date: day(-2), status: 'late' });
    await ok(200, 'DELETE', `/checkins/${data.id}`, 'admin');

    const pay = await ok(201, 'POST', '/payments', 's1', { studentId: code, studentName: 'ทดสอบ', date: day(0), department: 'x', slipDataUrl: PNG, slipFileName: 'slip.png' });
    await ok(200, 'GET', '/payments', 'admin');
    for (const as of ['s1', 'other', 'office']) await ok(403, 'PATCH', `/payments/${pay.data.id}/approve`, as);
    await ok(403, 'GET', `/payments/${pay.data.id}`, 'other');
    await ok(200, 'GET', `/payments/${pay.data.id}`, 'advisor');
    await ok(200, 'PATCH', `/payments/${pay.data.id}/approve`, 'admin');

    for (const path of ['/health', '/public/companies', '/public/stats', '/public/contact', '/public/banners', '/public/announcements', '/public/settings', '/holidays', '/internship-rounds', '/internship-rounds/active']) await ok(200, 'GET', path);
    const refused = await call('GET', '/public/companies', null, undefined, { Origin: 'https://evil.example' });
    assert.equal(refused.status, 403);
  });

  test('ข่าวจากแหล่งเดียวกับ profile: เฉพาะที่เผยแพร่ใน coop, ปักหมุด/เรียง/ซ่อนเฉพาะ coop และแก้เนื้อหาไม่ได้', async () => {
    const make = async (title, extra = {}) => {
      const row = { status: 'published', systems: ['coop'], roles: ['all'], pinned: false, publish: null, expire: null, ...extra };
      const [[{ id }]] = await pool.query(
        `INSERT INTO student_app.news_events (title, description, summary, content, type, category, target_type, target_systems, target_roles, status, is_published, is_pinned, publish_at, expire_at, image_url, attachments, notified_at, updated_at)
         VALUES ($1, 'ก', 'สรุป', '<p>ก</p>', 'ด่วน', 'ด่วน', 'all', $2, $3, $4, $5, $6, now() + $7::interval, now() + $8::interval, '/uploads/news/a.png', $9, now(), now()) RETURNING id`,
        [title, row.systems, row.roles, row.status, row.status === 'published', row.pinned, row.publish, row.expire, JSON.stringify([{ url: '/uploads/news/b.pdf', name: 'ประกาศ 1.pdf' }])]);
      return id;
    };
    const pinned = await make('ปักหมุด', { publish: '-2 days' });
    const both = await make('สองระบบ', { systems: ['profile', 'coop'] });
    const advisors = await make('อาจารย์', { roles: ['advisor'] });
    const hidden = [await make('profile', { systems: ['profile'] }), await make('ร่าง', { status: 'draft' }), await make('เก็บ', { status: 'archived' }), await make('ตั้งเวลา', { publish: '1 hour' }), await make('หมดอายุ', { publish: '-2 hours', expire: '-1 hour' })];
    const list = async (as) => (await ok(200, 'GET', '/public/announcements', as)).data;
    const mine = (rows) => rows.map((row) => row.id).filter((id) => [pinned, both, advisors, ...hidden].includes(id));
    assert.deepEqual(mine(await list()), [both, pinned]);
    const display = (as, body, status = 200) => ok(status, 'PATCH', `/announcements/${pinned}/coop-display`, as, body);
    await display('advisor', { coop_is_pinned: true }, 403);
    await display('office', { coop_is_pinned: true }, 403);
    await display('admin', { coop_is_pinned: true });
    assert.equal((await pool.query('SELECT is_pinned FROM student_app.news_events WHERE id = $1', [pinned]))[0][0].is_pinned, 0);
    assert.deepEqual(mine(await list()), [pinned, both]);
    assert.deepEqual(mine(await list('s1')), [pinned, both]);
    assert.deepEqual(mine(await list('advisor')), [pinned, advisors, both]);
    assert.equal((await list())[0].content, undefined);
    for (const id of [...hidden, advisors]) await ok(404, 'GET', `/public/announcements/${id}`);
    const { data } = await ok(200, 'GET', `/public/announcements/${both}`);
    const base = 'http://127.0.0.1:3000/student-profile';
    assert.deepEqual([data.content, data.cover_image, data.attachments[0].download_url],
      ['<p>ก</p>', `${base}/uploads/news/a.png`, `${base}/api/files/download?key=${encodeURIComponent('/uploads/news/b.pdf')}&name=${encodeURIComponent('ประกาศ 1.pdf')}`]);
    await ok(403, 'PATCH', '/announcements/coop-order', 'advisor', { ids: [both] });
    await ok(400, 'PATCH', '/announcements/coop-order', 'admin', { ids: ['x'] });
    await display('admin', { coop_is_pinned: false, coop_hidden_on_home: true });
    await ok(200, 'PATCH', '/announcements/coop-order', 'admin', { ids: [advisors, pinned, both] });
    assert.deepEqual(mine(await list('advisor')), [advisors, pinned, both]);
    assert.deepEqual(mine((await ok(200, 'GET', '/public/announcements?home=1')).data), [both]);
    for (const [method, path] of [['POST', '/announcements'], ['PUT', `/announcements/${both}`], ['DELETE', `/announcements/${both}`]]) await ok(404, method, path, 'admin', { title: 'x', content: 'x' });
  });

  test('ข้อมูลที่แอดมินดูแล: บริษัท แบนเนอร์ วันหยุด รอบฝึก ค่าระบบ', async () => {
    const name = `บริษัททดสอบ ${users.admin.id}`;
    await ok(401, 'POST', '/public/companies', null, { name });
    await ok(403, 'POST', '/public/companies', 'advisor', { name });
    const company = await ok(201, 'POST', '/public/companies', 'admin', { name, address: 'ศรีสะเกษ', departments: ['วิทยาการคอมพิวเตอร์'] });
    const companyId = company.data?.id ?? (await pool.query('SELECT id FROM coop.companies WHERE name = $1', [name]))[0][0].id;
    await ok(200, 'PUT', `/public/companies/${companyId}`, 'admin', { name, phone: '045000000' });
    await ok(200, 'POST', '/public/companies/import', 'admin', { companies: [{ name }, { name: `${name} 2` }] });
    await ok(200, 'DELETE', `/public/companies/${companyId}`, 'admin');

    const banner = await ok(201, 'POST', '/banners', 'admin', { title: 'แบนเนอร์ทดสอบ', image_url: 'https://example.test/a.png' });
    await ok(200, 'PUT', `/banners/${banner.data.id}`, 'admin', { title: 'แบนเนอร์ทดสอบ 2', image_url: 'https://example.test/a.png' });
    await ok(200, 'PATCH', `/banners/${banner.data.id}/toggle`, 'admin');
    await ok(200, 'GET', '/banners', 'admin');
    const picture = await ok(201, 'POST', '/banners', 'admin', { title: 'แบนเนอร์มีรูป', image_base64: PNG });
    const [[{ image_url: image }]] = await pool.query('SELECT image_url FROM coop.banners WHERE id = $1', [picture.data.id]);
    for (const url of [image, `/files/download?key=${encodeURIComponent(image)}`]) {
      const res = await open(url);
      assert.deepEqual([image.startsWith('/uploads/banners/'), res.status, res.headers.get('cache-control')], [true, 200, 'public, max-age=3600']);
    }
    await ok(200, 'DELETE', `/banners/${picture.data.id}`, 'admin');
    await ok(200, 'DELETE', `/banners/${banner.data.id}`, 'admin');

    const holiday = await ok(201, 'POST', '/admin/holidays', 'admin', { date: '2030-01-02', holiday_date: '2030-01-02', name: 'วันหยุดทดสอบ', title: 'วันหยุดทดสอบ' });
    await ok(200, 'DELETE', `/admin/holidays/${holiday.data.id}`, 'admin');
    const round = await ok(201, 'POST', '/admin/internship-rounds', 'admin', { title: 'รอบฝึกทดสอบ', academicYear: '2569', semester: '1', startDate: day(0), endDate: day(90), requiredHours: 450, isActive: false });
    await ok(200, 'PUT', `/admin/internship-rounds/${round.data.id}`, 'admin', { title: 'รอบฝึกทดสอบ 2', startDate: day(0), endDate: day(91) });
    await ok(200, 'GET', `/internship-rounds/preview-end-date?start=${day(0)}&hours=450`);
    await ok(200, 'DELETE', `/admin/internship-rounds/${round.data.id}`, 'admin');
    await ok(200, 'GET', '/settings', 'admin');
  });

  test('ย้ายสถานที่ฝึก: ทุกขั้นตอนด้วยลิงก์ token ไม่ต้องมีบัญชี', async () => {
    const { data } = await ok(201, 'POST', '/relocations', 's2', {
      internship_request_id: requests.s2, reason: 'ทดสอบ', new_company_name: 'บริษัทใหม่สมมติ', return_letter_data_url: PNG, mentor_name: 'หัวหน้า สมมติ', mentor_phone: '0800000000', student_signature_data_url: PNG, days_trained: 10, days_remaining: 50,
    });
    const path = `/relocations/${data.id}`;
    await ok(409, 'POST', '/relocations', 's2', { internship_request_id: requests.s2, reason: 'ซ้ำ', new_company_name: 'x', new_company_contact: 'x', student_signature_data_url: PNG });
    assert.equal((await ok(200, 'GET', `/public/relocations/token/${data.company_token}`)).data.student_id, users.s2.code);
    const returned = (await ok(200, 'GET', `/public/relocations/token/${data.company_token}`)).data.return_letter_file;
    assert.equal((await open(returned)).status, 401);
    assert.equal((await open(returned, null, `?token=${data.company_token}`)).status, 200);
    await ok(200, 'POST', `/public/relocations/token/${data.company_token}/approve`, null, { signer_name: 'ผู้ลงนาม สมมติ', signature_data_url: PNG });
    await ok(404, 'POST', `/public/relocations/token/${data.company_token}/approve`, null, { signer_name: 'ผู้ลงนาม สมมติ', signature_data_url: PNG });
    assert.ok(!(await ok(200, 'GET', '/relocations', 'other')).data.some((row) => row.id === data.id));
    for (const as of ['other', 'office']) await ok(403, 'PATCH', `${path}/advisor-review`, as, { approve: true, signature_data_url: PNG });
    await ok(200, 'PATCH', `${path}/advisor-review`, 'advisor', { approve: true, signature_data_url: PNG });
    const dean = (await ok(200, 'POST', `${path}/dean-link`, 'office')).data.token;
    const own = (await ok(200, 'GET', '/relocations', 's2')).data;
    assert.ok(own.length === 1 && !('dean_token' in own[0]) && own[0].student_id === users.s2.code);
    await ok(200, 'GET', `/public/relocations/dean/${dean}`);
    assert.equal((await open(returned, null, `?token=${data.company_token}`)).status, 401); // ลิงก์บริษัทเดิมใช้ไปแล้ว
    assert.equal((await open(returned, null, `?token=${dean}`)).status, 200);
    await ok(200, 'POST', `/public/relocations/dean/${dean}/approve`, null, { decision: 'allow', signature_data_url: PNG });
    await ok(200, 'PATCH', `${path}/training-dates`, 'office', { new_start_date: day(1), new_end_date: day(60) });
    const letter = (await ok(200, 'PATCH', `${path}/request-letter`, 'admin', { file_data_url: PNG, new_start_date: day(1), new_end_date: day(60) })).data;
    await ok(200, 'GET', `${path}/acceptance-link`, 'admin');
    await ok(200, 'GET', `/public/relocations/acceptance/${letter.acceptance_token}`);
    assert.equal((await open(letter.new_request_letter_file, null, `?token=${letter.acceptance_token}`)).status, 200);
    assert.equal((await open(returned, null, `?token=${letter.acceptance_token}`)).status, 401); // เปิดได้เฉพาะเอกสารของหน้านั้น
    for (const [as, status] of [['s2', 200], ['advisor', 200], ['s1', 403], ['other', 403]]) assert.equal((await open(returned, as)).status, status, as);
    await ok(200, 'POST', `/public/relocations/acceptance/${letter.acceptance_token}/respond`, null, { decision: 'accept', signer_name: 'ผู้รับ สมมติ' });
    assert.equal((await ok(200, 'PATCH', `${path}/dispatch-letter`, 'admin', { file_data_url: PNG })).data.status, 'completed');
    assert.equal((await ok(200, 'GET', '/requests', 's2')).data[0].active_company_name, 'บริษัทใหม่สมมติ');
  });

  test('ลบ: คำร้องที่ยืนยันชั่วโมงแล้วลบไม่ได้, การลบข้อมูลไม่ลบทะเบียนนักศึกษากลาง', async () => {
    await ok(409, 'DELETE', `/requests/${requests.s1}`, 'admin');
    await ok(403, 'DELETE', `/requests/${requests.s3}`, 'other');
    await ok(200, 'DELETE', `/requests/${requests.s3}`, 'admin');
    await ok(409, 'POST', '/admin/delete-student-data', 'admin', { studentIds: [users.s1.code] });
    await ok(200, 'POST', '/admin/delete-student-data', 'admin', { studentIds: [users.s3.code], deleteUser: true });
    const [[row]] = await pool.query('SELECT s.id, a.active FROM public.students s JOIN iam.accounts a ON a.id = s.account_id WHERE s.student_code = $1', [users.s3.code]);
    assert.ok(row.id && !row.active);
    await ok(401, 'GET', '/auth/me', 's3');
  });

  test('ปิดบัญชีกลางไม่ได้ถ้าเจ้าของเป็นบุคลากรหรือมีสิทธิ์ใน ERP และไม่มีข้อมูลใดถูกลบ', async () => {
    const target = await t.addUser('mixed', { student: true });
    await t.addUser('plain', { student: true });
    const id = await submit('mixed');
    const both = { studentIds: [target.code, users.plain.code], deleteUser: true };
    const active = async () => (await pool.query('SELECT count(*) AS n FROM iam.accounts WHERE id = ANY($1) AND active', [[target.id, users.plain.id]]))[0][0].n;
    const refuse = async () => {
      const { message } = await ok(409, 'POST', '/admin/delete-student-data', 'admin', both);
      assert.ok(message.includes(target.code) && !message.includes(users.plain.code) && message.includes('LASC ERP'));
      assert.equal(await active(), 2);
      await ok(200, 'GET', `/requests/${id}`, 'admin');
    };
    for (const [module, role] of [['leave', 'office_staff'], ['coop', 'coop_staff']]) {
      const [[grant]] = await pool.query("INSERT INTO iam.role_grants (id, account_id, module, role, organization_id, provenance) VALUES (gen_random_uuid(), $1, $2, $3, $4, '{}') RETURNING id", [target.id, module, role, target.department.faculty_id]);
      await refuse();
      await pool.query('UPDATE iam.role_grants SET revoked_at = now() WHERE id = $1', [grant.id]);
    }
    await pool.query("INSERT INTO core.memberships (id, person_id, organization_id, kind, valid_from, source) VALUES (gen_random_uuid(), $1, $2, 'staff', '2020-01-01', '{}')", [target.person, target.department.organization_id]);
    await refuse();
    await ok(200, 'POST', '/admin/delete-student-data', 'admin', { studentIds: [target.code] }); // ลบเฉพาะข้อมูลฝึกงานยังทำได้
    await pool.query("UPDATE core.memberships SET valid_to = '2020-02-01' WHERE person_id = $1", [target.person]);
    await ok(200, 'POST', '/admin/delete-student-data', 'admin', both);
    assert.equal(await active(), 0);
  });
});
