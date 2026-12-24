const prisma = require('../prismaClient');
const { loginUrl, erpUrl } = require('../utils/erp');
const { signOut } = require('../utils/session');
const { sendError } = require('../utils/registry');

// @desc    ไปหน้าเข้าสู่ระบบกลางของ lasc-erp แล้วกลับมาที่หน้าเดิม
// @route   GET /api/auth/login?to=/path
// @access  Public
exports.login = (req, res) => res.redirect(loginUrl(req.query.to, req.query.from_theme));

// @desc    ออกจากระบบทุกระบบ (เซสชันเดียวกัน)
// @route   POST /api/auth/logout
// @access  Public
exports.logout = async (req, res) => {
  try {
    await signOut(req, res);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error, 'ออกจากระบบไม่สำเร็จ');
  }
};

// @desc    Get current user
// @route   GET /api/auth/me
// @access  Private
exports.getMe = async (req, res) => {
  try {
    const profile = await prisma.profile.findUnique({
      where: { profile_id: req.user.username },
      include: { faculty: true, department: true }
    });
    // ประธานสาขาวิชาคำนวณจากสิทธิ์และตำแหน่งใน lasc-erp
    const { chair_department_name } = await prisma.user.findUnique({ where: { id: req.user.id }, select: { chair_department_name: true } });
    const headDepartment = chair_department_name && await prisma.department.findFirst({
      where: { department_name: chair_department_name },
      select: { id: true, department_id: true, department_name: true }
    });

    res.json({
      success: true,
      data: {
        ...req.user,
        // API ทุกตัวใช้รหัสนักศึกษาเป็น student_id ไม่ใช่ uuid ของทะเบียนกลาง
        student_id: profile?.student_id ? profile.profile_id : null,
        profile,
        firstName: profile?.firstname || '',
        lastName: profile?.lastname || '',
        name: [profile?.prefix, profile?.firstname, profile?.lastname].filter(Boolean).join(' '),
        is_department_head: !!headDepartment,
        head_department: headDepartment || null,
        account_url: erpUrl('/account'),
        staff_admin_url: erpUrl('/personnel-admin')
      }
    });
  } catch (error) {
    sendError(res, error, 'ดึงข้อมูลผู้ใช้ไม่สำเร็จ');
  }
};
