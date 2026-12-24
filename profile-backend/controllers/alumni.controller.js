const prisma = require('../prismaClient');
const { HttpError, updateStudent, registerStudent, updateStudentAccount, sendError } = require('../utils/registry');
const { visibleTo } = require('../utils/privacy');
const { projectsOf, PROJECT_INCLUDE, mapProject } = require('./project.controller');

const findStudent = async (code, include) => {
  const profile = await prisma.profile.findFirst({ where: { profile_id: String(code), student_id: { not: null } }, include });
  if (!profile) throw new HttpError(404, 'ไม่พบข้อมูลศิษย์เก่า');
  return profile;
};

// ศิษย์เก่าแก้ได้เฉพาะข้อมูลของตนเอง
const assertCanWrite = (user, studentId) => {
  if (user.role !== 'admin' && user.student_id !== studentId) throw new HttpError(403, 'คุณแก้ไขได้เฉพาะข้อมูลของตนเอง');
};

// สาขาวิชาต้องมีอยู่แล้วใน lasc-erp ไม่สร้างใหม่จากหน้านี้
const findOrganizationId = async (data) => {
  const code = String(data.department_id || '').trim();
  const name = String(data.department || '').replace(/^สาขา(วิชา)?/, '').trim();
  if (!code && !name) return undefined;
  const department = await prisma.department.findFirst({
    where: code ? { OR: [{ department_id: code }, ...(/^\d+$/.test(code) ? [{ id: Number(code) }] : [])] } : { department_name: { contains: name } }
  });
  if (!department) throw new HttpError(400, 'ไม่พบสาขาวิชาที่ระบุ');
  return department.organization_id;
};

const alumniFields = async (data) => ({
  prefix: data.prefix,
  first_name: data.first_name || data.firstname,
  last_name: data.last_name || data.lastname,
  first_name_en: data.first_name_en,
  last_name_en: data.last_name_en,
  phone: data.phone || data.contact_info?.phone,
  bio: data.bio,
  linkedin_url: data.linkedin_url || data.contact_info?.linkedin,
  github_url: data.github_url || data.contact_info?.github,
  portfolio_url: data.portfolio_url || data.contact_info?.portfolio,
  graduation_year: data.graduation_year,
  graduation_batch: data.graduation_batch,
  graduation_date: data.graduation_date,
  department_id: await findOrganizationId(data)
});

// @desc    Get all alumni
// @route   GET /api/alumni
// @access  Private
exports.getAllAlumni = async (req, res) => {
  try {
    const { faculty, department, department_id, graduation_year, graduation_batch, employment_status, search } = req.query;
    
    const users = await prisma.user.findMany({
      where: { student_id: { not: null } },
      select: { id: true, student_id: true, email: true, isActive: true, role: true }
    });
    const userMap = new Map(users.map(u => [u.student_id, u]));

    // ดึง Profiles ของผู้ใช้ทั้งหมด แล้วแยกผู้ที่เป็นศิษย์เก่า:
    // 1. profile_id ที่ขึ้นต้นด้วย 2 หลัก < 66 (เช่น 65, 64, 63, ...)
    // 2. หรือสถานะสำเร็จการศึกษา / มี graduation_year
    // 3. หรือมีประวัติการทำงานใน alumniEmployments
    const allProfiles = await prisma.profile.findMany({
      where: {
        student_id: { not: null }
      },
      include: {
        faculty: true,
        department: true,
        alumniEmployments: {
          orderBy: [
            { is_current: 'desc' },
            { start_date: { sort: 'desc', nulls: 'last' } }
          ]
        },
        studentSkills: {
          include: { skill: true }
        },
        addresses: true
      },
      orderBy: { profile_id: 'desc' }
    });

    const profiles = allProfiles.filter(p => {
      const match = p.profile_id && p.profile_id.match(/^(\d{2})/);
      const isOlderBatch = match && parseInt(match[1], 10) < 66;
      const isGraduated = p.student_status === 'graduated' || p.graduation_year !== null;
      const hasEmployment = p.alumniEmployments && p.alumniEmployments.length > 0;
      return isOlderBatch || isGraduated || hasEmployment;
    });

    let alumniList = profiles.map(p => {
      const user = userMap.get(p.student_id);
      const currentJob = p.alumniEmployments.find(e => e.is_current) || p.alumniEmployments[0] || null;
      
      // Calculate or read graduation year
      let gradYear = p.graduation_year;
      if (!gradYear && p.profile_id && /^\d{2}/.test(p.profile_id)) {
        const entryBE = 2500 + parseInt(p.profile_id.substring(0, 2), 10);
        gradYear = entryBE + 4;
      }

      const hasJob = !!currentJob;
      const calculatedEmploymentStatus = hasJob ? 'employed' : 'unemployed';

      return visibleTo(req.user, p.student_id, {
        id: p.id,
        alumni_id: p.profile_id,
        first_name: p.firstname,
        last_name: p.lastname,
        first_name_en: p.first_name_en || '',
        last_name_en: p.last_name_en || '',
        prefix: p.prefix || '',
        phone: p.phone || '',
        bio: p.bio || '',
        avatar_url: p.avatar_url || '',
        faculty: p.faculty?.faculty_name || '',
        faculty_id: p.faculty_id,
        department: p.department?.department_name || '',
        department_id: p.department?.department_id || '',
        department_numeric_id: p.department_id,
        graduation_year: gradYear || '',
        graduation_batch: p.graduation_batch || '',
        graduation_date: p.graduation_date,
        student_status: p.student_status || 'graduated',
        employment_status: calculatedEmploymentStatus,
        workplace: currentJob?.company_name || 'ยังไม่ได้ระบุ',
        position: currentJob?.position || 'ยังไม่ได้ระบุ',
        current_job: currentJob,
        employments: p.alumniEmployments,
        skills: p.studentSkills.map(s => ({
          id: s.skill.id,
          name: s.skill.name,
          category: s.skill.category,
          level: s.level
        })),
        addresses: p.addresses,
        contact_info: {
          email: user?.email || `${p.profile_id}@alumni.local`,
          phone: p.phone || '',
          linkedin: p.linkedin_url || '',
          github: p.github_url || '',
          portfolio: p.portfolio_url || ''
        },
        userId: user?.id || null,
        updated_at: p.updated_at
      });
    });

    // 1. Filter by Faculty
    if (faculty && faculty.trim() !== '') {
      alumniList = alumniList.filter(a => a.faculty === faculty.trim());
    }

    // 2. Filter by Department Name
    if (department && department.trim() !== '') {
      alumniList = alumniList.filter(a => 
        a.department === department.trim() || 
        a.department.includes(department.trim())
      );
    }

    // 3. Filter by Department Code / Numeric ID / Name
    if (department_id && department_id.trim() !== '') {
      const depCode = department_id.trim();
      alumniList = alumniList.filter(a => 
        a.department_id === depCode || 
        String(a.department_numeric_id) === depCode ||
        String(a.department_id) === depCode ||
        a.department === depCode
      );
    }

    // 4. Filter by Graduation Year
    if (graduation_year && graduation_year.trim() !== '') {
      const parsedGrad = parseInt(graduation_year, 10);
      if (!isNaN(parsedGrad)) {
        alumniList = alumniList.filter(a => a.graduation_year === parsedGrad);
      }
    }

    // 5. Filter by Graduation Batch
    if (graduation_batch && graduation_batch.trim() !== '') {
      const batchStr = graduation_batch.trim();
      alumniList = alumniList.filter(a => a.graduation_batch && a.graduation_batch.includes(batchStr));
    }

    // 6. Filter by Employment Status
    if (employment_status && employment_status.trim() !== '') {
      alumniList = alumniList.filter(a => a.employment_status === employment_status.trim());
    }

    // 7. Search
    if (search && search.trim() !== '') {
      const q = search.trim().toLowerCase();
      alumniList = alumniList.filter(a =>
        a.first_name.toLowerCase().includes(q) ||
        a.last_name.toLowerCase().includes(q) ||
        a.alumni_id.toLowerCase().includes(q) ||
        a.workplace.toLowerCase().includes(q) ||
        a.position.toLowerCase().includes(q) ||
        a.department.toLowerCase().includes(q)
      );
    }

    res.json({
      success: true,
      count: alumniList.length,
      data: alumniList
    });
  } catch (error) {
    sendError(res, error, 'Error fetching alumni');
  }
};

// @desc    Get single alumni by ID or profile_id
// @route   GET /api/alumni/:id
// @access  Private
exports.getAlumni = async (req, res) => {
  try {
    const profile = await findStudent(req.params.id, {
        faculty: true,
        department: true,
        alumniEmployments: {
          orderBy: [
            { is_current: 'desc' },
            { start_date: { sort: 'desc', nulls: 'last' } }
          ]
        },
        studentSkills: {
          include: { skill: true }
        },
        studentProjects: {
          orderBy: { created_at: 'desc' }
        },
        addresses: true
    });

    // Find linked User
    const user = await prisma.user.findFirst({
      where: { student_id: profile.student_id }
    });

    // Find projects created or joined
    const projects = (await prisma.project.findMany({ where: projectsOf(profile), include: PROJECT_INCLUDE })).map(mapProject);

    const currentJob = profile.alumniEmployments.find(e => e.is_current) || profile.alumniEmployments[0] || null;

    let gradYear = profile.graduation_year;
    if (!gradYear && profile.profile_id && /^\d{2}/.test(profile.profile_id)) {
      gradYear = 2500 + parseInt(profile.profile_id.substring(0, 2), 10) + 4;
    }

    const data = {
      id: profile.id,
      alumni_id: profile.profile_id,
      prefix: profile.prefix || '',
      first_name: profile.firstname,
      last_name: profile.lastname,
      first_name_en: profile.first_name_en || '',
      last_name_en: profile.last_name_en || '',
      phone: profile.phone || '',
      birth_date: profile.birth_date,
      avatar_url: profile.avatar_url || '',
      bio: profile.bio || '',
      graduation_year: gradYear,
      graduation_batch: profile.graduation_batch || '',
      graduation_date: profile.graduation_date,
      student_status: profile.student_status || 'graduated',
      faculty: profile.faculty?.faculty_name || '',
      faculty_id: profile.faculty_id,
      department: profile.department?.department_name || '',
      department_id: profile.department?.department_id || '',
      employment_status: currentJob ? 'employed' : 'unemployed',
      updated_at: profile.updated_at,
      workplace: currentJob?.company_name || 'ยังไม่ได้ระบุ',
      position: currentJob?.position || 'ยังไม่ได้ระบุ',
      current_job: currentJob,
      employments: profile.alumniEmployments,
      skills: profile.studentSkills.map(s => ({
        id: s.id,
        skill_id: s.skill.id,
        name: s.skill.name,
        category: s.skill.category,
        level: s.level
      })),
      projects: projects,
      student_projects: profile.studentProjects,
      addresses: profile.addresses,
      contact_info: {
        email: user?.email || `${profile.profile_id}@alumni.local`,
        phone: profile.phone || '',
        linkedin: profile.linkedin_url || '',
        github: profile.github_url || '',
        portfolio: profile.portfolio_url || ''
      },
      user: user ? {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        isActive: user.isActive
      } : null
    };

    res.json({ success: true, data: visibleTo(req.user, profile.student_id, data) });
  } catch (error) {
    sendError(res, error, 'Error fetching alumni details');
  }
};

// @desc    Create new alumni
// @route   POST /api/alumni
// @access  Private (Admin)
exports.createAlumni = async (req, res) => {
  try {
    const data = { ...req.body };
    const alumniId = data.alumni_id || data.student_id;
    const firstName = data.first_name || data.firstname;
    const lastName = data.last_name || data.lastname || '';

    if (!alumniId || !firstName) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุรหัสศิษย์เก่า และชื่อ' });
    }

    // ปีที่จบ: ถ้าไม่ระบุ คำนวณจากรหัส
    let gradYear = data.graduation_year ? parseInt(data.graduation_year, 10) : null;
    if (!gradYear && /^\d{2}/.test(alumniId)) {
      gradYear = 2500 + parseInt(alumniId.substring(0, 2), 10) + 4;
    }
    const fields = { ...await alumniFields(data), graduation_year: gradYear, student_status: 'graduated' };
    const code = String(alumniId).trim();
    const existing = await prisma.profile.findFirst({ where: { profile_id: code, student_id: { not: null } } });

    await prisma.$transaction((tx) => existing?.account_id
      ? updateStudent(tx, { studentId: existing.student_id, fields, actorId: req.user.id })
      : registerStudent(tx, {
          code,
          email: data.contact_info?.email || data.email || `${code}@alumni.sskru.ac.th`,
          fields,
          actorId: req.user.id
        }));
    const profile = await prisma.profile.findUnique({ where: { profile_id: code } });

    // Add Employment if provided
    if (data.workplace || data.company_name) {
      await prisma.alumniEmployment.create({
        data: {
          student_id: profile.student_id,
          company_name: data.workplace || data.company_name,
          position: data.position || 'พนักงาน',
          department: data.work_department || null,
          job_type: data.job_type || 'full_time',
          is_current: true,
          location: data.work_location || null
        }
      });
    }

    res.status(201).json({
      success: true,
      message: 'เพิ่มข้อมูลศิษย์เก่าสำเร็จ — เข้าสู่ระบบผ่าน LASC ERP',
      data: profile
    });
  } catch (error) {
    sendError(res, error, 'Error creating alumni');
  }
};

// @desc    Update alumni
// @route   PUT /api/alumni/:id
// @access  Private (Admin/Alumni)
exports.updateAlumni = async (req, res) => {
  try {
    const data = req.body;
    const profile = await findStudent(req.params.id);
    assertCanWrite(req.user, profile.student_id);
    const isAdmin = req.user.role === 'admin';
    const fields = await alumniFields(data);
    // สาขาและข้อมูลสำเร็จการศึกษาเป็นของแอดมิน
    if (!isAdmin) for (const key of ['department_id', 'graduation_year', 'graduation_batch', 'graduation_date']) delete fields[key];

    await prisma.$transaction(async (tx) => {
      await updateStudent(tx, { studentId: profile.student_id, fields, expectedUpdatedAt: data.expected_updated_at, actorId: req.user.id });
      const email = data.email || data.contact_info?.email;
      if (isAdmin && email && !email.endsWith('@alumni.local')) await updateStudentAccount(tx, { studentId: profile.student_id, email, actorId: req.user.id });
    });

    // Update or add Employment
    if (data.workplace || data.company_name) {
      const currentEmp = await prisma.alumniEmployment.findFirst({
        where: { student_id: profile.student_id, is_current: true }
      });

      if (currentEmp) {
        await prisma.alumniEmployment.update({
          where: { id: currentEmp.id },
          data: {
            company_name: data.workplace || data.company_name,
            position: data.position || currentEmp.position,
            location: data.work_location !== undefined ? data.work_location : currentEmp.location
          }
        });
      } else {
        await prisma.alumniEmployment.create({
          data: {
            student_id: profile.student_id,
            company_name: data.workplace || data.company_name,
            position: data.position || 'พนักงาน',
            location: data.work_location || null,
            is_current: true
          }
        });
      }
    }

    const updatedProfile = await prisma.profile.findUnique({ where: { profile_id: profile.profile_id } });
    res.json({ success: true, message: 'Alumni updated successfully', data: updatedProfile });
  } catch (error) {
    sendError(res, error, 'Error updating alumni');
  }
};

// @desc    Delete alumni
// @route   DELETE /api/alumni/:id
// @access  Private (Admin)
exports.deleteAlumni = async (req, res) => {
  try {
    const profile = await findStudent(req.params.id);
    // ทะเบียนกลางใช้ร่วมกับ มคอ.5 และสหกิจศึกษา จึงไม่ลบประวัติ ปิดเฉพาะบัญชี
    await prisma.$transaction((tx) => updateStudentAccount(tx, { studentId: profile.student_id, active: false, actorId: req.user.id }));
    res.json({ success: true, message: 'ปิดการใช้งานบัญชีแล้ว ข้อมูลในทะเบียนกลางยังคงอยู่' });
  } catch (error) {
    sendError(res, error, 'Error deleting alumni');
  }
};

// ==========================================
// ALUMNI EMPLOYMENT CRUD
// ==========================================

// @desc    Add employment for alumni
// @route   POST /api/alumni/employment
// @access  Private (Admin/Alumni)
exports.addEmployment = async (req, res) => {
  try {
    const { profile_id, company_name, position, department, job_type, start_date, end_date, is_current, description, location, company_url } = req.body;

    if (!profile_id || !company_name || !position) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุรหัสศิษย์เก่า บริษัท และตำแหน่ง' });
    }

    const { student_id } = await findStudent(profile_id);
    assertCanWrite(req.user, student_id);

    // If marked current, mark other employments of this profile as not current
    if (is_current) {
      await prisma.alumniEmployment.updateMany({
        where: { student_id },
        data: { is_current: false }
      });
    }

    const employment = await prisma.alumniEmployment.create({
      data: {
        student_id,
        company_name,
        position,
        department: department || null,
        job_type: job_type || 'full_time',
        start_date: start_date ? new Date(start_date) : null,
        end_date: end_date ? new Date(end_date) : null,
        is_current: is_current !== undefined ? Boolean(is_current) : true,
        description: description || null,
        location: location || null,
        company_url: company_url || null
      }
    });

    res.status(201).json({ success: true, message: 'เพิ่มประวัติการทำงานสำเร็จ', data: employment });
  } catch (error) {
    sendError(res, error, 'Error adding employment');
  }
};

// @desc    Update employment
// @route   PUT /api/alumni/employment/:id
// @access  Private (Admin/Alumni)
exports.updateEmployment = async (req, res) => {
  try {
    const empId = parseInt(req.params.id);
    const data = req.body;

    const existing = await prisma.alumniEmployment.findUnique({ where: { id: empId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Employment record not found' });
    assertCanWrite(req.user, existing.student_id);

    if (data.is_current) {
      await prisma.alumniEmployment.updateMany({
        where: { student_id: existing.student_id },
        data: { is_current: false }
      });
    }

    const updated = await prisma.alumniEmployment.update({
      where: { id: empId },
      data: {
        company_name: data.company_name || existing.company_name,
        position: data.position || existing.position,
        department: data.department !== undefined ? data.department : existing.department,
        job_type: data.job_type || existing.job_type,
        start_date: data.start_date ? new Date(data.start_date) : existing.start_date,
        end_date: data.end_date ? new Date(data.end_date) : existing.end_date,
        is_current: data.is_current !== undefined ? Boolean(data.is_current) : existing.is_current,
        description: data.description !== undefined ? data.description : existing.description,
        location: data.location !== undefined ? data.location : existing.location,
        company_url: data.company_url !== undefined ? data.company_url : existing.company_url
      }
    });

    res.json({ success: true, message: 'แก้ไขประวัติการทำงานสำเร็จ', data: updated });
  } catch (error) {
    sendError(res, error, 'Error updating employment');
  }
};

// @desc    Delete employment
// @route   DELETE /api/alumni/employment/:id
// @access  Private (Admin/Alumni)
exports.deleteEmployment = async (req, res) => {
  try {
    const empId = parseInt(req.params.id);
    const existing = await prisma.alumniEmployment.findUnique({ where: { id: empId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Employment record not found' });
    assertCanWrite(req.user, existing.student_id);
    await prisma.alumniEmployment.delete({ where: { id: empId } });
    res.json({ success: true, message: 'ลบประวัติการทำงานสำเร็จ' });
  } catch (error) {
    sendError(res, error, 'Error deleting employment');
  }
};
