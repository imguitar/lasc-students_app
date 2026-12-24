const prisma = require('../prismaClient');
const { sendError } = require('../utils/registry');

// @desc    Get all advisors
// @route   GET /api/advisors
// @access  Private
exports.getAllAdvisors = async (req, res) => {
  try {
    const { faculty, faculty_id, department, department_id, isActive, search } = req.query;
    // ดึง User (role = advisor)
    const users = await prisma.user.findMany({
      where: { role: 'advisor' }
    });
    
    const userUsernames = users.map(u => u.username);

    // ดึง Profile เฉพาะที่เป็น advisor (Chunked)
    let profiles = [];
    const CHUNK_SIZE = 1000;
    for (let i = 0; i < userUsernames.length; i += CHUNK_SIZE) {
      const chunk = userUsernames.slice(i, i + CHUNK_SIZE);
      const profilesChunk = await prisma.profile.findMany({
        where: { profile_id: { in: chunk } },
        orderBy: { profile_id: 'desc' }
      });
      profiles = profiles.concat(profilesChunk);
    }

    const faculties = await prisma.faculty.findMany();
    const departments = await prisma.department.findMany();
    const facultyMap = {};
    faculties.forEach(f => facultyMap[f.id] = f.faculty_name);
    const departmentMap = {};
    departments.forEach(d => { departmentMap[d.id] = d.department_name; });


    
    const userMap = {};
    users.forEach(u => { userMap[u.username] = u; });

    let advisors = profiles.map(p => {
      const user = userMap[p.profile_id];
      if (!user) return null;

      return {
        id: p.id,
        advisor_id: p.profile_id,
        prefix: p.prefix || '',
        name: `${p.prefix ? p.prefix + ' ' : ''}${p.firstname} ${p.lastname}`.trim(),
        first_name: p.firstname,
        last_name: p.lastname,
        faculty: facultyMap[p.faculty_id] || '',
        faculty_id: p.faculty_id ? p.faculty_id.toString() : '',
        department: departmentMap[p.department_id] || '',
        department_id: p.department_id ? p.department_id.toString() : '',
        isActive: user.isActive,
        email: user.email,
        phone: p.phone || '',
        avatar_url: p.avatar_url || '',
        userId: user.id,
        is_department_head: !!user.chair_department_name,
        head_of_department: user.chair_department_name
      };
    }).filter(Boolean);

    // Filters
    if (faculty) advisors = advisors.filter(a => a.faculty === faculty);
    if (faculty_id) advisors = advisors.filter(a => a.faculty_id === faculty_id.toString());
    if (department) advisors = advisors.filter(a => a.department.includes(department) || department.includes(a.department));
    if (department_id && department_id.trim() !== '') {
      const deptString = department_id.trim();
      const matchedDept = departments.find(d => d.department_id === deptString || d.id.toString() === deptString);
      
      if (matchedDept) {
        advisors = advisors.filter(a => a.department_id === matchedDept.id.toString());
      } else {
        // Fallback if not found in db exactly
        const numMatch = deptString.match(/\d+/);
        if (numMatch) {
          advisors = advisors.filter(a => a.department_id === numMatch[0]);
        }
      }
    }
    if (isActive !== undefined && isActive !== '') {
      const isAct = isActive === 'true';
      advisors = advisors.filter(a => a.isActive === isAct);
    }
    if (search) {
      const lowSearch = search.toLowerCase();
      advisors = advisors.filter(a => 
        a.name.toLowerCase().includes(lowSearch) || 
        a.advisor_id.toLowerCase().includes(lowSearch)
      );
    }

    res.json({
      success: true,
      count: advisors.length,
      data: advisors
    });
  } catch (error) {
    sendError(res, error, 'Error fetching advisors');
  }
};

// @desc    Get single advisor
// @route   GET /api/advisors/:id
// @access  Private
exports.getAdvisor = async (req, res) => {
  res.json({ success: true, data: {} });
};

// เพิ่ม แก้ไข และปิดบัญชีอาจารย์ทำใน lasc-erp (ดู routes/advisor.routes.js)
