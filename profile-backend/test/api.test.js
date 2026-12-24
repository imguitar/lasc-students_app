const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { skip, start } = require('./support');

describe('profile API บน PostgreSQL กลาง', { skip }, () => {
  let t; let call; let users;
  const ok = async (...args) => {
    const res = await call(...args);
    assert.ok(res.status < 300, `${args[0]} ${args[1]} → ${res.status} ${res.body?.message || res.text.slice(0, 200)}`);
    return res.body;
  };
  const refused = async (status, ...args) => {
    const res = await call(...args);
    assert.equal(res.status, status, `${args[0]} ${args[1]} → ${res.status} ${res.body?.message || ''}`);
    return res.body;
  };
  const file = (name, content, type = 'image/png', field = 'file', extra = {}) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(extra)) form.append(key, value);
    form.append(field, new Blob([content], { type }), name);
    return form;
  };

  const newsBody = { title: 'ข่าว', content: '<p>รายละเอียด</p>', category: 'ประชาสัมพันธ์', target_systems: ['profile'], target_roles: ['all'], status: 'published' };

  before(async () => {
    t = await start();
    ({ call, users } = t);
    await t.addUser('admin', { staff: true, grant: ['iam', 'iam_admin'] });
    // แอดมินของ profile กำหนดแยกใน profile.staff_roles ไม่ได้มาจากสิทธิ์แอดมินของ lasc-erp
    await t.prisma.$executeRaw`INSERT INTO profile.staff_roles (account_id, role) VALUES (${users.admin.id}, 'admin')`;
    await t.addUser('chair', { staff: true, grant: ['academic', 'program_chair'] });
    await t.addUser('advisor', { staff: true });
    await t.addUser('other', { staff: true, department: 1 });
    await t.addUser('student', { student: true });
    await t.addUser('friend', { student: true });
    await t.addUser('outsider', { student: true, department: 1 });
    await t.addUser('nobody', {});
    await t.addUser('coop', { staff: true, grant: ['coop', 'coop_admin'] });
  });
  after(() => t?.stop());

  test('เข้าสู่ระบบ: ใช้เซสชัน lasc-erp, บทบาทคำนวณจากสิทธิ์จริง', async () => {
    await refused(401, 'GET', '/auth/me');
    await refused(401, 'GET', '/auth/me', 'nobody');
    for (const [key, role] of [['admin', 'admin'], ['advisor', 'advisor'], ['student', 'student']]) {
      const { data } = await ok('GET', '/auth/me', key);
      assert.equal(data.role, role);
      assert.equal(data.username, users[key].code);
      assert.equal(data.profile.profile_id, data.username);
      assert.ok(data.firstName);
    }
    // หน้าเว็บใช้ student_id นี้เรียก /students/:id/... ของตัวเอง
    const me = (await ok('GET', '/auth/me', 'student')).data;
    assert.equal(me.student_id, users.student.code);
    for (const page of ['resume', 'projects']) await ok('GET', `/students/${me.student_id}/${page}`, 'student');
    assert.equal((await ok('GET', '/auth/me', 'chair')).data.student_id, null);
    assert.equal((await ok('GET', '/auth/me', 'chair')).data.is_department_head, true);
    assert.equal((await ok('GET', '/auth/me', 'advisor')).data.is_department_head, false);

    const login = await call('GET', '/auth/login?to=/projects');
    assert.equal(login.status, 302);
    assert.match(login.headers.get('location'), /\/api\/student-apps\/open\?to=http.*%2Fstudent-profile%2Fprojects$/);
    for (const to of ['//evil.test', 'https://evil.test', '/\\evil.test']) {
      assert.ok(!(await call('GET', `/auth/login?to=${encodeURIComponent(to)}`)).headers.get('location').includes('evil'));
    }
    await refused(403, 'GET', '/auth/me', 'student', undefined, { Origin: 'https://evil.test' });
    for (const route of ['/auth/register', '/auth/sso-ticket']) await refused(404, 'POST', route, 'student', {});
  });

  test('หน้าอ่านข้อมูลทั้งหมดตอบได้ทุกบทบาท', async () => {
    const pages = ['/students', '/students?type=all&search=ทดสอบ', '/students?type=alumni&department_id=DEPT-1&year=2', '/students?status=Active&department=คอมพิวเตอร์',
      `/students/${users.student.code}`, `/students/code/${users.student.code}`, `/students/${users.student.code}/skills`, `/students/${users.student.code}/educations`,
      `/students/${users.student.code}/internships`, '/alumni', '/alumni?search=a&department_id=1&employment_status=unemployed', `/alumni/${users.student.code}`,
      '/projects', '/projects?search=x&year=2568&status=draft&tags=ai', `/projects/student/${users.student.code}`, '/advisors', '/advisors?department_id=DEPT-1&search=ทดสอบ&isActive=true', '/advisors/x',
      '/dashboard/stats', '/dashboard/alumni-by-faculty', '/dashboard/alumni-by-year', '/dashboard/students-by-faculty', '/dashboard/recent-alumni', '/dashboard/awarded-projects',
      '/dashboard/student-report?year=1&department_id=DEPT-1', `/dashboard/project-report?advisor=${users.advisor.code}&department_id=DEPT-1&status=draft`, '/dashboard/contact-info',
      '/departments', '/departments?faculty_id=1', '/departments/counts', '/departments/1', '/departments/1/stats', '/faculties', '/skills', '/skills?search=j', '/student-projects', '/student-projects?search=x',
      '/news-events', '/news-events?month=1&year=2569&search=x&type=ALL', '/notifications', '/notifications?unreadOnly=true', '/notifications/unread-count', '/chat-board/rooms', '/chat-board/posts'];
    for (const as of ['admin', 'advisor', 'student']) for (const page of pages) await ok('GET', page, as);
    for (const page of ['/departments', '/faculties', '/dashboard/contact-info']) await ok('GET', page);
    for (const page of pages.slice(0, 5)) await refused(401, 'GET', page);
  });

  test('ไม่ส่งเลขบัตรประชาชนที่บุคลากรใช้เข้าระบบออกไปหน้าเว็บ', async () => {
    for (const page of ['/advisors', '/departments', '/departments/1', '/dashboard/project-report', '/news-events', '/projects']) {
      const { text } = await call('GET', page, 'student');
      assert.ok(!/"\d{13}[@"]/.test(text), page);
    }
  });

  test('ข้อมูลติดต่อ วันเกิด ที่อยู่: เห็นเฉพาะเจ้าของ แอดมิน และอาจารย์', async () => {
    const alumnus = await t.addUser('alumnus', { student: true, year: '60' });
    const alumna = await t.addUser('alumna', { student: true, year: '60' });
    // ค่าเฉพาะตัวของแต่ละคน จึงค้นใน response ดิบได้ว่าหลุดออกมาหรือไม่
    const secrets = {};
    for (const [index, key] of ['friend', 'alumnus', 'alumna'].entries()) {
      const { student, id } = users[key];
      const mark = `${t.run}${index}`;
      secrets[key] = { phone: `08${mark}7`, email: `secret-${mark}@example.test`, birth: `199${index}-02-03`, address: `ที่อยู่-${mark}`, house: `บ้าน-${mark}`, linkedin: `https://linkedin.test/${mark}` };
      const s = secrets[key];
      await t.prisma.$executeRaw`UPDATE public.students SET phone = ${s.phone}, birth_date = ${s.birth}::date, address = ${s.address}, linkedin_url = ${s.linkedin}, status = ${key === 'friend' ? 'studying' : 'graduated'} WHERE id = ${student}::uuid`;
      await t.prisma.$executeRaw`UPDATE iam.accounts SET email = ${s.email} WHERE id = ${id}`;
      await t.prisma.$executeRaw`INSERT INTO public.student_addresses (student_id, type, house_no) VALUES (${student}::uuid, 'current', ${s.house})`;
      await t.prisma.$executeRaw`INSERT INTO public.student_projects (student_id, title, updated_at) VALUES (${student}::uuid, ${`ผลงาน ${mark}`}, now())`;
    }
    assert.equal((await ok('GET', '/auth/me', 'alumnus')).data.role, 'alumni');

    const single = (code) => [`/students/${code}`, `/students/code/${code}`, `/alumni/${code}`];
    const lists = ['/students?type=all', '/students', '/students?type=alumni', '/alumni', '/student-projects', '/projects', '/dashboard/recent-alumni', '/dashboard/awarded-projects',
      '/dashboard/student-report', '/dashboard/project-report', '/departments/1', '/departments/1/stats', '/news-events', '/chat-board/rooms', '/chat-board/posts'];
    const privateKeys = ['email', 'phone', 'birth_date', 'birthDate', 'date_of_birth', 'address', 'addresses', 'contact_info'];
    const isPrivate = (record) => [...privateKeys.filter((key) => key in record), ...privateKeys.filter((key) => record.user && key in record.user)];

    for (const viewer of ['student', 'alumnus']) {
      for (const owner of ['friend', 'alumna']) {
        for (const page of [...single(users[owner].code), ...lists, `/students?type=all&search=${users[owner].code}`]) {
          const { text } = await call('GET', page, viewer);
          for (const [name, value] of Object.entries(secrets[owner])) assert.ok(!text.includes(value), `${viewer} เห็น ${name} ของ ${owner} ใน ${page}`);
        }
        for (const page of single(users[owner].code)) {
          const { data } = await ok('GET', page, viewer);
          assert.ok(data.first_name && data.last_name && data.department);
          assert.deepEqual(isPrivate(data), [], page);
        }
      }
      for (const page of ['/students?type=all', '/alumni']) {
        const others = (await ok('GET', page, viewer)).data.filter((row) => (row.student_id || row.alumni_id) !== users[viewer].code);
        assert.ok(others.length > 0);
        for (const row of others) assert.deepEqual(isPrivate(row), [], page);
      }
    }

    // เจ้าของ แอดมิน และอาจารย์เห็นครบเหมือนเดิม
    for (const [viewer, owner] of [['friend', 'friend'], ['alumnus', 'alumnus'], ['admin', 'friend'], ['advisor', 'friend'], ['admin', 'alumnus'], ['advisor', 'alumnus']]) {
      const s = secrets[owner];
      const { code } = users[owner];
      for (const kind of ['students', 'alumni']) {
        const { data } = await ok('GET', `/${kind}/${code}`, viewer);
        assert.deepEqual([data.contact_info.email, data.contact_info.phone, data.contact_info.linkedin, data.birth_date.slice(0, 10), data.addresses[0].house_no, data.user.email], [s.email, s.phone, s.linkedin, s.birth, s.house, s.email]);
      }
      const found = (await ok('GET', `/students/code/${code}`, viewer)).data;
      assert.deepEqual([found.email, found.phone], [s.email, s.phone]);
      const row = (await ok('GET', `/students?type=all&search=${code}`, viewer)).data[0];
      assert.deepEqual([row.email, row.phone], [s.email, s.phone]);
    }
    for (const viewer of ['alumnus', 'admin', 'advisor']) {
      const row = (await ok('GET', '/alumni', viewer)).data.find((item) => item.alumni_id === users.alumnus.code);
      assert.deepEqual([row.contact_info.email, row.phone, row.addresses[0].house_no], [secrets.alumnus.email, secrets.alumnus.phone, secrets.alumnus.house]);
    }
    // คืนอีเมลเดิมให้การทดสอบถัดไป
    await t.prisma.$executeRaw`UPDATE iam.accounts SET email = ${`test-friend-${t.run}@example.test`} WHERE id = ${users.friend.id}`;
  });

  test('เกรดเฉลี่ยและผลประเมินฝึกงาน: เห็นเฉพาะเจ้าของ แอดมิน และอาจารย์', async () => {
    await t.addUser('graduate', { student: true, year: '60' });
    await t.prisma.$executeRaw`UPDATE public.students SET status = 'graduated' WHERE id = ${users.graduate.student}::uuid`;
    const { code } = users.friend;
    const gpa = `3.${t.run}`;
    await ok('POST', `/students/${code}/educations`, 'friend', { level: 'มัธยม', institution_name: 'โรงเรียน', gpa });
    await ok('POST', `/students/${code}/internships`, 'friend', { company_name: 'บริษัทฝึกงาน', position: 'dev', evaluation_score: '87.25', evaluation_status: 'passed' });

    for (const viewer of ['student', 'graduate']) {
      const [education] = (await ok('GET', `/students/${code}/educations`, viewer)).data;
      assert.equal(education.institution_name, 'โรงเรียน');
      assert.ok(!('gpa' in education));
      const nested = [];
      for (const page of [`/students/${code}`, `/students/code/${code}`]) nested.push(...((await ok('GET', page, viewer)).data.internships || []));
      const rows = [...(await ok('GET', `/students/${code}/internships`, viewer)).data, ...nested];
      assert.ok(nested.length > 0);
      for (const row of rows) {
        assert.equal(row.company_name, 'บริษัทฝึกงาน');
        assert.ok(!('evaluation_score' in row) && !('evaluation_status' in row));
      }
      for (const page of ['', '/educations', '/internships']) {
        const { text } = await call('GET', `/students/${code}${page}`, viewer);
        assert.ok(!text.includes(gpa) && !text.includes('87.25'), `${viewer} ${page}`);
      }
      for (const page of ['/students?type=all', '/alumni', `/alumni/${code}`]) {
        const { text } = await call('GET', page, viewer);
        assert.ok(!text.includes(gpa) && !text.includes('87.25'), `${viewer} ${page}`);
      }
    }
    for (const viewer of ['friend', 'advisor', 'admin']) {
      assert.equal((await ok('GET', `/students/${code}/educations`, viewer)).data[0].gpa, gpa);
      const [job] = (await ok('GET', `/students/${code}/internships`, viewer)).data;
      assert.deepEqual([job.evaluation_score, job.evaluation_status], [87.25, 'passed']);
      assert.equal((await ok('GET', `/students/${code}`, viewer)).data.internships[0].evaluation_score, 87.25);
    }
  });

  test('แก้ข้อมูลนักศึกษา: ทะเบียนกลาง ค่าว่างไม่ทับ แก้ชนได้ 409', async () => {
    const path = `/students/${users.student.code}`;
    const before = (await ok('GET', path, 'student')).data;
    const { data } = await ok('PUT', path, 'student', { first_name: 'ใหม่', phone: '', bio: '   ', expected_updated_at: before.updated_at });
    assert.deepEqual([data.firstname, data.phone, data.bio], ['ใหม่', '0810000000', 'ประวัติเดิม']);
    await refused(409, 'PUT', path, 'admin', { first_name: 'ชน', expected_updated_at: before.updated_at });
    await refused(403, 'PUT', path, 'friend', { first_name: 'x' });
    await refused(400, 'PUT', path, 'admin', { graduation_year: 'abc' });
    await refused(400, 'PUT', path, 'admin', { student_status: 'unknown' });
    await refused(400, 'PUT', path, 'admin', { department_id: 'NOPE' });

    // นักศึกษาเปลี่ยนสถานะ/สาขา/อีเมลของตัวเองไม่ได้
    await ok('PUT', path, 'student', { student_status: 'graduated', department_id: 'DEPT-2', graduation_year: 2500 });
    await refused(403, 'PUT', path, 'student', { email: 'mine@example.test' });
    const [row] = await t.prisma.$queryRaw`SELECT s.status, s.graduation_year, d.id AS department, a.name, a.email FROM public.students s JOIN student_app.departments d ON d.organization_id = s.department_id JOIN iam.accounts a ON a.id = s.account_id WHERE s.id = ${users.student.student}::uuid`;
    assert.deepEqual([row.status, row.graduation_year, row.department], ['studying', null, 1]);
    assert.ok(row.name.startsWith('ใหม่'));
    assert.match(row.email, /^test-student-/);

    await ok('PUT', path, 'admin', { student_id: before.student_id, prefix: '', first_name: 'ใหม่', last_name: before.last_name, year: 1, status: 'Active', phone: '', email: `new-${t.run}@example.test`, department_id: 'DEPT-1' });
    await refused(409, 'PUT', path, 'admin', { email: `test-friend-${t.run}@example.test` });
    await refused(404, 'PUT', '/students/0000000000', 'admin', { first_name: 'x' });
  });

  test('เรซูเม่ ทักษะ การศึกษา ฝึกงาน ผลงาน: เจ้าของแก้ได้ คนอื่นแก้ไม่ได้', async () => {
    const path = `/students/${users.student.code}`;
    const resume = (await ok('GET', `${path}/resume`, 'student')).data;
    assert.equal(resume.profile.profile_id, users.student.code);
    await refused(403, 'GET', `${path}/resume`, 'friend');
    await ok('PUT', `${path}/resume`, 'student', { bio: 'ใหม่', phone: '', birth_date: '2005-01-31', current_address: { house_no: '9', province: 'ศรีสะเกษ' }, registered_address: { house_no: '1' }, expected_updated_at: resume.updated_at });
    await refused(409, 'PUT', `${path}/resume`, 'student', { bio: 'ชน', expected_updated_at: resume.updated_at });
    await ok('PUT', `${path}/resume`, 'student', { house_no: '10' });
    await refused(403, 'PUT', `${path}/resume`, 'friend', { bio: 'x' });
    const saved = (await ok('GET', `${path}/resume`, 'student')).data;
    assert.deepEqual([saved.profile.bio, saved.profile.phone, saved.profile.birth_date.slice(0, 10), saved.addresses.current.house_no], ['ใหม่', '0810000000', '2005-01-31', '10']);

    const skill = (await ok('POST', `${path}/skills`, 'student', { skill_name: `Skill ${t.run}`, level: 'advanced' })).data;
    assert.equal((await ok('POST', `${path}/skills`, 'student', { skill_name: `SKILL ${t.run}`, level: 'expert' })).data.id, skill.id);
    await refused(400, 'POST', `${path}/skills`, 'student', { skill_id: skill.skill_id, level: 'bad' });
    await refused(403, 'POST', `${path}/skills`, 'friend', { skill_id: skill.skill_id });
    await ok('DELETE', `${path}/skills/${skill.id}`, 'student');

    const education = (await ok('POST', `${path}/educations`, 'student', { level: 'มัธยม', institution_name: 'โรงเรียน', start_year: '2560', gpa: 3.5 })).data;
    await ok('PUT', `${path}/educations/${education.id}`, 'student', { major: 'วิทย์' });
    await refused(403, 'PUT', `${path}/educations/${education.id}`, 'friend', { major: 'x' });
    await refused(403, 'DELETE', `${path}/educations/${education.id}`, 'friend');
    await ok('DELETE', `${path}/educations/${education.id}`, 'student');

    const job = (await ok('POST', `${path}/internships`, 'student', { company_name: 'บริษัท', position: 'dev', start_date: '2026-01-05', hours: '300', skills_used: ['js'] })).data;
    await ok('PUT', `${path}/internships/${job.id}`, 'student', { status: 'completed', evaluation_score: '', hours: '' });
    await refused(400, 'PUT', `${path}/internships/${job.id}`, 'student', { status: 'bad' });
    await refused(403, 'DELETE', `${path}/internships/${job.id}`, 'friend');
    await ok('DELETE', `${path}/internships/${job.id}`, 'student');

    const work = (await ok('POST', `${path}/projects`, 'student', { title: 'ผลงาน', technologies: ['js'], year: '2568' })).data;
    await ok('PUT', `${path}/projects/${work.id}`, 'student', { title: 'ผลงานใหม่', year: '' });
    await refused(403, 'PUT', `${path}/projects/${work.id}`, 'friend', { title: 'x' });
    assert.equal((await ok('GET', `${path}/projects`, 'student')).count, 1);
    await ok('PUT', `${path}/resume/works`, 'student', { portfolio_work_ids: [work.id, 999999] });
    assert.deepEqual((await ok('GET', `${path}/resume/works`, 'student')).selected_ids, [work.id]);
    await ok('DELETE', `${path}/resume/works/${work.id}`, 'student');
    await ok('POST', `${path}/resume/works`, 'student', { portfolio_work_id: work.id });
    assert.equal((await ok('GET', '/student-projects?search=ผลงานใหม่', 'advisor')).data.some((p) => p.id === work.id), true);

    const uploaded = (await ok('POST', `/upload/project-file/${work.id}`, 'student', file('a.png', 'x'))).data;
    await refused(403, 'DELETE', `/upload/project-file/${uploaded.id}`, 'friend');
    assert.equal((await ok('GET', `/upload/project-files/${work.id}`, 'student')).data.length, 1);
    await ok('DELETE', `/upload/project-file/${uploaded.id}`, 'student');
    await ok('DELETE', `${path}/projects/${work.id}`, 'student');

    await ok('POST', '/upload/avatar', 'student', file('me.png', 'x', 'image/png', 'avatar', { profile_id: users.student.code }));
    await refused(403, 'POST', '/upload/avatar', 'friend', file('me.png', 'x', 'image/png', 'avatar', { profile_id: users.student.code }));
    assert.match((await ok('GET', path, 'student')).data.avatar_url, /^\/uploads\/avatars\//);
    await ok('DELETE', `/upload/avatar/${users.student.code}`, 'student');
    assert.equal((await ok('GET', path, 'student')).data.avatar_url, '');
  });

  test('โครงงาน: สร้าง ส่งขออนุมัติ และอนุมัติโดยที่ปรึกษาเท่านั้น', async () => {
    const created = (await ok('POST', '/projects', 'student', { title_th: 'โครงงานทดสอบ', advisor: users.advisor.code, co_advisors: [users.other.code], members: [users.friend.code], year: '2569', tags: ['AI'] })).data;
    assert.equal(created.main_advisor.advisor_id, users.advisor.code);
    assert.deepEqual(created.co_advisors.map((a) => a.advisor_id), [users.other.code]);
    assert.deepEqual([created.main_advisor.email, created.co_advisors[0].email], [`test-advisor-${t.run}@example.test`, `test-other-${t.run}@example.test`]);
    assert.deepEqual(created.members.map((m) => m.student_id).sort(), [users.student.code, users.friend.code].sort());
    assert.equal(created.created_by_profile_id, users.student.code);
    const path = `/projects/${created.id}`;

    await refused(403, 'PUT', path, 'outsider', { title_th: 'x' });
    await refused(403, 'PUT', path, 'advisor', { title_th: 'x' });
    await refused(400, 'PUT', `${path}/status`, 'student', { status: 'in_progress' });
    const edited = (await ok('PUT', path, 'friend', { title_th: 'โครงงานแก้ไข', members: [users.student.code, users.friend.code], advisor: users.advisor.code })).data;
    assert.equal(edited.advisors.length, 1);
    await ok('POST', `${path}/submit-approval`, 'student');
    await refused(400, 'POST', `${path}/submit-approval`, 'student');
    await refused(400, 'PUT', path, 'student', { title_th: 'x' });
    assert.ok((await ok('GET', '/projects/approval/pending', 'advisor')).data.some((p) => p.id === created.id));
    assert.ok(!(await ok('GET', '/projects/approval/pending', 'other')).data.some((p) => p.id === created.id));
    await refused(403, 'POST', `${path}/approve`, 'other');
    await refused(400, 'POST', `${path}/reject`, 'advisor', {});
    const rejected = (await ok('POST', `${path}/reject`, 'advisor', { rejection_reason: 'แก้ชื่อ' })).data;
    assert.equal(rejected.rejection_reason, 'แก้ชื่อ');
    await ok('POST', `${path}/submit-approval`, 'student');
    const approved = (await ok('POST', `${path}/approve`, 'advisor')).data;
    assert.deepEqual([approved.approval_status, approved.status, approved.approval_history.length], ['approved', 'approved', 4]);
    assert.ok(approved.approved_by.includes('ทดสอบ'));
    await ok('PUT', `${path}/status`, 'student', { status: 'in_progress' });
    await refused(403, 'PUT', `${path}/status`, 'other', { status: 'completed' });

    assert.ok((await ok('GET', `/dashboard/project-report?advisor=${users.advisor.code}`, 'admin')).data.projects.some((p) => p.id === created.id && p.advisor_name.includes('ทดสอบ')));
    assert.ok((await ok('GET', `/students/${users.friend.code}`, 'friend')).data.thesis_projects.some((p) => p.id === created.id));
    assert.equal((await ok('GET', `/students/${users.student.code}/resume`, 'student')).data.thesis_project.id, created.id);
    await refused(403, 'DELETE', path, 'student');
    await ok('DELETE', path, 'admin');
    await refused(404, 'GET', path, 'student');
  });

  test('ข่าวสาร: เห็นตามกลุ่มเป้าหมาย และแจ้งเตือนเข้ากล่องกลางเฉพาะของ profile', async () => {
    const body = { ...newsBody, title: 'ข่าวทดสอบ', event_date: '2026-12-30', end_date: '2026-12-31', start_time: '09:00' };
    await refused(403, 'POST', '/news-events', 'student', body);
    const event = (await ok('POST', '/news-events', 'advisor', body)).data;
    assert.equal(event.target_type, 'department');
    assert.ok(event.creator.first_name);
    const sees = async (as) => (await ok('GET', '/news-events?year=2569', as)).data.some((e) => e.id === event.id);
    assert.deepEqual([await sees('student'), await sees('outsider'), await sees('admin')], [true, false, true]);
    await refused(403, 'PUT', `/news-events/${event.id}`, 'other', body);
    await ok('PUT', `/news-events/${event.id}`, 'advisor', { ...body, title: 'ข่าวแก้ไข' });
    await ok('PATCH', `/news-events/${event.id}/pin`, 'advisor');
    await ok('GET', `/news-events/${event.id}`, 'student');

    // แจ้งเตือนทำงานเบื้องหลังหลังตอบกลับ
    let notices = [];
    for (let i = 0; i < 40 && !notices.length; i++) {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      notices = (await ok('GET', '/notifications', 'student')).data;
    }
    assert.equal(notices[0].type, 'news');
    assert.equal(notices[0].request_id, String(event.id));
    assert.equal((await ok('GET', '/notifications', 'outsider')).data.length, 0);
    await t.prisma.$executeRaw`INSERT INTO notification.inbox (id, account_id, type, title, message) VALUES (gen_random_uuid(), ${users.student.id}, 'coop:x', 'ของ coop', '')`;
    assert.equal((await ok('GET', '/notifications/unread-count', 'student')).unreadCount, notices.length);
    await refused(404, 'PATCH', `/notifications/${notices[0].id}/read`, 'friend');
    await refused(404, 'PATCH', '/notifications/1/read', 'student');
    await ok('PATCH', `/notifications/${notices[0].id}/read`, 'student');
    await ok('PATCH', '/notifications/read-all', 'student');
    await ok('DELETE', `/notifications/${notices[0].id}`, 'student');
    const [coop] = await t.prisma.$queryRaw`SELECT is_read FROM notification.inbox WHERE account_id = ${users.student.id} AND type = 'coop:x'`;
    assert.equal(coop.is_read, false);

    const recipients = (await ok('GET', `/news-events/${event.id}/email-recipients?target_type=specific&specific_user_ids=${users.student.id},${users.advisor.id}`, 'admin')).data;
    assert.equal(recipients.recipients.length, 2);
    await refused(403, 'GET', `/news-events/${event.id}/email-recipients`, 'advisor');
    const sent = (await ok('POST', `/news-events/${event.id}/send-email`, 'admin', { target_type: 'specific', specific_user_ids: [users.student.id] })).data;
    assert.equal(sent.total, 1);
    assert.equal((await ok('GET', `/news-events/${event.id}/email-history`, 'admin')).data.logs.length, 1);
    await ok('POST', `/news-events/${event.id}/retry-failed-email`, 'admin', {});
    // hostname เดียวกับ lasc-erp: ลิงก์ในอีเมลต้องมาจาก PROFILE_PUBLIC_URL ไม่ใช่ Origin ซึ่งไม่มี /student-profile
    const emailService = require('../services/email.service'), send = emailService.sendNewsEventEmail, links = [];
    emailService.sendNewsEventEmail = async ({ clientUrl }) => { links.push(clientUrl); return { success: true }; };
    try {
      await call('POST', `/news-events/${event.id}/send-email`, 'admin', { target_type: 'specific', specific_user_ids: [users.advisor.id] }, { Origin: 'http://127.0.0.1:3000' });
    } finally { emailService.sendNewsEventEmail = send; }
    assert.deepEqual(links, ['http://127.0.0.1:3000/student-profile']);
    await ok('PUT', `/news-events/${event.id}`, 'advisor', { status: 'draft' });
    await refused(400, 'POST', `/news-events/${event.id}/send-email`, 'admin', {});
    assert.equal(await sees('student'), false);
    await ok('DELETE', `/news-events/${event.id}`, 'advisor');
  });

  test('ข่าวชุดเดียวของ profile และ coop: ระบบปลายทาง บทบาท เวลาเผยแพร่ และสิทธิ์จัดการ', async () => {
    const make = async (as, extra) => (await ok('POST', '/news-events', as, { ...newsBody, target_type: 'all', ...extra })).data;
    const sees = async (as, id) => (await ok('GET', '/news-events', as)).data.some((row) => row.id === id);
    const coopSees = async (account, id) => (await t.prisma.$queryRaw`SELECT id FROM student_app.visible_news(${account}, 'coop')`).some((row) => row.id === id);
    const hour = (n) => new Date(Date.now() + n * 3600000).toISOString();

    const both = await make('admin', { target_systems: ['profile', 'coop'] });
    const coopOnly = await make('admin', { target_systems: ['coop'] });
    const profileOnly = await make('admin', {});
    const hidden = [await make('admin', { status: 'draft' }), await make('admin', { status: 'archived' }), await make('admin', { publish_at: hour(2) }),
      await make('admin', { publish_at: hour(-2), expire_at: hour(-1) })];
    assert.deepEqual([await sees('student', both.id), await sees('student', coopOnly.id), await sees('student', profileOnly.id)], [true, false, true]);
    assert.deepEqual([await coopSees(null, both.id), await coopSees(null, coopOnly.id), await coopSees(null, profileOnly.id)], [true, true, false]);
    for (const { id } of hidden) {
      assert.deepEqual([await sees('student', id), await sees('admin', id), await coopSees(users.student.id, id)], [false, false, false]);
      await refused(404, 'GET', `/news-events/${id}`, 'student');
      await ok('GET', `/news-events/${id}`, 'admin');
    }
    await refused(404, 'GET', `/news-events/${coopOnly.id}`, 'student');

    const staffOnly = await make('admin', { target_systems: ['profile', 'coop'], target_roles: ['advisor'] });
    assert.deepEqual([await sees('student', staffOnly.id), await sees('advisor', staffOnly.id), await coopSees(null, staffOnly.id), await coopSees(users.advisor.id, staffOnly.id)], [false, true, false, true]);
    const department = await make('admin', { target_systems: ['profile', 'coop'], target_type: 'department', department_id: t.departments[1].id });
    assert.deepEqual([await sees('outsider', department.id), await coopSees(null, department.id), await coopSees(users.outsider.id, department.id)], [true, false, true]);
    await refused(400, 'POST', '/news-events', 'admin', { ...newsBody, target_type: 'department' });

    // แจ้งเตือนเฉพาะข่าวที่แสดงใน profile แล้ว และไม่ซ้ำเมื่อแก้ไข
    const notices = async (id) => (await t.prisma.$queryRaw`SELECT count(*)::int AS n FROM notification.inbox WHERE reference_id = ${String(id)} AND account_id = ${users.student.id} AND type LIKE 'profile:%'`)[0].n;
    await ok('PUT', `/news-events/${both.id}`, 'admin', { title: 'แก้ไข' });
    await require('../controllers/newsEvent.controller').notifyLiveNews();
    for (let i = 0; i < 40 && !(await notices(both.id)); i++) await new Promise((resolve) => { setTimeout(resolve, 100); });
    assert.deepEqual([await notices(both.id), await notices(coopOnly.id), await notices(hidden[2].id)], [1, 0, 0]);
    await t.prisma.$executeRaw`UPDATE student_app.news_events SET publish_at = now() WHERE id = ${hidden[2].id}`;
    await require('../controllers/newsEvent.controller').notifyLiveNews();
    assert.equal(await notices(hidden[2].id), 1);

    // ผู้ดูแล coop จัดการข่าว coop ได้ อาจารย์ทั่วไปเผยแพร่ได้เฉพาะ profile ในสาขาตนเอง
    await refused(403, 'POST', '/news-events', 'advisor', { ...newsBody, target_systems: ['coop'] });
    const byCoop = await make('coop', { target_systems: ['coop'] });
    assert.equal(byCoop.target_type, 'all');
    assert.equal((await make('coop', {})).target_type, 'department');
    await ok('PUT', `/news-events/${coopOnly.id}`, 'coop', { title: 'ผู้ดูแล coop แก้' });
    await refused(403, 'PUT', `/news-events/${profileOnly.id}`, 'coop', { title: 'x' });
    for (const as of ['student', 'other']) await refused(403, 'DELETE', `/news-events/${byCoop.id}`, as);
    await refused(403, 'GET', '/news-events/manage', 'student');
    const managed = (await ok('GET', '/news-events/manage', 'coop')).data.map((row) => row.id);
    assert.ok(managed.includes(coopOnly.id) && !managed.includes(profileOnly.id));
    const systems = async (as) => (await ok('GET', '/auth/me', as)).data.news_systems;
    assert.deepEqual([await systems('admin'), await systems('coop'), await systems('advisor'), await systems('student')], [['profile', 'coop'], ['profile', 'coop'], ['profile'], []]);
  });

  test('ข่าว: กรอง HTML และไฟล์แนบเป็นชนิดจริงพร้อมชื่อเดิม', async () => {
    const news = (await ok('POST', '/news-events', 'admin', { ...newsBody, status: 'draft',
      content: '<h2>หัว</h2><p onclick="x()">ก &lt;b&gt;<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">ร้าย</a><a href="https://example.test/?a=1&amp;b=2">ดี</a></p>' })).data;
    assert.ok(!/script|onclick|onerror|<img|javascript/i.test(news.content));
    assert.match(news.content, /<a href="https:\/\/example\.test\/\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">ดี<\/a>/);
    assert.equal(news.description, 'หัว\nก <b>ร้ายดี');
    for (const bad of [{ external_url: 'javascript:alert(1)' }, { category: 'x' }, { target_systems: [] }, { target_roles: ['root'] }, { status: 'x' }, { status: 'published', content: '<p></p>' },
      { cover_image: '/uploads/news/../../server.js' }, { cover_image: 'https://evil.test/a.png' }, { publish_at: '2030-01-02', expire_at: '2030-01-01' }]) {
      await refused(400, 'PUT', `/news-events/${news.id}`, 'admin', bad);
    }

    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('test')]);
    await refused(403, 'POST', '/upload/news-image', 'student', file('a.png', png, 'image/png', 'image'));
    await refused(400, 'POST', '/upload/news-image', 'advisor', file('a.png', '<svg onload=1>', 'image/png', 'image'));
    await refused(400, 'POST', '/upload/news-attachment', 'advisor', file('a.html', '<b>', 'application/pdf'));
    const cover = (await ok('POST', '/upload/news-image', 'advisor', file('ปก.png', png, 'image/png', 'image'))).data;
    const pdf = (await ok('POST', '/upload/news-attachment', 'advisor', file('ประกาศ 1.pdf', '%PDF-1.4 test', 'application/pdf'))).data;
    assert.equal(pdf.original_name, 'ประกาศ 1.pdf');
    const saved = (await ok('PUT', `/news-events/${news.id}`, 'admin', { cover_image: cover.file_path, gallery: [{ url: cover.file_path, name: 'ปก.png' }], attachments: [{ url: pdf.file_path, name: pdf.original_name, size: pdf.file_size }] })).data;
    assert.equal(saved.title, newsBody.title);
    const [attachment] = saved.attachments;
    const download = await call('GET', attachment.download_url.replace('/api', ''));
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'application/pdf');
    assert.equal(download.headers.get('content-disposition'), `attachment; filename="______ 1.pdf"; filename*=UTF-8''${encodeURIComponent('ประกาศ 1.pdf')}`);
    assert.equal((await call('GET', attachment.download_url.replace('/api', ''), null, undefined, { Range: 'bytes=0-3' })).text, '%PDF');
    for (const key of ['/uploads/news/../../server.js', '/uploads/avatars/a.png', 'private/documents/x.pdf', 'public/news/..%2Fx']) await refused(404, 'GET', `/files/download?key=${encodeURIComponent(key)}`);
    // ไฟล์ที่ไม่ใช้แล้วถูกลบไปพร้อมข่าว
    await ok('PUT', `/news-events/${news.id}`, 'admin', { attachments: [] });
    await refused(404, 'GET', attachment.download_url.replace('/api', ''));
    await ok('DELETE', `/news-events/${news.id}`, 'admin');
    await refused(404, 'GET', `/files/download?key=${encodeURIComponent(cover.file_path)}`);
  });

  test('ห้องแชทและกระทู้: เฉพาะสาขาตนเอง เจ้าของแก้ได้คนเดียว', async () => {
    const room = (await ok('GET', '/chat-board/rooms', 'student')).data[0];
    const path = `/chat-board/rooms/${room.id}`;
    await ok('GET', path, 'student');
    await refused(403, 'GET', path, 'outsider');
    const first = (await ok('POST', `${path}/messages`, 'student', { message: 'สวัสดี' })).data;
    assert.equal(first.author_profile_id, users.student.code);
    assert.ok(!('author_account_id' in first));
    const second = (await ok('POST', `${path}/messages`, 'advisor', { message: 'ตอบ', reply_to_message_id: first.id })).data;
    assert.deepEqual([second.author_profile_id, second.replyTo.author_profile_id], [users.advisor.code, users.student.code]);
    await refused(403, 'POST', `${path}/messages`, 'outsider', { message: 'x' });
    await refused(403, 'PUT', `/chat-board/messages/${first.id}`, 'advisor', { message: 'x' });
    assert.equal((await ok('PUT', `/chat-board/messages/${first.id}`, 'student', { message: 'แก้' })).data.is_edited, true);
    assert.equal((await ok('POST', `/chat-board/messages/${first.id}/reactions`, 'advisor', { reaction_type: '👍' })).data[0].user_profile_id, users.advisor.code);
    const { data } = await ok('GET', `${path}/messages?search=แก้&limit=5`, 'student');
    assert.equal(data.at(-1).reactions.length, 1);
    assert.deepEqual((await ok('POST', `/chat-board/messages/${first.id}/reactions`, 'advisor', { reaction_type: '👍' })).data, []);
    assert.equal((await ok('GET', '/chat-board/rooms', 'admin')).data.find((r) => r.id === room.id).last_message.author_profile_id, users.advisor.code);
    await refused(403, 'DELETE', `/chat-board/messages/${second.id}`, 'student');
    await ok('DELETE', `/chat-board/messages/${first.id}`, 'admin');
    await ok('POST', '/chat-board/upload', 'student', file('a.pdf', 'x', 'application/pdf'));

    const post = (await ok('POST', '/chat-board/posts', 'student', { title: 'กระทู้', content: 'เนื้อหา' })).data;
    await refused(403, 'GET', `/chat-board/posts/${post.id}`, 'outsider');
    const comment = (await ok('POST', `/chat-board/posts/${post.id}/comments`, 'advisor', { content: 'ตอบ' })).data;
    assert.equal((await ok('GET', `/chat-board/posts/${post.id}`, 'student')).data.comments[0].author_profile_id, users.advisor.code);
    await refused(403, 'DELETE', `/chat-board/comments/${comment.id}`, 'student');
    await ok('DELETE', `/chat-board/comments/${comment.id}`, 'advisor');
    await refused(403, 'DELETE', `/chat-board/posts/${post.id}`, 'friend');
    await ok('DELETE', `/chat-board/posts/${post.id}`, 'student');
    await ok('POST', '/chat-board/posts', 'admin', { title: 'ประกาศ', content: 'x', department_id: 2 });
  });

  test('Socket.IO ใช้เซสชันเดียวกัน', async () => {
    const { io } = require('socket.io-client');
    const connect = (headers) => new Promise((resolve) => {
      const socket = io(t.origin, { transports: ['websocket'], extraHeaders: headers, reconnection: false, forceNew: true });
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', (error) => { socket.close(); resolve(error); });
    });
    assert.ok(await connect({}) instanceof Error);
    const socket = await connect({ Cookie: t.cookie('student') });
    const received = new Promise((resolve) => { socket.on('new_notification', resolve); });
    await require('../services/notification.service').createNotification({ userId: users.student.id, type: 'activity', title: 'ทันที', requestId: 5 });
    assert.equal((await received).title, 'ทันที');
    socket.close();
  });

  test('แอดมิน: เพิ่ม นำเข้า ส่งออก และปิดบัญชีนักศึกษาโดยไม่ลบทะเบียน', async () => {
    const code = `69${t.run}77`;
    await refused(403, 'POST', '/students', 'advisor', {});
    const created = (await ok('POST', '/students', 'admin', { student_id: code, prefix: 'นาย', first_name: 'เพิ่ม', last_name: 'ใหม่', department_id: '1' })).data;
    assert.deepEqual([created.profile_id, created.student_status, created.department_id], [code, 'active', 1]);
    await refused(400, 'POST', '/students', 'admin', { student_id: code, first_name: 'ซ้ำ', last_name: 'ซ้ำ', department_id: '1' });
    await ok('POST', '/students?upsert=true', 'admin', { student_id: code, first_name: 'แก้', last_name: 'ใหม่', department_id: '1' });
    const [account] = await t.prisma.$queryRaw`SELECT a.id, a.active, (SELECT count(*)::int FROM iam.auth_credentials c WHERE c.user_id = a.id) AS credentials, (SELECT count(*)::int FROM iam.role_grants g WHERE g.account_id = a.id) AS grants FROM iam.accounts a WHERE a.username = ${code}`;
    assert.deepEqual([account.active, account.credentials, account.grants], [true, 0, 0]);

    const csv = `รหัสนักศึกษา,ชื่อ,นามสกุล,สาขา,เบอร์โทร\n${code},,,,\n${code},นำเข้า,,,\n69${t.run}78,คนใหม่,ทดสอบ,วิทยาการคอมพิวเตอร์,0812223333\n69${t.run}79,ผิดสาขา,ทดสอบ,ไม่มีจริง,`;
    const imported = (await ok('POST', '/data/import/students', 'admin', file('s.csv', csv, 'text/csv'))).data;
    assert.deepEqual([imported.successCount, imported.errorCount], [2, 2]);
    const student = (await ok('GET', `/students/${code}`, 'admin')).data;
    assert.deepEqual([student.first_name, student.last_name], ['นำเข้า', 'ใหม่']);
    const alumniCsv = `alumni_id,first_name,last_name,department,graduation_year,workplace,position\n62${t.run}80,ศิษย์,เก่า,วิทยาการคอมพิวเตอร์,2023,บริษัท,dev`;
    assert.equal((await ok('POST', '/data/import/alumni', 'admin', file('a.csv', alumniCsv, 'text/csv'))).data.successCount, 1);
    assert.deepEqual([(await ok('GET', `/alumni/62${t.run}80`, 'admin')).data.graduation_year, (await ok('GET', `/alumni/62${t.run}80`, 'admin')).data.user.role], [2566, 'alumni']);
    for (const page of ['/data/export/students', '/data/export/students?format=xlsx', '/data/export/alumni', '/data/export/projects', '/data/template/students', '/data/template/alumni?format=xlsx']) {
      assert.equal((await call('GET', page, 'admin')).status, 200, page);
    }
    assert.ok(!(await call('GET', '/data/export/students', 'admin')).text.includes(users.advisor.code));

    await ok('DELETE', `/students/${code}`, 'admin');
    const [kept] = await t.prisma.$queryRaw`SELECT a.active FROM public.students s JOIN iam.accounts a ON a.id = s.account_id WHERE s.student_code = ${code}`;
    assert.equal(kept.active, false);
    await ok('PUT', `/students/${code}`, 'admin', { status: 'Active' });
  });

  test('นักศึกษาที่อยู่ในทะเบียนกลางจากหมู่เรียนแล้ว: ชื่อตรงเปิดบัญชีบนรายการเดิม ชื่อไม่ตรงได้ 409', async () => {
    // รายการแบบเดียวกับที่ lasc-erp สร้างจากหมู่เรียน: ไม่มีบุคคล บัญชี หรือข้อมูลติดต่อ
    const department = users.student.department.organization_id;
    const listed = {};
    for (const [key, suffix, last] of [['one', '91', 'หนึ่ง'], ['two', '92', 'สอง'], ['three', '93', 'สาม'], ['four', '94', 'สี่']]) {
      const code = `68${t.run}${suffix}`;
      const [row] = await t.prisma.$queryRaw`INSERT INTO public.students (student_code, prefix, first_name_th, last_name_th, department_id, entry_year) VALUES (${code}, 'นาย', 'หมู่เรียน', ${last}, ${department}::uuid, 2568) RETURNING id`;
      listed[key] = { code, id: row.id };
    }
    const state = async ({ code }) => (await t.prisma.$queryRaw`
      SELECT s.id, s.first_name_th || ' ' || s.last_name_th AS name, s.entry_year::int AS year, s.status, a.username, a.person_id = s.person_id AS same_person, p.thai_name,
        (SELECT count(*)::int FROM iam.auth_credentials c WHERE c.user_id = a.id) AS credentials, (SELECT count(*)::int FROM iam.role_grants g WHERE g.account_id = a.id) AS grants
      FROM public.students s LEFT JOIN iam.accounts a ON a.id = s.account_id LEFT JOIN core.persons p ON p.id = s.person_id WHERE s.student_code = ${code}`);
    const opened = ({ code, id }, name, status = 'studying') => [{ id, name, year: 2568, status, username: code, same_person: true, thai_name: name, credentials: 0, grants: 0 }];
    const untouched = ({ id }, name) => [{ id, name, year: 2568, status: 'studying', username: null, same_person: null, thai_name: null, credentials: 0, grants: 0 }];
    for (const page of ['/students?type=all', `/students/${listed.one.code}`, `/students/code/${listed.one.code}`]) await ok('GET', page, 'admin');

    // ชื่อไม่ตรง: ไม่เปิดบัญชีและไม่แก้อะไร ทั้งแบบเพิ่มและแบบ upsert
    for (const query of ['', '?upsert=true']) await refused(409, 'POST', `/students${query}`, 'admin', { student_id: listed.one.code, first_name: 'คนละคน', last_name: 'หนึ่ง', department_id: '1' });
    await refused(409, 'POST', '/alumni', 'admin', { alumni_id: listed.one.code, first_name: 'หมู่เรียน', last_name: 'คนอื่น', department: 'สาขาวิชาวิทยาการคอมพิวเตอร์' });
    assert.deepEqual(await state(listed.one), untouched(listed.one, 'หมู่เรียน หนึ่ง'));

    // ชื่อตรง: บัญชีผูกกับรายการเดิม
    await ok('POST', '/students', 'admin', { student_id: listed.one.code, first_name: 'หมู่เรียน', last_name: 'หนึ่ง', department_id: '1' });
    assert.deepEqual(await state(listed.one), opened(listed.one, 'หมู่เรียน หนึ่ง'));
    await refused(400, 'POST', '/students', 'admin', { student_id: listed.one.code, first_name: 'หมู่เรียน', last_name: 'หนึ่ง', department_id: '1' });
    await ok('POST', '/alumni', 'admin', { alumni_id: listed.two.code, first_name: 'หมู่เรียน', last_name: 'สอง', department: 'สาขาวิชาวิทยาการคอมพิวเตอร์' });
    assert.deepEqual(await state(listed.two), opened(listed.two, 'หมู่เรียน สอง', 'graduated'));

    const csv = `รหัสนักศึกษา,ชื่อ,นามสกุล,สาขา\n${listed.three.code},หมู่เรียน,สาม,\n${listed.four.code},หมู่เรียน,ผิดคน,`;
    const { successCount, errors } = (await ok('POST', '/data/import/students', 'admin', file('l.csv', csv, 'text/csv'))).data;
    assert.deepEqual([successCount, errors.length, errors[0].student_id], [1, 1, listed.four.code]);
    assert.match(errors[0].error, /ชื่ออื่น/);
    assert.deepEqual(await state(listed.three), opened(listed.three, 'หมู่เรียน สาม'));
    assert.deepEqual(await state(listed.four), untouched(listed.four, 'หมู่เรียน สี่'));
  });

  test('ข้อมูลอาจารย์และสาขาจัดการใน lasc-erp', async () => {
    for (const [method, path] of [['POST', '/advisors'], ['PUT', `/advisors/${users.advisor.code}`], ['DELETE', `/advisors/${users.advisor.code}`], ['POST', '/departments'], ['PUT', '/departments/1'],
      ['PUT', '/departments/1/head'], ['POST', '/data/import/advisors']]) {
      assert.equal((await refused(403, method, path, 'admin', {})).code, 'MANAGED_IN_ERP');
    }
    const list = (await ok('GET', '/advisors?department_id=1', 'student')).data;
    assert.match(list.find((a) => a.name.includes(`advisor${t.run}`)).advisor_id, /^AD\d{4,}$/);
    assert.ok((await ok('GET', '/departments/1', 'admin')).data.eligible_advisors.some((a) => a.profile_id === users.advisor.code));
  });

  test('สถิติ รายงาน และเลื่อนชั้นปี: นับนักศึกษาในทะเบียนกลางที่ยังไม่มีบัญชีด้วย', async () => {
    const [{ total }] = await t.prisma.$queryRaw`SELECT count(*)::int AS total FROM public.students`;
    const read = async () => {
      const [stats, report, department, students, alumni, years] = await Promise.all(['/dashboard/stats', '/dashboard/student-report', '/dashboard/student-report?department_id=DEPT-1',
        '/dashboard/students-by-faculty', '/dashboard/alumni-by-faculty', '/dashboard/alumni-by-year'].map(async (page) => (await ok('GET', page, 'admin')).data));
      const sum = (rows) => rows.reduce((n, row) => n + row.count, 0);
      return { current: stats.totalStudents, active: stats.activeStudents, alumni: stats.totalAlumni, report: report.summary, department: department.summary.total,
        levels: sum(report.byYearLevel), byFaculty: sum(students), alumniByFaculty: sum(alumni), alumniByYear: sum(years) };
    };
    const before = await read();
    assert.deepEqual([before.current + before.alumni, before.report.total], [total, total]);

    const department = users.outsider.department;
    const add = async (year, suffix, status = 'studying') => {
      const code = `${year}${t.run}${suffix}`;
      const [row] = await t.prisma.$queryRaw`INSERT INTO public.students (student_code, first_name_th, last_name_th, department_id, status) VALUES (${code}, 'ไม่มี', 'บัญชี', ${department.organization_id}::uuid, ${status}) RETURNING id`;
      return { code, id: row.id };
    };
    const [second, fourth, , onLeave] = [await add('68', '61'), await add('66', '62'), await add('60', '63', 'graduated'), await add('68', '64', 'on_leave')];
    const plus = (from, change) => Object.fromEntries(Object.entries(from).map(([key, value]) => [key, value + (change[key] || 0)]));
    const { report, ...counts } = await read();
    const { report: reportBefore, ...countsBefore } = before;
    assert.deepEqual(counts, plus(countsBefore, { current: 3, active: 3, alumni: 1, department: department.id === 1 ? 4 : 0, levels: 3, byFaculty: 3, alumniByFaculty: 1, alumniByYear: 1 }));
    assert.deepEqual(report, plus(reportBefore, { total: 4, active: 2, graduated: 1, suspended: 1 }));

    // เลื่อนชั้นปี: ไม่มีบัญชีก็เลื่อนได้ แต่บัญชีที่ถูกปิดและผู้ที่ลาพักยังไม่อยู่ในรายชื่อ
    const closed = await t.addUser('closed', { student: true, year: '68' });
    await t.prisma.$executeRaw`UPDATE iam.accounts SET active = false WHERE id = ${closed.id}`;
    const all = { academic_year: 2569, from_year: 'all', effective_date: '2026-12-01' };
    await refused(403, 'POST', '/admin/student-promotion/preview', 'student', all);
    const { students } = (await ok('POST', '/admin/student-promotion/preview', 'admin', all)).data;
    const found = (code) => students.find((row) => row.profile_id === code);
    assert.deepEqual([second, fourth].map(({ code }) => [found(code)?.from_year, found(code)?.eligibility_status]), [[2, 'eligible'], [4, 'eligible']]);
    assert.deepEqual([found(closed.code), found(onLeave.code)], [undefined, undefined]);
    const inDepartment = (await ok('POST', '/admin/student-promotion/preview', 'admin', { ...all, from_year: 2, to_year: 3, department_id: department.id })).data.students.map((row) => row.profile_id);
    assert.ok(inDepartment.includes(second.code) && !inDepartment.includes(fourth.code));

    const run = (await ok('POST', '/admin/student-promotion/execute', 'admin', { ...all, selected_profile_ids: [second.code, fourth.code] })).data;
    assert.deepEqual([run.total_promoted, run.graduated_count], [2, 1]);
    const state = async ({ id }) => (await t.prisma.$queryRaw`SELECT status, graduation_year::int AS year, account_id FROM public.students WHERE id = ${id}::uuid`)[0];
    assert.deepEqual(await state(fourth), { status: 'graduated', year: 2569, account_id: null });
    assert.deepEqual(await state(second), { status: 'studying', year: null, account_id: null });
    assert.equal((await ok('GET', `/students?type=all&search=${second.code}`, 'admin')).data[0].year, 3);
    assert.equal((await ok('GET', `/admin/student-promotion/history/${run.batch_id}`, 'admin')).data.students.length, 2);
    await ok('DELETE', `/admin/student-promotion/batch/${run.batch_id}`, 'admin');
    assert.deepEqual(await state(fourth), { status: 'studying', year: null, account_id: null });
    await ok('POST', `/students/${fourth.code}/promote`, 'admin', { graduation_year: 2569 });
    assert.deepEqual(await state(fourth), { status: 'graduated', year: 2569, account_id: null });
  });

  test('ศิษย์เก่าและเลื่อนชั้นปี', async () => {
    await t.addUser('senior', { student: true, year: '66' });
    const body = { academic_year: 2569, from_year: 4, to_year: 5, effective_date: '2026-12-01' };
    const preview = (await ok('POST', '/admin/student-promotion/preview', 'admin', body)).data;
    assert.equal(preview.students.find((s) => s.profile_id === users.senior.code)?.eligibility_status, 'eligible');
    await refused(403, 'POST', '/admin/student-promotion/execute', 'advisor', body);
    const run = (await ok('POST', '/admin/student-promotion/execute', 'admin', { ...body, selected_profile_ids: [users.senior.code] })).data;
    assert.equal(run.graduated_count, 1);
    await refused(400, 'POST', '/admin/student-promotion/execute', 'admin', { ...body, selected_profile_ids: [users.senior.code] });
    assert.equal((await ok('GET', '/auth/me', 'senior')).data.role, 'alumni');
    assert.equal((await ok('GET', `/admin/student-promotion/history/${run.batch_id}`, 'admin')).data.students[0].profile_id, users.senior.code);
    assert.ok((await ok('GET', '/admin/student-promotion/history', 'admin')).data[0].created_by.includes('ทดสอบ'));

    const job = (await ok('POST', '/alumni/employment', 'senior', { profile_id: users.senior.code, company_name: 'บริษัท', position: 'dev', start_date: '2026-05-01', is_current: true })).data;
    await refused(403, 'POST', '/alumni/employment', 'senior', { profile_id: users.student.code, company_name: 'x', position: 'x' });
    await ok('PUT', `/alumni/employment/${job.id}`, 'senior', { position: 'lead', is_current: true });
    await ok('PUT', `/alumni/${users.senior.code}`, 'senior', { phone: '0899999999', workplace: 'บริษัทใหม่', graduation_year: '2500' });
    await refused(403, 'PUT', `/alumni/${users.friend.code}`, 'senior', { phone: '1' });
    const detail = (await ok('GET', `/alumni/${users.senior.code}`, 'senior')).data;
    assert.deepEqual([detail.workplace, detail.phone, detail.graduation_year], ['บริษัทใหม่', '0899999999', 2569]);
    await ok('DELETE', `/alumni/employment/${job.id}`, 'senior');

    await ok('DELETE', `/admin/student-promotion/batch/${run.batch_id}`, 'admin');
    const [row] = await t.prisma.$queryRaw`SELECT status, graduation_year FROM public.students WHERE id = ${users.senior.student}::uuid`;
    assert.deepEqual([row.status, row.graduation_year], ['studying', null]);
    await ok('POST', `/students/${users.senior.code}/promote`, 'admin', { graduation_year: 2569, graduation_batch: '66' });
    await ok('POST', '/alumni', 'admin', { alumni_id: `61${t.run}81`, first_name: 'เก่า', last_name: 'มาก', department: 'สาขาวิชาวิทยาการคอมพิวเตอร์', workplace: 'ที่ทำงาน' });
    await refused(400, 'POST', '/alumni', 'admin', { alumni_id: `61${t.run}82`, first_name: 'x', department: 'ไม่มีจริง' });
    await ok('DELETE', `/alumni/61${t.run}81`, 'admin');
  });

  test('บัญชีของตนเอง: ส่งต่อไปที่ lasc-erp ด้วยเซสชันของผู้ใช้ และแก้บทบาท/สาขาไม่ได้', async () => {
    await refused(401, 'GET', '/auth/contact');
    await refused(401, 'POST', '/auth/password');
    for (const locked of [{ role: 'admin' }, { department_id: 2 }, { student_id: '1' }]) await refused(403, 'PATCH', '/auth/contact', 'friend', { ...locked, phone: '0811111111' });
    // ไม่มี lasc-erp ให้เรียกระหว่างทดสอบ
    await refused(503, 'POST', '/auth/password', 'friend', { currentPassword: 'x', newPassword: 'y' });
  });

  test('ออกจากระบบแล้วใช้ต่อไม่ได้ทุกระบบ', async () => {
    await ok('POST', '/auth/logout', 'friend');
    await refused(401, 'GET', '/auth/me', 'friend');
    const [row] = await t.prisma.$queryRaw`SELECT count(*)::int AS n FROM iam.sessions WHERE user_id = ${users.friend.id}`;
    assert.equal(row.n, 0);
  });
});
