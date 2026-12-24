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

  before(async () => {
    t = await start();
    ({ call, users } = t);
    await t.addUser('admin', { staff: true, grant: ['iam', 'iam_admin'] });
    await t.addUser('chair', { staff: true, grant: ['academic', 'program_chair'] });
    await t.addUser('advisor', { staff: true });
    await t.addUser('other', { staff: true, department: 1 });
    await t.addUser('student', { student: true });
    await t.addUser('friend', { student: true });
    await t.addUser('outsider', { student: true, department: 1 });
    await t.addUser('nobody', {});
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
    for (const page of ['/advisors', '/departments', '/departments/1', '/dashboard/project-report', '/news-events']) {
      const { text } = await call('GET', page, 'student');
      assert.ok(!/"\d{13}[@"]/.test(text), page);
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
    const body = { title: 'ข่าวทดสอบ', description: 'รายละเอียด', type: 'news', event_date: '2026-12-30', end_date: '2026-12-31', start_time: '09:00' };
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
    await ok('PATCH', `/news-events/${event.id}/publish`, 'advisor');
    assert.equal(await sees('student'), false);
    await ok('DELETE', `/news-events/${event.id}`, 'advisor');
    await ok('POST', '/upload/news-image', 'advisor', file('a.png', 'x', 'image/png', 'image'));
    await ok('POST', '/upload/news-attachment', 'advisor', file('a.pdf', 'x', 'application/pdf'));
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

  test('ข้อมูลอาจารย์และสาขาจัดการใน lasc-erp', async () => {
    for (const [method, path] of [['POST', '/advisors'], ['PUT', `/advisors/${users.advisor.code}`], ['DELETE', `/advisors/${users.advisor.code}`], ['POST', '/departments'], ['PUT', '/departments/1'],
      ['PUT', '/departments/1/head'], ['POST', '/data/import/advisors']]) {
      assert.equal((await refused(403, method, path, 'admin', {})).code, 'MANAGED_IN_ERP');
    }
    const list = (await ok('GET', '/advisors?department_id=1', 'student')).data;
    assert.equal(list.find((a) => a.advisor_id === users.advisor.code).name.includes('ทดสอบ'), true);
    assert.ok((await ok('GET', '/departments/1', 'admin')).data.eligible_advisors.some((a) => a.profile_id === users.advisor.code));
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

  test('ออกจากระบบแล้วใช้ต่อไม่ได้ทุกระบบ', async () => {
    await ok('POST', '/auth/logout', 'friend');
    await refused(401, 'GET', '/auth/me', 'friend');
    const [row] = await t.prisma.$queryRaw`SELECT count(*)::int AS n FROM iam.sessions WHERE user_id = ${users.friend.id}`;
    assert.equal(row.n, 0);
  });
});
