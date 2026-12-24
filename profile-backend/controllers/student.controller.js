const prisma = require('../prismaClient');
const bcrypt = require('bcryptjs');

// Helper to resolve profile by id (number) or profile_id (string)
const findProfileByIdOrCode = async (idOrCode) => {
  const isNum = !isNaN(parseInt(idOrCode)) && /^\d+$/.test(idOrCode) && idOrCode.length < 10;
  return await prisma.profile.findFirst({
    where: isNum ? { OR: [{ id: parseInt(idOrCode) }, { profile_id: idOrCode }] } : { profile_id: idOrCode },
    include: {
      faculty: true,
      department: true,
      addresses: true,
      educations: { orderBy: { order_index: 'asc' } },
      studentSkills: { include: { skill: true } },
      internships: { orderBy: { start_date: 'desc' } },
      studentProjects: { orderBy: { created_at: 'desc' }, include: { files: true } },
      alumniEmployments: { orderBy: { is_current: 'desc' } }
    }
  });
};

// นักศึกษา/ศิษย์เก่าเขียนได้เฉพาะข้อมูลของตัวเอง (username = profile_id); role อื่นเป็นไปตาม route เดิม
const canWriteStudentRecord = (user, profileId) =>
  !['student', 'alumni'].includes(user.role) || user.username === profileId;

const denyStudentWrite = (res) =>
  res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์แก้ไขข้อมูลของนักศึกษาคนอื่น' });

// ฟิลด์ที่นักศึกษาแก้ไขของตัวเองได้ — role, status, student_status, สาขา และข้อมูลสำเร็จการศึกษาเป็นของ admin
const STUDENT_EDITABLE_FIELDS = ['prefix', 'first_name', 'last_name', 'first_name_en', 'last_name_en', 'phone', 'bio', 'email'];

const pickFields = (source, fields) =>
  Object.fromEntries(fields.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]));

// @desc    Get all students
// @route   GET /api/students
// @access  Private
exports.getAllStudents = async (req, res) => {
  try {
    const { faculty, department, department_id, year, status, search, type } = req.query;
    const filterType = (type || 'current').toLowerCase().trim();
    const where = {};

    // 1. Department Mapping (รองรับทั้ง id ตัวเลข, department_id รหัสข้อความ, และชื่อสาขา)
    if (department_id && typeof department_id === 'string' && department_id.trim() !== '') {
      const deptTrim = department_id.trim();
      const parsedDeptNum = parseInt(deptTrim, 10);
      
      let targetDept = null;
      // ตรวจสอบตาม id ตัวเลข (Primary Key ในตาราง departments)
      if (!isNaN(parsedDeptNum)) {
        targetDept = await prisma.department.findUnique({
          where: { id: parsedDeptNum }
        });
      }

      // ตรวจสอบตาม department_id code (เช่น 'DEPT-1')
      if (!targetDept) {
        targetDept = await prisma.department.findUnique({
          where: { department_id: deptTrim }
        });
      }

      // ตรวจสอบตาม mapping utility หรือชื่อสาขาวิชา
      if (!targetDept) {
        const { getDepartmentNameById } = require('../utils/departments');
        const deptName = getDepartmentNameById(deptTrim);
        if (deptName !== "ไม่ระบุสาขาวิชา") {
          targetDept = await prisma.department.findFirst({
            where: { department_name: deptName }
          });
        }
      }

      if (!targetDept) {
        targetDept = await prisma.department.findFirst({
          where: { department_name: { contains: deptTrim } }
        });
      }

      if (targetDept) {
        where.department_id = targetDept.id;
      } else {
        where.department_id = -1;
      }
    } else if (Array.isArray(department_id)) {
      return res.status(400).json({ success: false, message: 'Invalid department_id format' });
    }

    if (faculty && typeof faculty === 'string' && faculty.trim() !== '') {
      const targetFac = await prisma.faculty.findFirst({ where: { faculty_name: faculty.trim() } });
      if (targetFac) where.faculty_id = targetFac.id;
      else where.faculty_id = -1;
    }

    if (department && typeof department === 'string' && department.trim() !== '') {
      const targetDeptFilter = await prisma.department.findFirst({ 
        where: { department_name: { contains: department.trim() } } 
      });
      if (targetDeptFilter) where.department_id = targetDeptFilter.id;
      else where.department_id = -1;
    }

    if (search && typeof search === 'string' && search.trim() !== '') {
      const searchStr = search.trim();
      where.OR = [
        { firstname: { contains: searchStr } },
        { lastname: { contains: searchStr } },
        { profile_id: { contains: searchStr } }
      ];
    }

    // 2. Users filter — ครอบคลุมทั้ง role 'student' และ 'alumni' เพื่อรองรับข้อมูลจริงในระบบ
    const userWhere = { role: { in: ['student', 'alumni'] } };
    if (status && typeof status === 'string' && status.trim() !== '') {
      userWhere.isActive = status.trim() === 'Active';
    }
    
    let users = await prisma.user.findMany({ where: userWhere });

    // Dynamic Filter ตามรหัสรุ่นจาก Student ID / Username:
    // current: 2 ตัวแรก >= 66
    // alumni: 2 ตัวแรก < 66
    // all: ไม่กรองรุ่น
    if (filterType === 'current') {
      users = users.filter(u => {
        const match = u.username && u.username.match(/^(\d{2})/);
        return match && parseInt(match[1], 10) >= 66;
      });
    } else if (filterType === 'alumni') {
      users = users.filter(u => {
        const match = u.username && u.username.match(/^(\d{2})/);
        return (match && parseInt(match[1], 10) < 66) || u.role === 'alumni';
      });
    }

    if (users.length === 0) {
      return res.json({ success: true, count: 0, data: [] });
    }

    const userUsernames = users.map(u => u.username);
    
    // 3. Fetch Profiles in chunks
    let profiles = [];
    const CHUNK_SIZE = 1000;
    
    for (let i = 0; i < userUsernames.length; i += CHUNK_SIZE) {
      const chunk = userUsernames.slice(i, i + CHUNK_SIZE);
      const profilesChunk = await prisma.profile.findMany({
        where: {
          ...where,
          profile_id: { in: chunk }
        },
        orderBy: { profile_id: 'desc' }
      });
      profiles = profiles.concat(profilesChunk);
    }

    // 4. Fetch latest effective promotions for these profiles (where effective_date <= today)
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const profileIds = profiles.map(p => p.profile_id);
    const promotionMap = new Map();

    if (profileIds.length > 0) {
      const effectiveHistories = await prisma.promotionHistory.findMany({
        where: {
          profile_id: { in: profileIds },
          status: 'promoted',
          batch: {
            status: 'executed',
            effective_date: { lte: endOfToday }
          }
        },
        include: {
          batch: {
            select: { academic_year: true, effective_date: true }
          }
        },
        orderBy: [
          { batch: { academic_year: 'desc' } },
          { batch: { effective_date: 'desc' } },
          { id: 'desc' }
        ]
      });

      for (const h of effectiveHistories) {
        if (!promotionMap.has(h.profile_id)) {
          promotionMap.set(h.profile_id, h);
        }
      }
    }

    const faculties = await prisma.faculty.findMany();
    const departments = await prisma.department.findMany();
    const facultyMap = {};
    faculties.forEach(f => facultyMap[f.id] = f.faculty_name);
    const departmentMap = {};
    departments.forEach(d => departmentMap[d.id] = d.department_name);

    const userMap = {};
    users.forEach(u => { userMap[u.username] = u; });

    const parsedYearFilter = (year && typeof year === 'string' && year.trim() !== '') 
      ? parseInt(year.trim(), 10) 
      : null;

    let students = profiles.map(p => {
      const user = userMap[p.profile_id];
      if (!user) return null;

      const promo = promotionMap.get(p.profile_id);
      let calYear;
      let isGraduatedByPromo = false;

      if (promo) {
        calYear = promo.to_year;
        if (calYear >= 5) {
          isGraduatedByPromo = true;
        }
      } else {
        const entryBE = 2500 + parseInt(p.profile_id.substring(0, 2), 10);
        const currentBE = new Date().getFullYear() + 543;
        calYear = Math.max(1, currentBE - entryBE + 1);
      }

      const isGraduated = p.student_status === 'graduated' || p.graduation_year !== null || isGraduatedByPromo || user.role === 'alumni';

      // กรองตาม filterType
      if (filterType === 'current') {
        const match = p.profile_id && p.profile_id.match(/^(\d{2})/);
        const isOldBatch = match && parseInt(match[1], 10) < 66;
        if (isGraduated || isOldBatch) return null;
      } else if (filterType === 'alumni') {
        const match = p.profile_id && p.profile_id.match(/^(\d{2})/);
        const isOldBatch = match && parseInt(match[1], 10) < 66;
        if (!isGraduated && !isOldBatch) return null;
      }

      // กรองตาม year ถ้ามีระบุ
      if (parsedYearFilter && !isNaN(parsedYearFilter) && calYear !== parsedYearFilter) {
        return null;
      }

      return {
        id: p.id,
        student_id: p.profile_id,
        prefix: p.prefix,
        first_name: p.firstname,
        last_name: p.lastname,
        first_name_en: p.first_name_en || '',
        last_name_en: p.last_name_en || '',
        faculty: facultyMap[p.faculty_id] || '',
        faculty_id: p.faculty_id,
        department: departmentMap[p.department_id] || '',
        department_id: p.department_id ? p.department_id.toString() : '',
        year: calYear,
        student_status: isGraduated ? 'graduated' : (p.student_status || 'active'),
        status: user.isActive ? 'Active' : 'Inactive',
        email: (user.email && !user.email.includes('@student.sskru.ac.th'))
          ? user.email
          : `stu${p.profile_id}@sskru.ac.th`,
        phone: p.phone || '',
        avatar_url: p.avatar_url || '',
        userId: user.id
      };
    }).filter(Boolean);

    res.json({
      success: true,
      count: students.length,
      data: students
    });
  } catch (error) {
    console.error('API Error in getAllStudents:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error fetching students',
      error: error.message
    });
  }
};

// @desc    Get single student with full details
// @route   GET /api/students/:id
// @access  Private
exports.getStudent = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const user = await prisma.user.findFirst({
      where: { username: profile.profile_id }
    });

    // Find Thesis / Senior Project
    const thesisProjects = await prisma.project.findMany({
      where: {
        OR: [
          { created_by_profile_id: profile.profile_id },
          { members: { some: { profile_id: profile.profile_id } } }
        ]
      },
      include: {
        advisor: true,
        members: { include: { profile: true } }
      }
    });

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const latestPromo = await prisma.promotionHistory.findFirst({
      where: {
        profile_id: profile.profile_id,
        status: 'promoted',
        batch: {
          status: 'executed',
          effective_date: { lte: endOfToday }
        }
      },
      include: {
        batch: {
          select: { academic_year: true, effective_date: true }
        }
      },
      orderBy: [
        { batch: { academic_year: 'desc' } },
        { batch: { effective_date: 'desc' } },
        { id: 'desc' }
      ]
    });

    const entryBE = profile.profile_id && /^\d{2}/.test(profile.profile_id)
      ? 2500 + parseInt(profile.profile_id.substring(0, 2), 10)
      : null;
    const currentBE = new Date().getFullYear() + 543;
    const yearLevel = latestPromo ? latestPromo.to_year : (entryBE ? Math.max(1, currentBE - entryBE + 1) : 1);
    const isGraduated = profile.student_status === 'graduated' || profile.graduation_year !== null || yearLevel >= 5 || user?.role === 'alumni';

    const data = {
      id: profile.id,
      student_id: profile.profile_id,
      prefix: profile.prefix || '',
      first_name: profile.firstname,
      last_name: profile.lastname,
      first_name_en: profile.first_name_en || '',
      last_name_en: profile.last_name_en || '',
      phone: profile.phone || '',
      birth_date: profile.birth_date,
      avatar_url: profile.avatar_url || '',
      bio: profile.bio || '',
      graduation_year: profile.graduation_year || (entryBE ? entryBE + 4 : null),
      graduation_batch: profile.graduation_batch || '',
      graduation_date: profile.graduation_date,
      student_status: isGraduated ? 'graduated' : (profile.student_status || 'active'),
      entry_year: entryBE,
      year: yearLevel,
      status: user?.isActive ? 'Active' : 'Inactive',
      role: user?.role || 'student',
      faculty: profile.faculty?.faculty_name || '',
      faculty_id: profile.faculty_id,
      department: profile.department?.department_name || '',
      department_id: profile.department?.department_id || '',
      contact_info: {
        email: (user?.email && !user?.email.includes('@student.sskru.ac.th'))
          ? user.email
          : `stu${profile.profile_id}@sskru.ac.th`,
        phone: profile.phone || '',
        linkedin: profile.linkedin_url || '',
        github: profile.github_url || '',
        portfolio: profile.portfolio_url || ''
      },
      addresses: profile.addresses,
      skills: profile.studentSkills.map(s => ({
        id: s.id,
        skill_id: s.skill.id,
        name: s.skill.name,
        category: s.skill.category,
        level: s.level
      })),
      internships: profile.internships,
      student_projects: profile.studentProjects,
      thesis_projects: thesisProjects,
      employments: profile.alumniEmployments,
      user: user ? {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        isActive: user.isActive
      } : null
    };

    res.json({ success: true, data });
  } catch (error) {
    console.error('Error in getStudent:', error);
    res.status(500).json({ success: false, message: 'Error fetching student details', error: error.message });
  }
};

// @desc    Get student by Student ID Code (Autofill support)
// @route   GET /api/students/code/:student_id
// @access  Private
exports.getStudentByCode = async (req, res) => {
  try {
    const code = req.params.student_id;
    const profile = await prisma.profile.findUnique({
      where: { profile_id: code },
      include: { faculty: true, department: true }
    });

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student ID not found' });
    }

    const user = await prisma.user.findUnique({
      where: { username: code }
    });

    res.json({
      success: true,
      data: {
        id: profile.id,
        student_id: profile.profile_id,
        prefix: profile.prefix || '',
        first_name: profile.firstname,
        last_name: profile.lastname,
        first_name_en: profile.first_name_en || '',
        last_name_en: profile.last_name_en || '',
        faculty: profile.faculty?.faculty_name || '',
        faculty_id: profile.faculty_id,
        department: profile.department?.department_name || '',
        department_id: profile.department?.department_id || '',
        email: (user?.email && !user?.email.includes('@student.sskru.ac.th'))
          ? user.email
          : `stu${profile.profile_id}@sskru.ac.th`,
        phone: profile.phone || '',
        graduation_year: profile.graduation_year || null
      }
    });
  } catch (error) {
    console.error('Error in getStudentByCode:', error);
    res.status(500).json({ success: false, message: 'Error fetching student by code', error: error.message });
  }
};

// @desc    Get complete Resume data
// @route   GET /api/students/:id/resume
// @access  Private
exports.getResume = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student/Profile not found' });
    }

    // Authorization: Students can only view their own resume
    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to access this resume' });
    }

    const user = await prisma.user.findFirst({
      where: { username: profile.profile_id }
    });

    // Fetch or create Resume record for this student
    let resumeRecord = await prisma.resume.findUnique({
      where: { profile_id: profile.profile_id },
      include: {
        works: {
          orderBy: { order_index: 'asc' },
          include: {
            portfolioWork: {
              include: { files: true }
            }
          }
        }
      }
    });

    if (!resumeRecord) {
      resumeRecord = await prisma.resume.create({
        data: { profile_id: profile.profile_id },
        include: {
          works: {
            include: {
              portfolioWork: {
                include: { files: true }
              }
            }
          }
        }
      });
    }

    const selectedPortfolioWorks = (resumeRecord.works || [])
      .map(w => w.portfolioWork)
      .filter(Boolean);
    const selectedPortfolioWorkIds = (resumeRecord.works || []).map(w => w.portfolio_work_id);

    // Thesis project
    const thesis = await prisma.project.findFirst({
      where: {
        OR: [
          { created_by_profile_id: profile.profile_id },
          { members: { some: { profile_id: profile.profile_id } } }
        ]
      },
      include: {
        advisor: { include: { department: true } },
        members: { include: { profile: true } }
      }
    });

    // Categorize skills
    const skillsByCategory = {
      programming: [],
      framework: [],
      database: [],
      tools: [],
      soft_skills: [],
      language: [],
      other: []
    };

    profile.studentSkills.forEach(s => {
      const cat = s.skill.category || 'other';
      if (!skillsByCategory[cat]) skillsByCategory[cat] = [];
      skillsByCategory[cat].push({
        id: s.id,
        skill_id: s.skill.id,
        name: s.skill.name,
        level: s.level
      });
    });

    const currentAddress = profile.addresses.find(a => a.type === 'current') || null;
    const registeredAddress = profile.addresses.find(a => a.type === 'registered') || null;

    const entryBE = profile.profile_id && /^\d{2}/.test(profile.profile_id)
      ? 2500 + parseInt(profile.profile_id.substring(0, 2), 10)
      : null;

    const resumeData = {
      profile: {
        id: profile.id,
        profile_id: profile.profile_id,
        prefix: profile.prefix || '',
        first_name: profile.firstname,
        last_name: profile.lastname,
        first_name_en: profile.first_name_en || '',
        last_name_en: profile.last_name_en || '',
        full_name_th: `${profile.prefix || ''} ${profile.firstname} ${profile.lastname}`.trim(),
        full_name_en: (profile.first_name_en && profile.last_name_en) 
          ? `${profile.first_name_en} ${profile.last_name_en}`.trim() 
          : '',
        phone: profile.phone || '',
        email: (user?.email && !user?.email.includes('@student.sskru.ac.th'))
          ? user.email
          : `stu${profile.profile_id}@sskru.ac.th`,
        birth_date: profile.birth_date,
        avatar_url: profile.avatar_url || '',
        bio: profile.bio || 'มุ่งมั่นนำความรู้และทักษะด้านเทคโนโลยีสารสนเทศมาพัฒนาโซลูชันที่มีประสิทธิภาพ',
        linkedin_url: profile.linkedin_url || '',
        github_url: profile.github_url || '',
        portfolio_url: profile.portfolio_url || ''
      },
      education: {
        university: 'มหาวิทยาลัยราชภัฏศรีสะเกษ (Sisaket Rajabhat University)',
        faculty: profile.faculty?.faculty_name || '',
        department: profile.department?.department_name || '',
        entry_year: entryBE,
        graduation_year: profile.graduation_year || (entryBE ? entryBE + 4 : null),
        status: user?.role === 'alumni' ? 'จบการศึกษาแล้ว (Graduated)' : 'กำลังศึกษา (Studying)'
      },
      educations: profile.educations || [],
      addresses: {
        current: currentAddress,
        registered: registeredAddress
      },
      skills: profile.studentSkills.map(s => ({
        id: s.id,
        name: s.skill.name,
        category: s.skill.category,
        level: s.level
      })),
      skills_by_category: skillsByCategory,
      internships: profile.internships,
      resume_id: resumeRecord.id,
      selected_project_ids: selectedPortfolioWorkIds,
      selected_projects: selectedPortfolioWorks,
      student_projects: selectedPortfolioWorks,
      all_student_projects: profile.studentProjects,
      thesis_project: thesis ? {
        id: thesis.id,
        project_id: thesis.project_id,
        title_th: thesis.title_th,
        title_en: thesis.title_en,
        description: thesis.description,
        advisor: thesis.advisor ? `${thesis.advisor.firstname} ${thesis.advisor.lastname}`.trim() : '',
        status: thesis.status,
        year: thesis.year,
        has_award: thesis.has_award,
        document_url: thesis.document_url
      } : null,
      employments: profile.alumniEmployments
    };

    res.json({ success: true, data: resumeData });
  } catch (error) {
    console.error('Error fetching resume:', error);
    res.status(500).json({ success: false, message: 'Error generating resume', error: error.message });
  }
};

// @desc    Update Resume data (personal info, addresses, social links)
// @route   PUT /api/students/:id/resume
// @access  Private
exports.updateResume = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student/Profile not found' });
    }

    // Authorization: Students can only update their own resume
    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to update this resume' });
    }

    let {
      first_name_en,
      last_name_en,
      phone,
      birth_date,
      bio,
      avatar_url,
      linkedin_url,
      github_url,
      portfolio_url,
      current_address,
      registered_address,
      house_no,
      village_no,
      road,
      subdistrict,
      district,
      province,
      postal_code
    } = req.body;

    if (!current_address && (house_no || village_no || road || subdistrict || district || province || postal_code)) {
      current_address = { house_no, village_no, road, subdistrict, district, province, postal_code };
    }

    // 1. Update Profile fields
    await prisma.profile.update({
      where: { id: profile.id },
      data: {
        first_name_en: first_name_en !== undefined ? first_name_en : profile.first_name_en,
        last_name_en: last_name_en !== undefined ? last_name_en : profile.last_name_en,
        phone: phone !== undefined ? phone : profile.phone,
        birth_date: birth_date ? new Date(birth_date) : profile.birth_date,
        bio: bio !== undefined ? bio : profile.bio,
        avatar_url: avatar_url !== undefined ? avatar_url : profile.avatar_url,
        linkedin_url: linkedin_url !== undefined ? linkedin_url : profile.linkedin_url,
        github_url: github_url !== undefined ? github_url : profile.github_url,
        portfolio_url: portfolio_url !== undefined ? portfolio_url : profile.portfolio_url
      }
    });

    const buildAddressLine = (addr) => {
      if (!addr) return '';
      const parts = [
        addr.house_no ? `บ้านเลขที่ ${addr.house_no}` : '',
        addr.village_no ? `หมู่ที่ ${addr.village_no}` : '',
        addr.road ? `ถนน ${addr.road}` : '',
        addr.subdistrict ? `ตำบล/แขวง ${addr.subdistrict}` : '',
        addr.district ? `อำเภอ/เขต ${addr.district}` : '',
        addr.province ? `จังหวัด ${addr.province}` : '',
        addr.postal_code || ''
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(' ') : (addr.address_line || '');
    };

    // 2. Upsert Current Address
    if (current_address) {
      const existingCurrent = await prisma.studentAddress.findFirst({
        where: { profile_id: profile.profile_id, type: 'current' }
      });

      const currentData = {
        house_no: current_address.house_no || null,
        village_no: current_address.village_no || null,
        road: current_address.road || null,
        subdistrict: current_address.subdistrict || null,
        district: current_address.district || null,
        province: current_address.province || null,
        postal_code: current_address.postal_code || null,
        address_line: current_address.address_line || buildAddressLine(current_address)
      };

      if (existingCurrent) {
        await prisma.studentAddress.update({
          where: { id: existingCurrent.id },
          data: currentData
        });
      } else {
        await prisma.studentAddress.create({
          data: {
            profile_id: profile.profile_id,
            type: 'current',
            ...currentData
          }
        });
      }
    }

    // 3. Upsert Registered Address
    if (registered_address) {
      const existingReg = await prisma.studentAddress.findFirst({
        where: { profile_id: profile.profile_id, type: 'registered' }
      });

      const registeredData = {
        house_no: registered_address.house_no || null,
        village_no: registered_address.village_no || null,
        road: registered_address.road || null,
        subdistrict: registered_address.subdistrict || null,
        district: registered_address.district || null,
        province: registered_address.province || null,
        postal_code: registered_address.postal_code || null,
        address_line: registered_address.address_line || buildAddressLine(registered_address)
      };

      if (existingReg) {
        await prisma.studentAddress.update({
          where: { id: existingReg.id },
          data: registeredData
        });
      } else {
        await prisma.studentAddress.create({
          data: {
            profile_id: profile.profile_id,
            type: 'registered',
            ...registeredData
          }
        });
      }
    }

    res.json({ success: true, message: 'บันทึกข้อมูล Resume สำเร็จ' });
  } catch (error) {
    console.error('Error updating resume:', error);
    res.status(500).json({ success: false, message: 'Error updating resume', error: error.message });
  }
};

// ==========================================
// RESUME PORTFOLIO WORKS (SELECTION)
// ==========================================

// @desc    Get selected portfolio works for Resume
// @route   GET /api/students/:id/resume/works
// @access  Private
exports.getResumeWorks = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student/Profile not found' });
    }

    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to access this resume' });
    }

    let resumeRecord = await prisma.resume.findUnique({
      where: { profile_id: profile.profile_id },
      include: {
        works: {
          orderBy: { order_index: 'asc' },
          include: {
            portfolioWork: {
              include: { files: true }
            }
          }
        }
      }
    });

    if (!resumeRecord) {
      resumeRecord = await prisma.resume.create({
        data: { profile_id: profile.profile_id },
        include: {
          works: {
            include: {
              portfolioWork: {
                include: { files: true }
              }
            }
          }
        }
      });
    }

    const selectedWorks = (resumeRecord.works || [])
      .map(w => w.portfolioWork)
      .filter(Boolean);
    const selectedIds = (resumeRecord.works || []).map(w => w.portfolio_work_id);

    res.json({
      success: true,
      resume_id: resumeRecord.id,
      selected_ids: selectedIds,
      count: selectedWorks.length,
      data: selectedWorks
    });
  } catch (error) {
    console.error('Error fetching resume works:', error);
    res.status(500).json({ success: false, message: 'Error fetching resume works', error: error.message });
  }
};

// @desc    Sync / Batch select portfolio works for Resume
// @route   PUT /api/students/:id/resume/works
// @access  Private
exports.syncResumeWorks = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student/Profile not found' });
    }

    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to update this resume' });
    }

    const { portfolio_work_ids } = req.body;
    const ids = Array.isArray(portfolio_work_ids)
      ? portfolio_work_ids.map(id => parseInt(id, 10)).filter(id => !isNaN(id))
      : [];

    // Verify all portfolio works belong to this student (prevents unauthorized linking)
    let validIds = [];
    if (ids.length > 0) {
      const studentProjects = await prisma.studentProject.findMany({
        where: {
          profile_id: profile.profile_id,
          id: { in: ids }
        },
        select: { id: true }
      });
      // Preserve requested order
      const validSet = new Set(studentProjects.map(p => p.id));
      validIds = ids.filter(id => validSet.has(id));
    }

    let resumeRecord = await prisma.resume.findUnique({
      where: { profile_id: profile.profile_id }
    });

    if (!resumeRecord) {
      resumeRecord = await prisma.resume.create({
        data: { profile_id: profile.profile_id }
      });
    }

    // Atomically replace resume_works without touching student_projects
    await prisma.$transaction(async (tx) => {
      await tx.resumeWork.deleteMany({
        where: { resume_id: resumeRecord.id }
      });

      if (validIds.length > 0) {
        await tx.resumeWork.createMany({
          data: validIds.map((workId, index) => ({
            resume_id: resumeRecord.id,
            portfolio_work_id: workId,
            order_index: index
          }))
        });
      }
    });

    res.json({
      success: true,
      message: 'บันทึกการเลือกผลงานลงเรซูเม่เรียบร้อยแล้ว',
      selected_ids: validIds,
      count: validIds.length
    });
  } catch (error) {
    console.error('Error syncing resume works:', error);
    res.status(500).json({ success: false, message: 'Error syncing resume works', error: error.message });
  }
};

// @desc    Add a single portfolio work to Resume
// @route   POST /api/students/:id/resume/works
// @access  Private
exports.addResumeWork = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student/Profile not found' });
    }

    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to update this resume' });
    }

    const { portfolio_work_id } = req.body;
    const workId = parseInt(portfolio_work_id, 10);
    if (isNaN(workId)) {
      return res.status(400).json({ success: false, message: 'Invalid portfolio_work_id' });
    }

    // Verify project belongs to this student
    const project = await prisma.studentProject.findFirst({
      where: { id: workId, profile_id: profile.profile_id }
    });
    if (!project) {
      return res.status(404).json({ success: false, message: 'Portfolio work not found for this student' });
    }

    let resumeRecord = await prisma.resume.findUnique({
      where: { profile_id: profile.profile_id }
    });

    if (!resumeRecord) {
      resumeRecord = await prisma.resume.create({
        data: { profile_id: profile.profile_id }
      });
    }

    // Upsert or insert if not existing
    const existing = await prisma.resumeWork.findUnique({
      where: {
        resume_id_portfolio_work_id: {
          resume_id: resumeRecord.id,
          portfolio_work_id: workId
        }
      }
    });

    if (!existing) {
      await prisma.resumeWork.create({
        data: {
          resume_id: resumeRecord.id,
          portfolio_work_id: workId
        }
      });
    }

    res.status(201).json({ success: true, message: 'เพิ่มผลงานเข้าเรซูเม่สำเร็จ', portfolio_work_id: workId });
  } catch (error) {
    console.error('Error adding resume work:', error);
    res.status(500).json({ success: false, message: 'Error adding resume work', error: error.message });
  }
};

// @desc    Remove a portfolio work from Resume
// @route   DELETE /api/students/:id/resume/works/:workId
// @access  Private
exports.removeResumeWork = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'Student/Profile not found' });
    }

    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to update this resume' });
    }

    const workId = parseInt(req.params.workId, 10);
    if (isNaN(workId)) {
      return res.status(400).json({ success: false, message: 'Invalid workId' });
    }

    const resumeRecord = await prisma.resume.findUnique({
      where: { profile_id: profile.profile_id }
    });

    if (resumeRecord) {
      await prisma.resumeWork.deleteMany({
        where: {
          resume_id: resumeRecord.id,
          OR: [
            { portfolio_work_id: workId },
            { id: workId }
          ]
        }
      });
    }

    res.json({ success: true, message: 'ยกเลิกผลงานออกจากเรซูเม่สำเร็จ' });
  } catch (error) {
    console.error('Error removing resume work:', error);
    res.status(500).json({ success: false, message: 'Error removing resume work', error: error.message });
  }
};

// ==========================================
// STUDENT SKILLS CRUD
// ==========================================

// @desc    Get student skills
// @route   GET /api/students/:id/skills
// @access  Private
exports.getStudentSkills = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });

    const studentSkills = await prisma.studentSkill.findMany({
      where: { profile_id: profile.profile_id },
      include: { skill: true }
    });

    const result = studentSkills.map(s => ({
      id: s.id,
      skill_id: s.skill.id,
      name: s.skill.name,
      category: s.skill.category,
      level: s.level
    }));

    res.json({ success: true, count: result.length, data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching skills', error: error.message });
  }
};

// @desc    Add skill to student
// @route   POST /api/students/:id/skills
// @access  Private
exports.addStudentSkill = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });
    if (!canWriteStudentRecord(req.user, profile.profile_id)) return denyStudentWrite(res);

    const { skill_id, skill_name, category, level } = req.body;

    let targetSkillId = skill_id;
    if (!targetSkillId && skill_name) {
      // Find or create skill
      let skill = await prisma.skill.findUnique({ where: { name: skill_name.trim() } });
      if (!skill) {
        skill = await prisma.skill.create({
          data: {
            name: skill_name.trim(),
            category: category || 'other'
          }
        });
      }
      targetSkillId = skill.id;
    }

    if (!targetSkillId) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุทักษะ (skill_id หรือ skill_name)' });
    }

    const studentSkill = await prisma.studentSkill.upsert({
      where: {
        profile_id_skill_id: {
          profile_id: profile.profile_id,
          skill_id: targetSkillId
        }
      },
      update: {
        level: level || 'intermediate'
      },
      create: {
        profile_id: profile.profile_id,
        skill_id: targetSkillId,
        level: level || 'intermediate'
      },
      include: { skill: true }
    });

    res.status(201).json({
      success: true,
      message: 'เพิ่มทักษะสำเร็จ',
      data: {
        id: studentSkill.id,
        skill_id: studentSkill.skill.id,
        name: studentSkill.skill.name,
        category: studentSkill.skill.category,
        level: studentSkill.level
      }
    });
  } catch (error) {
    console.error('Error adding skill:', error);
    res.status(500).json({ success: false, message: 'Error adding skill', error: error.message });
  }
};

// @desc    Delete student skill
// @route   DELETE /api/students/:id/skills/:skillId
// @access  Private
exports.deleteStudentSkill = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });
    if (!canWriteStudentRecord(req.user, profile.profile_id)) return denyStudentWrite(res);

    const skillIdParam = parseInt(req.params.skillId);

    // Can delete by studentSkill id or by skill_id
    await prisma.studentSkill.deleteMany({
      where: {
        profile_id: profile.profile_id,
        OR: [{ id: skillIdParam }, { skill_id: skillIdParam }]
      }
    });

    res.json({ success: true, message: 'ลบทักษะสำเร็จ' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting skill', error: error.message });
  }
};

// ==========================================
// STUDENT INTERNSHIPS CRUD
// ==========================================

// @desc    Get student internships
// @route   GET /api/students/:id/internships
// @access  Private
exports.getStudentInternships = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });

    const internships = await prisma.internship.findMany({
      where: { profile_id: profile.profile_id },
      orderBy: { start_date: 'desc' }
    });

    res.json({ success: true, count: internships.length, data: internships });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching internships', error: error.message });
  }
};

// @desc    Create internship for student
// @route   POST /api/students/:id/internships
// @access  Private
exports.createInternship = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });
    if (!canWriteStudentRecord(req.user, profile.profile_id)) return denyStudentWrite(res);

    const data = req.body;
    if (!data.company_name || !data.position) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อสถานประกอบการและตำแหน่ง' });
    }

    const internship = await prisma.internship.create({
      data: {
        profile_id: profile.profile_id,
        company_name: data.company_name,
        position: data.position,
        department: data.department || null,
        address: data.address || null,
        start_date: data.start_date ? new Date(data.start_date) : null,
        end_date: data.end_date ? new Date(data.end_date) : null,
        hours: data.hours ? parseInt(data.hours) : 0,
        description: data.description || null,
        skills_used: data.skills_used || [],
        project_outcome: data.project_outcome || null,
        attachment_url: data.attachment_url || null,
        evaluation_score: data.evaluation_score ? parseFloat(data.evaluation_score) : null,
        evaluation_status: data.evaluation_status || 'pending',
        status: data.status || 'in_progress'
      }
    });

    res.status(201).json({ success: true, message: 'บันทึกข้อมูลการฝึกงานสำเร็จ', data: internship });
  } catch (error) {
    console.error('Error creating internship:', error);
    res.status(500).json({ success: false, message: 'Error creating internship', error: error.message });
  }
};

// @desc    Update internship
// @route   PUT /api/students/:id/internships/:internshipId
// @access  Private
exports.updateInternship = async (req, res) => {
  try {
    const intId = parseInt(req.params.internshipId);
    const existing = await prisma.internship.findUnique({ where: { id: intId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Internship not found' });
    if (!canWriteStudentRecord(req.user, existing.profile_id)) return denyStudentWrite(res);
    const data = req.body;

    const updated = await prisma.internship.update({
      where: { id: intId },
      data: {
        company_name: data.company_name,
        position: data.position,
        department: data.department,
        address: data.address,
        start_date: data.start_date ? new Date(data.start_date) : undefined,
        end_date: data.end_date ? new Date(data.end_date) : undefined,
        hours: data.hours !== undefined ? parseInt(data.hours) : undefined,
        description: data.description,
        skills_used: data.skills_used,
        project_outcome: data.project_outcome !== undefined ? data.project_outcome : undefined,
        attachment_url: data.attachment_url !== undefined ? data.attachment_url : undefined,
        evaluation_score: data.evaluation_score !== undefined ? parseFloat(data.evaluation_score) : undefined,
        evaluation_status: data.evaluation_status,
        status: data.status
      }
    });

    res.json({ success: true, message: 'แก้ไขข้อมูลการฝึกงานสำเร็จ', data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error updating internship', error: error.message });
  }
};

// @desc    Delete internship
// @route   DELETE /api/students/:id/internships/:internshipId
// @access  Private
exports.deleteInternship = async (req, res) => {
  try {
    const intId = parseInt(req.params.internshipId);
    const existing = await prisma.internship.findUnique({ where: { id: intId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Internship not found' });
    if (!canWriteStudentRecord(req.user, existing.profile_id)) return denyStudentWrite(res);
    await prisma.internship.delete({ where: { id: intId } });
    res.json({ success: true, message: 'ลบข้อมูลการฝึกงานสำเร็จ' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting internship', error: error.message });
  }
};

// ==========================================
// STUDENT EDUCATION CRUD
// ==========================================

// @desc    Get student educations
// @route   GET /api/students/:id/educations
// @access  Private
exports.getStudentEducations = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });

    const educations = await prisma.studentEducation.findMany({
      where: { profile_id: profile.profile_id },
      orderBy: { order_index: 'asc' }
    });

    res.json({ success: true, count: educations.length, data: educations });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching educations', error: error.message });
  }
};

// @desc    Create student education
// @route   POST /api/students/:id/educations
// @access  Private
exports.createStudentEducation = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });
    if (!canWriteStudentRecord(req.user, profile.profile_id)) return denyStudentWrite(res);

    const { level, institution_name, major, start_year, end_year, gpa, order_index } = req.body;
    if (!level || !institution_name) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุระดับการศึกษาและชื่อสถานศึกษา' });
    }

    const education = await prisma.studentEducation.create({
      data: {
        profile_id: profile.profile_id,
        level: level.trim(),
        institution_name: institution_name.trim(),
        major: major ? major.trim() : null,
        start_year: start_year ? parseInt(start_year, 10) : null,
        end_year: end_year ? parseInt(end_year, 10) : null,
        gpa: gpa ? String(gpa).trim() : null,
        order_index: order_index !== undefined ? parseInt(order_index, 10) : 0
      }
    });

    res.status(201).json({ success: true, message: 'บันทึกประวัติการศึกษาสำเร็จ', data: education });
  } catch (error) {
    console.error('Error creating education:', error);
    res.status(500).json({ success: false, message: 'Error creating education', error: error.message });
  }
};

// @desc    Update student education
// @route   PUT /api/students/:id/educations/:educationId
// @access  Private
exports.updateStudentEducation = async (req, res) => {
  try {
    const eduId = parseInt(req.params.educationId, 10);
    const existing = await prisma.studentEducation.findUnique({ where: { id: eduId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Education not found' });
    if (!canWriteStudentRecord(req.user, existing.profile_id)) return denyStudentWrite(res);
    const { level, institution_name, major, start_year, end_year, gpa, order_index } = req.body;

    const updated = await prisma.studentEducation.update({
      where: { id: eduId },
      data: {
        level: level !== undefined ? level.trim() : undefined,
        institution_name: institution_name !== undefined ? institution_name.trim() : undefined,
        major: major !== undefined ? (major ? major.trim() : null) : undefined,
        start_year: start_year !== undefined ? (start_year ? parseInt(start_year, 10) : null) : undefined,
        end_year: end_year !== undefined ? (end_year ? parseInt(end_year, 10) : null) : undefined,
        gpa: gpa !== undefined ? (gpa ? String(gpa).trim() : null) : undefined,
        order_index: order_index !== undefined ? parseInt(order_index, 10) : undefined
      }
    });

    res.json({ success: true, message: 'แก้ไขประวัติการศึกษาสำเร็จ', data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error updating education', error: error.message });
  }
};

// @desc    Delete student education
// @route   DELETE /api/students/:id/educations/:educationId
// @access  Private
exports.deleteStudentEducation = async (req, res) => {
  try {
    const eduId = parseInt(req.params.educationId, 10);
    const existing = await prisma.studentEducation.findUnique({ where: { id: eduId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Education not found' });
    if (!canWriteStudentRecord(req.user, existing.profile_id)) return denyStudentWrite(res);
    await prisma.studentEducation.delete({ where: { id: eduId } });
    res.json({ success: true, message: 'ลบประวัติการศึกษาสำเร็จ' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting education', error: error.message });
  }
};

// ==========================================
// STUDENT PROJECTS CRUD (Semester Projects)
// ==========================================

// @desc    Get student semester projects
// @route   GET /api/students/:id/projects
// @access  Private
exports.getStudentProjects = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });

    // Authorization: Students can only view their own projects
    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to access these projects' });
    }

    const projects = await prisma.studentProject.findMany({
      where: { profile_id: profile.profile_id },
      include: { files: true },
      orderBy: { created_at: 'desc' }
    });

    res.json({ success: true, count: projects.length, data: projects });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching student projects', error: error.message });
  }
};

// @desc    Create student semester project
// @route   POST /api/students/:id/projects
// @access  Private
exports.createStudentProject = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });

    // Authorization: Students can only create projects for themselves
    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== profile.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to manage these projects' });
    }

    const data = req.body;
    if (!data.title) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อผลงาน' });
    }

    const project = await prisma.studentProject.create({
      data: {
        profile_id: profile.profile_id,
        title: data.title,
        description: data.description || null,
        category: data.category || 'Coursework',
        academic_year: data.academic_year ? parseInt(data.academic_year) : new Date().getFullYear() + 543,
        semester: data.semester ? parseInt(data.semester) : 1,
        course_name: data.course_name || null,
        technologies: data.technologies || [],
        github_url: data.github_url || null,
        demo_url: data.demo_url || null,
        image_url: data.image_url || null,
        document_url: data.document_url || null,
        link_url: data.link_url || null,
        status: data.status || 'completed',
        skills_used: data.skills_used || [],
        internship_company: data.internship_company || null,
        is_published: data.is_published !== undefined ? Boolean(data.is_published) : true,
        year: data.year ? parseInt(data.year) : null
      }
    });

    res.status(201).json({ success: true, message: 'บันทึกผลงานสำเร็จ', data: project });
  } catch (error) {
    console.error('Error creating student project:', error);
    res.status(500).json({ success: false, message: 'Error creating student project', error: error.message });
  }
};

// @desc    Update student semester project
// @route   PUT /api/students/:id/projects/:projectId
// @access  Private
exports.updateStudentProject = async (req, res) => {
  try {
    const projId = parseInt(req.params.projectId);
    const existing = await prisma.studentProject.findUnique({ where: { id: projId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Project not found' });

    // Authorization: Students can only update their own project
    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== existing.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to update this project' });
    }

    const data = req.body;

    const updated = await prisma.studentProject.update({
      where: { id: projId },
      data: {
        title: data.title,
        description: data.description,
        category: data.category,
        academic_year: data.academic_year !== undefined ? parseInt(data.academic_year) : undefined,
        semester: data.semester !== undefined ? parseInt(data.semester) : undefined,
        course_name: data.course_name,
        technologies: data.technologies,
        github_url: data.github_url,
        demo_url: data.demo_url,
        image_url: data.image_url,
        document_url: data.document_url,
        link_url: data.link_url,
        status: data.status,
        skills_used: data.skills_used,
        internship_company: data.internship_company,
        is_published: data.is_published !== undefined ? Boolean(data.is_published) : undefined,
        year: data.year !== undefined ? parseInt(data.year) : undefined
      }
    });

    res.json({ success: true, message: 'แก้ไขผลงานสำเร็จ', data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error updating project', error: error.message });
  }
};

// @desc    Delete student semester project
// @route   DELETE /api/students/:id/projects/:projectId
// @access  Private
exports.deleteStudentProject = async (req, res) => {
  try {
    const projId = parseInt(req.params.projectId);
    const existing = await prisma.studentProject.findUnique({ where: { id: projId } });
    if (!existing) return res.status(404).json({ success: false, message: 'Project not found' });

    // Authorization: Students can only delete their own project
    if ((req.user.role === 'student' || req.user.role === 'alumni') && req.user.username !== existing.profile_id) {
      return res.status(403).json({ success: false, message: 'You do not have permission to delete this project' });
    }

    await prisma.studentProject.delete({ where: { id: projId } });
    res.json({ success: true, message: 'ลบผลงานสำเร็จ' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting project', error: error.message });
  }
};

// ==========================================
// STUDENT CRUD
// ==========================================

// @desc    Create new student
// @route   POST /api/students
// @access  Private (Admin)
exports.createStudent = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.student_id || !data.first_name || !data.last_name || !data.department_id) {
      return res.status(400).json({ success: false, message: 'Missing required fields (including department_id)' });
    }

    let department = null;
    if (data.department_id) {
      const parsedId = parseInt(data.department_id, 10);
      if (!isNaN(parsedId)) {
        department = await prisma.department.findUnique({ where: { id: parsedId } });
      }
      if (!department) {
        department = await prisma.department.findUnique({ where: { department_id: String(data.department_id) } });
      }
    }
    if (!department && data.department) {
      department = await prisma.department.findFirst({
        where: { department_name: { contains: String(data.department).trim() } }
      });
    }

    if (!department) {
      return res.status(400).json({ success: false, message: 'Department not found' });
    }

    // Upsert User
    const existingUser = await prisma.user.findUnique({ where: { username: data.student_id } });
    const studentEmail = (data.email && !data.email.includes('@student.sskru.ac.th'))
      ? data.email
      : `stu${data.student_id}@sskru.ac.th`;

    if (!existingUser) {
      const defaultPassword = await bcrypt.hash(data.student_id, 10);
      await prisma.user.create({
        data: {
          username: data.student_id,
          email: studentEmail,
          password: defaultPassword,
          role: 'student',
          isActive: data.status === 'Active' || !data.status ? true : false
        }
      });
    }

    // Upsert Profile
    let profile;
    if (req.query.upsert === 'true') {
      profile = await prisma.profile.upsert({
        where: { profile_id: data.student_id },
        update: {
          prefix: data.prefix,
          firstname: data.first_name,
          lastname: data.last_name,
          faculty_id: department.faculty_id,
          department_id: department.id
        },
        create: {
          profile_id: data.student_id,
          prefix: data.prefix,
          firstname: data.first_name,
          lastname: data.last_name,
          faculty_id: department.faculty_id,
          department_id: department.id
        }
      });
    } else {
      profile = await prisma.profile.create({
        data: {
          profile_id: data.student_id,
          prefix: data.prefix,
          firstname: data.first_name,
          lastname: data.last_name,
          faculty_id: department.faculty_id,
          department_id: department.id
        }
      });
    }
    
    res.status(201).json({
      success: true,
      message: 'Student processed successfully',
      data: profile
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ success: false, message: 'Student ID already exists' });
    }
    res.status(500).json({ success: false, message: 'Error creating student', error: error.message });
  }
};

// @desc    Update student
// @route   PUT /api/students/:id
// @access  Private (Admin/Student)
exports.updateStudent = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });
    if (!canWriteStudentRecord(req.user, profile.profile_id)) return denyStudentWrite(res);

    const isAdmin = req.user.role === 'admin';
    const data = isAdmin ? req.body : pickFields(req.body, STUDENT_EDITABLE_FIELDS);

    // email ใช้เข้าสู่ระบบและจับคู่บัญชีในระบบศูนย์ฝึก นักศึกษาจึงต้องใส่อีเมลจริงเท่านั้น
    if (!isAdmin && data.email && data.email !== req.user.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email))) {
      return res.status(400).json({ success: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' });
    }
    // ตรวจอีเมลซ้ำก่อนเขียน เพื่อไม่ให้โปรไฟล์ถูกบันทึกไปครึ่งเดียว
    if (data.email) {
      const emailOwner = await prisma.user.findUnique({ where: { email: data.email } });
      if (emailOwner && emailOwner.username !== profile.profile_id) {
        return res.status(409).json({ success: false, message: 'อีเมลนี้ถูกใช้งานแล้ว' });
      }
    }

    let facultyId = profile.faculty_id;
    let departmentId = profile.department_id;

    if (data.department_id) {
      const department = await prisma.department.findUnique({ where: { department_id: data.department_id } });
      if (!department) {
        return res.status(400).json({ success: false, message: 'Department not found' });
      }
      departmentId = department.id;
      facultyId = department.faculty_id;
    }

    const updated = await prisma.profile.update({
      where: { id: profile.id },
      data: {
        prefix: data.prefix !== undefined ? data.prefix : profile.prefix,
        firstname: data.first_name || profile.firstname,
        lastname: data.last_name || profile.lastname,
        first_name_en: data.first_name_en !== undefined ? data.first_name_en : profile.first_name_en,
        last_name_en: data.last_name_en !== undefined ? data.last_name_en : profile.last_name_en,
        phone: data.phone !== undefined ? data.phone : profile.phone,
        bio: data.bio !== undefined ? data.bio : profile.bio,
        graduation_year: data.graduation_year !== undefined ? parseInt(data.graduation_year) : profile.graduation_year,
        graduation_batch: data.graduation_batch !== undefined ? data.graduation_batch : profile.graduation_batch,
        graduation_date: data.graduation_date !== undefined ? (data.graduation_date ? new Date(data.graduation_date) : null) : profile.graduation_date,
        student_status: data.student_status !== undefined ? data.student_status : profile.student_status,
        faculty_id: facultyId,
        department_id: departmentId
      }
    });

    if (data.status || data.role || data.email) {
      const user = await prisma.user.findUnique({ where: { username: profile.profile_id } });
      if (user) {
        const updateUserData = {
          isActive: data.status ? data.status === 'Active' : user.isActive,
          role: data.role || (data.status === 'Graduated' ? 'alumni' : user.role)
        };
        if (data.email) {
          updateUserData.email = data.email.includes('@student.sskru.ac.th')
            ? `stu${profile.profile_id}@sskru.ac.th`
            : data.email;
        }
        await prisma.user.update({
          where: { id: user.id },
          data: updateUserData
        });
      }
    }

    res.json({ success: true, message: 'Student updated successfully', data: updated });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ success: false, message: 'อีเมลนี้ถูกใช้งานแล้ว' });
    }
    res.status(500).json({ success: false, message: 'Error updating student', error: error.message });
  }
};

// @desc    Delete student
// @route   DELETE /api/students/:id
// @access  Private (Admin)
exports.deleteStudent = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (profile) {
      await prisma.profile.delete({ where: { id: profile.id } });
      await prisma.user.delete({ where: { username: profile.profile_id } }).catch(() => {});
    }
    res.json({ success: true, message: 'Student deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error deleting student', error: error.message });
  }
};

// @desc    Promote Student to Alumni
// @route   POST /api/students/:id/promote
// @access  Private (Admin)
exports.promoteStudentToAlumni = async (req, res) => {
  try {
    const profile = await findProfileByIdOrCode(req.params.id);
    if (!profile) return res.status(404).json({ success: false, message: 'Student not found' });

    const gradYear = req.body.graduation_year 
      ? parseInt(req.body.graduation_year) 
      : new Date().getFullYear() + 543;

    const gradBatch = req.body.graduation_batch || null;
    const gradDate = req.body.graduation_date ? new Date(req.body.graduation_date) : null;

    // Update profile with graduation info
    await prisma.profile.update({
      where: { id: profile.id },
      data: { 
        graduation_year: gradYear,
        graduation_batch: gradBatch,
        graduation_date: gradDate,
        student_status: 'graduated'
      }
    });

    // Update user role to alumni and ensure email is valid
    let finalEmail = null;
    const user = await prisma.user.findFirst({
      where: { username: profile.profile_id }
    });

    if (user) {
      const updateData = { role: 'alumni' };
      const reqEmail = req.body.email ? req.body.email.trim() : '';

      if (reqEmail) {
        // Validate conflict with other user
        const conflict = await prisma.user.findFirst({
          where: { email: reqEmail, NOT: { id: user.id } }
        });
        if (conflict) {
          return res.status(400).json({ 
            success: false, 
            message: `อีเมล ${reqEmail} ถูกใช้งานแล้วโดยผู้ใช้อื่น กรุณาระบุอีเมลอื่น` 
          });
        }
        updateData.email = reqEmail;
        finalEmail = reqEmail;
      } else if (!user.email || user.email.trim() === '') {
        // Generate safe default fallback email
        let fallbackEmail = `${profile.profile_id}@alumni.sskru.ac.th`;
        const conflict = await prisma.user.findFirst({
          where: { email: fallbackEmail, NOT: { id: user.id } }
        });
        if (conflict) {
          fallbackEmail = `${profile.profile_id}_${Date.now()}@alumni.sskru.ac.th`;
        }
        updateData.email = fallbackEmail;
        finalEmail = fallbackEmail;
      } else {
        finalEmail = user.email;
      }

      try {
        await prisma.user.update({
          where: { id: user.id },
          data: updateData
        });
      } catch (userErr) {
        console.warn('Could not update user credentials during promote:', userErr.message);
      }
    }

    res.json({ 
      success: true, 
      message: `เปลี่ยนสถานะเป็นศิษย์เก่า รุ่นปี พ.ศ. ${gradYear} เรียบร้อยแล้ว`,
      data: {
        graduation_year: gradYear,
        graduation_batch: gradBatch,
        graduation_date: gradDate,
        email: finalEmail
      }
    });
  } catch (error) {
    console.error('Error promoting student:', error);
    res.status(500).json({ success: false, message: 'เกิดข้อผิดพลาดในการปรับสถานะเป็นศิษย์เก่า', error: error.message });
  }
};
