const prisma = require('../prismaClient');
const { HttpError, registerStudent, updateStudent, sendError } = require('../utils/registry');
const csv = require('csv-parser');
const { Parser } = require('json2csv');

// json2csv โยน error เมื่อไม่มีแถว จึงส่งไฟล์ว่างแทน
const toCsv = (rows) => (rows.length ? new Parser().parse(rows) : '');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const iconv = require('iconv-lite');
const { TextDecoder } = require('util');

// Helper to safely decode CSV stream from either UTF-8 or TIS-620
const getDecodedCSVStream = (filePath) => {
  const buffer = fs.readFileSync(filePath);
  let decodedString;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decodedString = decoder.decode(buffer);
  } catch (e) {
    // If decoding as UTF-8 fails, try TIS-620 (Windows-874)
    decodedString = iconv.decode(buffer, 'win874');
  }
  return Readable.from(decodedString);
};

// Helper to safely clean up uploaded file
const cleanupFile = (filePath) => {
  try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (e) { /* ignore */ }
};

// อ่านไฟล์ CSV/Excel เป็นแถว แล้วลบไฟล์ที่อัปโหลดเสมอ
const readRows = async (file) => {
  if (!file) throw new HttpError(400, 'กรุณาเลือกไฟล์');
  try {
    if (path.extname(file.originalname).toLowerCase() !== '.csv') {
      const workbook = XLSX.readFile(file.path);
      return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
    }
    const rows = [];
    for await (const row of getDecodedCSVStream(file.path).pipe(csv({ mapHeaders: ({ header }) => header.replace(/^\ufeff/, '') }))) rows.push(row);
    return rows;
  } finally {
    cleanupFile(file.path);
  }
};

// Column mapping (ไทย / อังกฤษ)
const COLUMN_MAP = {
  'รหัสนักศึกษา': 'code', 'รหัสศิษย์เก่า': 'code', 'รหัส': 'code', 'studentid': 'code', 'student id': 'code', 'student_id': 'code', 'alumni_id': 'code',
  'คำนำหน้า': 'prefix',
  'ชื่อ': 'first_name', 'ชื่อจริง': 'first_name', 'firstname': 'first_name', 'first name': 'first_name',
  'นามสกุล': 'last_name', 'lastname': 'last_name', 'last name': 'last_name',
  'สาขา': 'department', 'สาขาวิชา': 'department',
  'ปีที่สำเร็จการศึกษา': 'graduation_year',
  'สถานที่ทำงาน': 'workplace', 'ตำแหน่ง': 'position',
  'อีเมล': 'email', 'อีเมลล์': 'email',
  'เบอร์โทร': 'phone', 'เบอร์โทรศัพท์': 'phone', 'โทรศัพท์': 'phone'
};

const mapColumns = (row) => {
  const mapped = {};
  for (const [key, value] of Object.entries(row)) {
    const name = key.trim();
    const text = String(value ?? '').trim();
    if (text) mapped[COLUMN_MAP[name] || COLUMN_MAP[name.toLowerCase()] || name] = text;
  }
  return mapped;
};

const bareDepartment = (name) => name.replace(/^สาขา(วิชา)?/, '').replace(/\s+/g, '');

// เพิ่มหรือเติมข้อมูลในทะเบียนกลางทีละแถว แถวที่ผิดไม่กระทบแถวอื่น และช่องว่างในไฟล์ไม่ทับข้อมูลเดิม
const importPeople = async (req, res, { graduated }) => {
  const rows = await readRows(req.file);
  const departments = await prisma.department.findMany();
  const errors = [];
  let successCount = 0;
  for (const raw of rows) {
    const data = mapColumns(raw);
    try {
      if (!data.code || !data.first_name) throw new HttpError(400, 'ต้องมีรหัสและชื่อ');
      const department = data.department && departments.find((d) => bareDepartment(d.department_name) === bareDepartment(data.department));
      if (data.department && !department) throw new HttpError(400, 'ไม่พบสาขาวิชานี้');
      const existing = await prisma.profile.findFirst({ where: { profile_id: data.code, student_id: { not: null } } });
      if (!existing && !department) throw new HttpError(400, 'ต้องระบุสาขาวิชา');
      const fields = {
        prefix: data.prefix,
        first_name: data.first_name,
        last_name: data.last_name,
        phone: data.phone,
        department_id: department?.organization_id,
        ...(graduated ? { student_status: 'graduated', graduation_year: data.graduation_year && Number(data.graduation_year) < 2400 ? Number(data.graduation_year) + 543 : data.graduation_year } : {})
      };
      await prisma.$transaction(async (tx) => {
        const studentId = existing?.account_id ? existing.student_id : await registerStudent(tx, { code: data.code, email: data.email || `stu${data.code}@sskru.ac.th`, fields, actorId: req.user.id });
        if (existing?.account_id) await updateStudent(tx, { studentId, fields, actorId: req.user.id });
        if (graduated && data.workplace && !(await tx.alumniEmployment.findFirst({ where: { student_id: studentId, company_name: data.workplace } }))) {
          await tx.alumniEmployment.create({ data: { student_id: studentId, company_name: data.workplace, position: data.position || 'พนักงาน', is_current: true } });
        }
      });
      successCount++;
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('[Import] แถวนำเข้าไม่สำเร็จ:', error.code || error.name);
      errors.push({ student_id: data.code || 'ไม่ระบุ', error: error instanceof HttpError ? error.message : 'ข้อมูลไม่ถูกต้อง' });
    }
  }
  res.json({ success: true, message: 'Import completed', data: { successCount, errorCount: errors.length, errors } });
};

// @desc    Import students from CSV/Excel
// @route   POST /api/data/import/students
// @access  Private (Admin)
exports.importStudents = async (req, res) => {
  try {
    await importPeople(req, res, { graduated: false });
  } catch (error) {
    sendError(res, error, 'นำเข้าข้อมูลนักศึกษาไม่สำเร็จ');
  }
};

// @desc    Import alumni from CSV/Excel
// @route   POST /api/data/import/alumni
// @access  Private (Admin)
exports.importAlumni = async (req, res) => {
  try {
    await importPeople(req, res, { graduated: true });
  } catch (error) {
    sendError(res, error, 'นำเข้าข้อมูลศิษย์เก่าไม่สำเร็จ');
  }
};

// @desc    Export students to CSV/Excel
// @route   GET /api/data/export/students
// @access  Private (Admin)
exports.exportStudents = async (req, res) => {
  try {
    const { format = 'csv', faculty, department, year, status } = req.query;
    let where = { student_id: { not: null } };

    if (faculty && faculty.trim()) {
      const facultyNum = parseInt(faculty);
      if (!isNaN(facultyNum)) {
        where.faculty_id = facultyNum;
      }
    }
    if (department && department.trim()) {
      const deptNum = parseInt(department);
      if (!isNaN(deptNum)) {
        where.department_id = deptNum;
      }
    }
    if (year && year.trim()) where.graduation_year = parseInt(year);
    if (status && status.trim()) where.student_status = status;

    const profiles = await prisma.profile.findMany({
      where,
      include: {
        faculty: true,
        department: true
      }
    });

    // Flatten for export
    const students = profiles.map(p => ({
      profile_id: p.profile_id,
      prefix: p.prefix || '',
      firstname: p.firstname,
      lastname: p.lastname,
      first_name_en: p.first_name_en || '',
      last_name_en: p.last_name_en || '',
      faculty: p.faculty?.faculty_name || '',
      department: p.department?.department_name || '',
      phone: p.phone || '',
      student_status: p.student_status || '',
      graduation_year: p.graduation_year || '',
      bio: p.bio || '',
      linkedin_url: p.linkedin_url || '',
      github_url: p.github_url || '',
      portfolio_url: p.portfolio_url || ''
    }));

    if (format === 'csv') {
      const csvData = toCsv(students);
      res.header('Content-Type', 'text/csv; charset=utf-8');
      res.attachment('students.csv');
      return res.send('\ufeff' + csvData);
    } else if (format === 'xlsx') {
      const worksheet = XLSX.utils.json_to_sheet(students);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Students');
      const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
      res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.attachment('students.xlsx');
      return res.send(buffer);
    } else {
      return res.status(400).json({ success: false, message: 'Invalid format. Use csv or xlsx.' });
    }
  } catch (error) {
    sendError(res, error, 'Error exporting students');
  }
};

// @desc    Export alumni to CSV/Excel
// @route   GET /api/data/export/alumni
// @access  Private (Admin)
exports.exportAlumni = async (req, res) => {
  try {
    const { format = 'csv', faculty, department, graduation_year } = req.query;
    let where = {
      student_id: { not: null },
      student_status: 'graduated'
    };

    if (faculty && faculty.trim()) {
      const facultyNum = parseInt(faculty);
      if (!isNaN(facultyNum)) {
        where.faculty_id = facultyNum;
      }
    }
    if (department && department.trim()) {
      const deptNum = parseInt(department);
      if (!isNaN(deptNum)) {
        where.department_id = deptNum;
      }
    }
    if (graduation_year && graduation_year.trim()) where.graduation_year = parseInt(graduation_year);

    const profiles = await prisma.profile.findMany({
      where,
      include: {
        faculty: true,
        department: true,
        alumniEmployments: { where: { is_current: true }, take: 1 }
      }
    });

    const alumni = profiles.map(p => ({
      profile_id: p.profile_id,
      prefix: p.prefix || '',
      firstname: p.firstname,
      lastname: p.lastname,
      faculty: p.faculty?.faculty_name || '',
      department: p.department?.department_name || '',
      graduation_year: p.graduation_year || '',
      phone: p.phone || '',
      current_company: p.alumniEmployments?.[0]?.company_name || '',
      current_position: p.alumniEmployments?.[0]?.position || ''
    }));

    if (format === 'csv') {
      const csvData = toCsv(alumni);
      res.header('Content-Type', 'text/csv; charset=utf-8');
      res.attachment('alumni.csv');
      return res.send('\ufeff' + csvData);
    } else if (format === 'xlsx') {
      const worksheet = XLSX.utils.json_to_sheet(alumni);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Alumni');
      const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
      res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.attachment('alumni.xlsx');
      return res.send(buffer);
    }
  } catch (error) {
    sendError(res, error, 'Error exporting alumni');
  }
};

// @desc    Export projects to CSV/Excel
// @route   GET /api/data/export/projects
// @access  Private (Admin)
exports.exportProjects = async (req, res) => {
  try {
    const { format = 'csv', year, faculty, department } = req.query;
    let where = {};

    if (year && year.trim()) where.year = parseInt(year);

    const projects = await prisma.project.findMany({
      where,
      include: {
        advisors: { where: { role: 'main' }, include: { profile: true } },
        members: { include: { profile: true } }
      }
    });

    const flattenedProjects = projects.map(project => ({
      project_id: project.project_id,
      title_th: project.title_th,
      title_en: project.title_en || '',
      description: project.description || '',
      year: project.year,
      status: project.status,
      type: project.type,
      has_award: project.has_award ? 'Yes' : 'No',
      advisor_name: project.advisors.map(({ profile }) => profile ? `${profile.prefix || ''} ${profile.firstname} ${profile.lastname}`.trim() : '').join(''),
      members_list: project.members?.map(m => `${m.profile?.firstname || ''} ${m.profile?.lastname || ''} (${m.profile?.profile_id || ''})`).join(', ') || '',
      document_url: project.document_url || ''
    }));

    if (format === 'csv') {
      const csvData = toCsv(flattenedProjects);
      res.header('Content-Type', 'text/csv; charset=utf-8');
      res.attachment('projects.csv');
      return res.send('\ufeff' + csvData);
    } else if (format === 'xlsx') {
      const worksheet = XLSX.utils.json_to_sheet(flattenedProjects);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Projects');
      const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
      res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.attachment('projects.xlsx');
      return res.send(buffer);
    }
  } catch (error) {
    sendError(res, error, 'Error exporting projects');
  }
};

// @desc    Download import template
// @route   GET /api/data/template/:type
// @access  Private (Admin)
exports.downloadTemplate = async (req, res) => {
  try {
    const { type } = req.params;
    const { format = 'csv' } = req.query;

    let template = [];
    
    switch (type) {
      case 'students':
        template = [{ student_id: '6610014101', first_name: 'สมชาย', last_name: 'ใจดี', faculty: 'คณะศิลปศาสตร์และวิทยาศาสตร์', department: 'วิทยาการคอมพิวเตอร์', year: 3, email: 'stu6610014101@sskru.ac.th', phone: '0812345678', status: 'Active' }];
        break;
      case 'alumni':
        template = [{ alumni_id: '6210014101', first_name: 'สมหญิง', last_name: 'รักเรียน', faculty: 'คณะศิลปศาสตร์และวิทยาศาสตร์', department: 'วิทยาการคอมพิวเตอร์', graduation_year: 2566, workplace: 'บริษัท ABC จำกัด', position: 'Software Engineer', employment_status: 'employed' }];
        break;
      default:
        return res.status(400).json({ success: false, message: 'Invalid template type' });
    }

    if (format === 'csv') {
      const json2csvParser = new Parser();
      const csv = json2csvParser.parse(template);
      res.header('Content-Type', 'text/csv; charset=utf-8');
      res.attachment(`${type}_template.csv`);
      return res.send('\ufeff' + csv);
    } else if (format === 'xlsx') {
      const worksheet = XLSX.utils.json_to_sheet(template);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
      const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
      res.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.attachment(`${type}_template.xlsx`);
      return res.send(buffer);
    }
  } catch (error) {
    sendError(res, error, 'Error generating template');
  }
};
