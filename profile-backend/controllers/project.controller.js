const prisma = require('../prismaClient');
const { HttpError, sendError } = require('../utils/registry');

const VALID_STATUSES = ['draft', 'approved', 'in_progress', 'waiting_defense', 'passed_defense', 'completed'];

// แปลงค่าสถานะให้เป็นรูปแบบปัจจุบัน — รองรับค่าเดิมที่เป็นตัวใหญ่ ('Draft', 'Approved', 'Completed')
const normalizeStatus = (status) => {
  if (status === undefined || status === null || status === '') return null;
  const s = String(status).trim().toLowerCase();
  return VALID_STATUSES.includes(s) ? s : null;
};

const PROJECT_INCLUDE = {
  createdBy: true,
  approvedBy: true,
  rejectedBy: true,
  advisors: {
    include: { profile: { include: { department: true, user: { select: { email: true } } } } },
    orderBy: [{ role: 'desc' }, { id: 'asc' }] // main ก่อน co
  },
  members: { include: { profile: true }, orderBy: { id: 'asc' } },
  approvalHistory: { include: { requestedBy: true, actedBy: true }, orderBy: { acted_at: 'desc' } }
};

const fullName = (profile) => (profile ? `${profile.firstname} ${profile.lastname}`.trim() : '');

const projectIdOf = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(404, 'ไม่พบโครงงานที่ระบุ');
  return id;
};

const findProject = async (req) => {
  const project = await prisma.project.findUnique({ where: { id: projectIdOf(req) }, include: PROJECT_INCLUDE });
  if (!project) throw new HttpError(404, 'ไม่พบโครงงานที่ระบุ');
  return project;
};

// Helper: Resolve advisors (main & co) from request payload
const resolveAdvisors = async (data) => {
  const requested = Array.isArray(data.advisors)
    ? data.advisors.map((item) => ({ code: item.advisor_id || item.profile_id || item.id || item, role: item.role }))
    : [
        ...(data.advisor ? [{ code: data.advisor, role: 'main' }] : []),
        ...(Array.isArray(data.co_advisors) ? data.co_advisors.map((code) => ({ code, role: 'co' })) : [])
      ];
  const result = []; // { person_id, role: 'main' | 'co' }
  for (const { code, role } of requested) {
    const profile = await prisma.profile.findUnique({ where: { profile_id: String(code) } });
    if (!profile?.person_id || result.some((a) => a.person_id === profile.person_id)) continue;
    result.push({ person_id: profile.person_id, role: role === 'co' || result.some((a) => a.role === 'main') ? 'co' : 'main' });
  }
  return result;
};

const resolveMembers = async (members) => {
  const profiles = await prisma.profile.findMany({
    where: { profile_id: { in: members.map(String) }, student_id: { not: null } },
    select: { student_id: true }
  });
  return profiles.map((p) => p.student_id);
};

const mapAdvisor = (a) => ({
  id: a.profile?.id || a.id,
  advisor_id: a.profile?.profile_id || a.legacy_advisor_code || '',
  name: fullName(a.profile),
  department: a.profile?.department?.department_name || '',
  faculty_id: a.profile?.faculty_id ? String(a.profile.faculty_id) : '',
  department_id: a.profile?.department_id ? String(a.profile.department_id) : '',
  email: a.profile?.user?.email || '',
  role: a.role // 'main' or 'co'
});

// Helper: Map project data to include multiple advisors and preserve backward compatibility
const mapProject = (p) => {
  const {
    createdBy, approvedBy, rejectedBy, approvalHistory, created_by_account_id, approved_by_account_id, rejected_by_account_id, ...project
  } = p;
  const advisors = (p.advisors || []).map(mapAdvisor);
  const mainAdvisor = advisors.find((a) => a.role === 'main') || null;

  return {
    ...project,
    approved_by: fullName(approvedBy) || null,
    rejected_by: fullName(rejectedBy) || null,
    approval_history: (approvalHistory || []).map((h) => ({
      id: h.id,
      project_id: h.project_id,
      action: h.action,
      requested_by: fullName(h.requestedBy) || h.legacy_requested_by_code,
      requested_at: h.requested_at,
      acted_by: fullName(h.actedBy) || h.legacy_acted_by_code,
      acted_at: h.acted_at,
      rejection_reason: h.rejection_reason,
      comments: h.comments
    })),
    advisor: mainAdvisor,
    advisors,
    main_advisor: mainAdvisor,
    co_advisors: advisors.filter((a) => a.role === 'co'),
    advisor_profile_id: mainAdvisor?.advisor_id || '',
    created_by_profile_id: createdBy?.profile_id || '',
    members: (p.members || []).filter((m) => m.profile).map((m) => ({
      id: m.profile.id,
      student_id: m.profile.profile_id,
      first_name: m.profile.firstname,
      last_name: m.profile.lastname,
      email: ''
    }))
  };
};

const isLearner = (user) => user.role === 'student' || user.role === 'alumni';

// นักศึกษา/ศิษย์เก่าทำได้เฉพาะโครงงานที่ตนสร้างหรือเป็นสมาชิก
const assertOwnProject = (user, project, message) => {
  if (!isLearner(user)) return;
  if (project.created_by_account_id === user.id || project.members.some((m) => m.student_id === user.student_id)) return;
  throw new HttpError(403, message);
};

// อาจารย์ทำได้เฉพาะโครงงานที่ตนเป็นที่ปรึกษา
const assertProjectAdvisor = (user, project, message) => {
  if (user.role !== 'advisor') return;
  if (user.person_id && project.advisors.some((a) => a.person_id === user.person_id)) return;
  throw new HttpError(403, message);
};

// @desc    Get all projects
// @route   GET /api/projects
// @access  Private
exports.getAllProjects = async (req, res) => {
  try {
    const { year, status, approval_status, tags, search, has_award } = req.query;
    const where = {};

    if (year) where.year = parseInt(year, 10);
    if (status) {
      const normalized = normalizeStatus(status);
      if (!normalized) return res.json({ success: true, count: 0, data: [] });
      where.status = normalized;
    }
    if (approval_status) where.approval_status = approval_status.trim().toLowerCase();
    if (has_award) where.has_award = has_award === 'true';
    if (search) {
      const contains = { contains: search, mode: 'insensitive' };
      where.OR = [{ title_th: contains }, { title_en: contains }, { description: contains }];
    }

    let projects = (await prisma.project.findMany({ where, include: PROJECT_INCLUDE, orderBy: [{ year: 'desc' }, { id: 'asc' }] })).map(mapProject);
    if (tags) {
      const searchTags = tags.split(',').map((t) => t.trim().toLowerCase());
      projects = projects.filter((p) => Array.isArray(p.tags) && p.tags.some((t) => searchTags.includes(String(t).toLowerCase())));
    }

    res.json({ success: true, count: projects.length, data: projects });
  } catch (error) {
    sendError(res, error, 'ดึงข้อมูลโครงงานไม่สำเร็จ');
  }
};

// @desc    Get single project
// @route   GET /api/projects/:id
// @access  Private
exports.getProject = async (req, res) => {
  try {
    res.json({ success: true, data: mapProject(await findProject(req)) });
  } catch (error) {
    sendError(res, error, 'ดึงข้อมูลโครงงานไม่สำเร็จ');
  }
};

const nextProjectCode = async (tx) => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('student_app.graduation_project_code'))`;
  const [row] = await tx.$queryRaw`SELECT coalesce(max(substr(project_code, 3)::integer), 0) + 1 AS next FROM public.graduation_projects WHERE project_code ~ '^PJ[0-9]{1,8}$'`;
  return `PJ${String(row.next).padStart(4, '0')}`;
};

// @desc    Create new project
// @route   POST /api/projects
// @access  Private (Admin/Student/Advisor)
exports.createProject = async (req, res) => {
  try {
    const data = req.body;
    if (!String(data.title_th || '').trim()) throw new HttpError(400, 'กรุณาระบุชื่อโครงงานภาษาไทย');
    const advisors = await resolveAdvisors(data);
    const members = new Set(Array.isArray(data.members) ? await resolveMembers(data.members) : []);
    if (req.user.role === 'student') members.add(req.user.student_id);

    const project = await prisma.$transaction(async (tx) => tx.project.create({
      data: {
        project_id: await nextProjectCode(tx),
        title_th: data.title_th,
        title_en: data.title_en || '',
        description: data.description || '',
        year: data.year ? parseInt(data.year, 10) : new Date().getFullYear() + 543,
        document_url: data.document_url || '',
        status: normalizeStatus(data.status) || 'draft',
        type: data.type || 'individual',
        has_award: data.has_award === true || data.has_award === 'true',
        tags: data.tags || [],
        created_by_account_id: req.user.id,
        members: { create: [...members].map((student_id) => ({ student_id })) },
        advisors: { create: advisors }
      },
      include: PROJECT_INCLUDE
    }));

    res.status(201).json({ success: true, message: 'สร้างโครงงานสำเร็จ', data: mapProject(project) });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการสร้างโครงงาน');
  }
};

// @desc    Update project
// @route   PUT /api/projects/:id
// @access  Private (Admin/Student)
exports.updateProject = async (req, res) => {
  try {
    const data = req.body;
    const existing = await findProject(req);

    // Advisor is forbidden from editing student's project details directly in approval flow
    if (req.user.role === 'advisor') {
      throw new HttpError(403, 'อาจารย์ไม่ได้รับอนุญาตให้แก้ไขข้อมูลโครงงานของนักศึกษาโดยตรงในขั้นตอนอนุมัติ กรุณาใช้ปุ่มอนุมัติหรือไม่อนุมัติโครงการพร้อมระบุเหตุผล');
    }
    assertOwnProject(req.user, existing, 'คุณสามารถแก้ไขได้เฉพาะโครงงานของตนเองเท่านั้น');
    // If pending approval, cannot edit until advisor approves or rejects
    if (isLearner(req.user) && existing.approval_status === 'pending_approval') {
      throw new HttpError(400, 'ไม่สามารถแก้ไขข้อมูลโครงงานได้ในขณะที่อยู่ระหว่างรอการอนุมัติจากอาจารย์ที่ปรึกษา');
    }

    const updateData = {};
    for (const key of ['title_th', 'title_en', 'description', 'document_url', 'tags']) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }
    if (data.year !== undefined) updateData.year = parseInt(data.year, 10);
    if (data.status !== undefined) {
      updateData.status = normalizeStatus(data.status);
      if (!updateData.status) throw new HttpError(400, `สถานะไม่ถูกต้อง ค่าที่อนุญาต: ${VALID_STATUSES.join(', ')}`);
    }
    if (data.project_type !== undefined) updateData.type = data.project_type.toLowerCase();
    else if (data.type !== undefined) updateData.type = data.type;
    if (data.has_award !== undefined) updateData.has_award = data.has_award === true || data.has_award === 'true';

    if (data.advisors !== undefined || data.advisor !== undefined || data.co_advisors !== undefined) {
      updateData.advisors = { deleteMany: {}, create: await resolveAdvisors(data) };
    }
    if (Array.isArray(data.members)) {
      const members = await resolveMembers(data.members);
      updateData.members = { deleteMany: {}, create: members.map((student_id) => ({ student_id })) };
    }

    const project = await prisma.project.update({ where: { id: existing.id }, data: updateData, include: PROJECT_INCLUDE });
    res.json({ success: true, message: 'ปรับปรุงข้อมูลโครงงานสำเร็จ', data: mapProject(project) });
  } catch (error) {
    sendError(res, error, 'ปรับปรุงข้อมูลโครงงานไม่สำเร็จ');
  }
};

// เปลี่ยนสถานะการอนุมัติพร้อมบันทึกประวัติในรายการเดียวกัน
const recordApproval = async (projectId, data, history) => {
  const project = await prisma.project.update({
    where: { id: projectId },
    data: { ...data, approvalHistory: { create: history } },
    include: PROJECT_INCLUDE
  });
  return mapProject(project);
};

// @desc    Submit project for approval (Student -> Advisor)
// @route   POST /api/projects/:id/submit-approval
// @access  Private (Student/Alumni/Admin)
exports.submitApproval = async (req, res) => {
  try {
    const existing = await findProject(req);
    assertOwnProject(req.user, existing, 'คุณสามารถส่งขออนุมัติได้เฉพาะโครงงานของตนเองเท่านั้น');
    if (existing.approval_status === 'pending_approval') {
      throw new HttpError(400, 'โครงงานนี้ได้ส่งคำขออนุมัติไปแล้ว และอยู่ระหว่างรออาจารย์ที่ปรึกษาตรวจสอบ');
    }
    if (existing.advisors.length === 0) {
      throw new HttpError(400, 'โครงงานยังไม่มีอาจารย์ที่ปรึกษา กรุณาระบุอาจารย์ที่ปรึกษาก่อนส่งขออนุมัติ');
    }

    const now = new Date();
    const data = await recordApproval(
      existing.id,
      { approval_status: 'pending_approval', approval_requested_at: now, rejection_reason: null },
      { action: 'SUBMIT_APPROVAL', requested_by_account_id: req.user.id, requested_at: now, acted_by_account_id: req.user.id, acted_at: now, comments: 'นักศึกษาส่งคำขออนุมัติโครงงาน' }
    );
    res.json({ success: true, message: 'ส่งคำขออนุมัติโครงงานไปยังอาจารย์ที่ปรึกษาเรียบร้อยแล้ว', data });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการส่งคำขออนุมัติ');
  }
};

// @desc    Approve project (Advisor/Admin)
// @route   POST /api/projects/:id/approve
// @access  Private (Advisor/Admin)
exports.approveProject = async (req, res) => {
  try {
    const existing = await findProject(req);
    assertProjectAdvisor(req.user, existing, 'ท่านไม่มีสิทธิ์อนุมัติโครงงานนี้ เนื่องจากไม่ได้เป็นอาจารย์ที่ปรึกษาของโครงงาน');

    const now = new Date();
    const data = await recordApproval(
      existing.id,
      {
        approval_status: 'approved',
        approved_at: now,
        approved_by_account_id: req.user.id,
        rejection_reason: null,
        // Advance progress status to approved if draft
        status: existing.status === 'draft' ? 'approved' : existing.status
      },
      { action: 'APPROVE', acted_by_account_id: req.user.id, acted_at: now, comments: 'อาจารย์ที่ปรึกษาอนุมัติโครงงาน' }
    );
    res.json({ success: true, message: 'อนุมัติโครงงานเรียบร้อยแล้ว', data });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการอนุมัติโครงงาน');
  }
};

// @desc    Reject project with reason (Advisor/Admin)
// @route   POST /api/projects/:id/reject
// @access  Private (Advisor/Admin)
exports.rejectProject = async (req, res) => {
  try {
    const reason = String(req.body.rejection_reason || '').trim();
    if (!reason) throw new HttpError(400, 'กรุณาระบุเหตุผลกรณีไม่อนุมัติโครงงาน');
    const existing = await findProject(req);
    assertProjectAdvisor(req.user, existing, 'ท่านไม่มีสิทธิ์ดำเนินการนี้ เนื่องจากไม่ได้เป็นอาจารย์ที่ปรึกษาของโครงงาน');

    const now = new Date();
    const data = await recordApproval(
      existing.id,
      { approval_status: 'rejected', rejected_at: now, rejected_by_account_id: req.user.id, rejection_reason: reason },
      { action: 'REJECT', acted_by_account_id: req.user.id, acted_at: now, rejection_reason: reason, comments: 'อาจารย์ที่ปรึกษาไม่อนุมัติโครงงาน' }
    );
    res.json({ success: true, message: 'บันทึกการไม่อนุมัติโครงงานเรียบร้อยแล้ว', data });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการไม่อนุมัติโครงงาน');
  }
};

// @desc    Get pending approval requests for current advisor or admin
// @route   GET /api/projects/approval/pending
// @access  Private (Advisor/Admin)
exports.getPendingApprovals = async (req, res) => {
  try {
    const where = { approval_status: 'pending_approval' };
    if (req.user.role === 'advisor') {
      if (!req.user.person_id) return res.json({ success: true, count: 0, data: [] });
      where.advisors = { some: { person_id: req.user.person_id } };
    }
    const projects = await prisma.project.findMany({ where, include: PROJECT_INCLUDE, orderBy: { approval_requested_at: 'desc' } });
    res.json({ success: true, count: projects.length, data: projects.map(mapProject) });
  } catch (error) {
    sendError(res, error, 'ดึงรายการรออนุมัติไม่สำเร็จ');
  }
};

// @desc    Update project status specifically with workflow validation
// @route   PUT /api/projects/:id/status
// @access  Private
exports.updateProjectStatus = async (req, res) => {
  try {
    if (!req.body.status) throw new HttpError(400, 'กรุณาระบุสถานะโครงงาน');
    const status = normalizeStatus(req.body.status);
    if (!status) throw new HttpError(400, `สถานะไม่ถูกต้อง ค่าที่อนุญาต: ${VALID_STATUSES.join(', ')}`);

    const existing = await findProject(req);
    assertProjectAdvisor(req.user, existing, 'ท่านไม่มีสิทธิ์แก้ไขสถานะของโครงงานนี้ (สามารถแก้ไขได้เฉพาะอาจารย์ที่ปรึกษาของโครงงานหรือผู้ดูแลระบบเท่านั้น)');
    assertOwnProject(req.user, existing, 'ท่านไม่มีสิทธิ์แก้ไขสถานะของโครงงานนี้ (เฉพาะเจ้าของหรือสมาชิกโครงงานเท่านั้น)');
    // students can only update progress once the project is approved
    if (isLearner(req.user) && existing.approval_status !== 'approved') {
      throw new HttpError(400, 'ไม่สามารถปรับสถานะการดำเนินงานได้ เนื่องจากโครงงานยังไม่ได้รับการอนุมัติจากอาจารย์ที่ปรึกษา');
    }

    const project = await prisma.project.update({ where: { id: existing.id }, data: { status }, include: PROJECT_INCLUDE });
    res.json({ success: true, message: `ปรับปรุงสถานะโครงงานเป็น "${status}" สำเร็จ`, data: mapProject(project) });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการปรับปรุงสถานะ');
  }
};

// @desc    Delete project
// @route   DELETE /api/projects/:id
// @access  Private (Admin)
exports.deleteProject = async (req, res) => {
  try {
    await prisma.project.delete({ where: { id: projectIdOf(req) } });
    res.json({ success: true, message: 'ลบโครงงานเรียบร้อยแล้ว' });
  } catch (error) {
    sendError(res, error, 'ลบโครงงานไม่สำเร็จ');
  }
};

// @desc    Get projects by student
// @route   GET /api/projects/student/:studentId
// @access  Private
exports.getProjectsByStudent = async (req, res) => {
  try {
    const profile = await prisma.profile.findUnique({ where: { profile_id: req.params.studentId } });
    if (!profile) throw new HttpError(404, 'ไม่พบนักศึกษา');
    const projects = await prisma.project.findMany({ where: exports.projectsOf(profile), include: PROJECT_INCLUDE });
    res.json({ success: true, count: projects.length, data: projects.map(mapProject) });
  } catch (error) {
    sendError(res, error, 'ดึงโครงงานของนักศึกษาไม่สำเร็จ');
  }
};

// โครงงานที่นักศึกษาคนนี้สร้างหรือเป็นสมาชิก — ใช้ร่วมกับหน้าโปรไฟล์ เรซูเม่ และศิษย์เก่า
exports.projectsOf = (profile) => ({
  OR: [
    ...(profile.account_id ? [{ created_by_account_id: profile.account_id }] : []),
    ...(profile.student_id ? [{ members: { some: { student_id: profile.student_id } } }] : []),
    { id: -1 }
  ]
});
exports.PROJECT_INCLUDE = PROJECT_INCLUDE;
exports.mapProject = mapProject;
