const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { REQUESTS, RELOCATIONS, COMPANIES, COOP_USERS } = require('../config/sources');
const { authenticate, authorize } = require('../middlewares/auth');
const { visibleStudents } = require('../utils/oversight');
const { normalizeCompanyName, addCompanyEntry, numericIds, requireNumericId } = require('../utils/helpers');

router.param('id', requireNumericId);

// /companies เปิด public เฉพาะการอ่าน — ทุก method ที่เขียนข้อมูล (รวม route ที่เพิ่มในอนาคต) ต้องเป็น admin
const requireAdmin = authorize('admin');
router.use('/companies', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  return authenticate(req, res, () => requireAdmin(req, res, next));
});

// GET /api/public/companies — แคตตาล็อกสถานประกอบการทั้งหมด (ทั้งจากตาราง companies และคำร้องรุ่นพี่)
router.get('/companies', async (req, res) => {
  try {
    const { search, province, businessType } = req.query;
    const map = new Map();

    // 1. ดึงข้อมูลสถานประกอบการทางการจากตาราง companies
    let compSql = `SELECT * FROM ${COMPANIES} companies WHERE true`;
    const compParams = [];
    if (search) {
      compParams.push(`%${search}%`);
      compSql += ' AND concat_ws(chr(10), name, "businessType", positions, address, province) ILIKE $1';
    }
    if (province && province !== 'all') {
      compParams.push(province);
      compSql += ` AND province = $${compParams.length}`;
    }
    if (businessType && businessType !== 'all') {
      compParams.push(`%${businessType}%`);
      compSql += ` AND "businessType" ILIKE $${compParams.length}`;
    }
    compSql += ' ORDER BY id DESC';

    const [compRows] = await pool.query(compSql, compParams).catch(() => [[]]);
    compRows.forEach((comp) => {
      addCompanyEntry(map, {
        id: comp.id,
        name: comp.name,
        businessType: comp.businessType || 'ไม่ระบุประเภทธุรกิจ',
        address: comp.address || '',
        province: comp.province || '',
        contactPerson: comp.contactPerson || '',
        contactPosition: comp.contactPosition || comp.contact_position || '',
        phone: comp.phone || comp.contactPhone || '',
        email: comp.email || comp.contactEmail || '',
        contactPhone: comp.contactPhone || comp.phone || '',
        contactEmail: comp.contactEmail || comp.email || '',
        website: comp.website || '',
        positions: comp.positions || '',
        benefits: comp.benefits || '',
        imageUrl: comp.imageUrl || null,
        note: comp.note || '',
        department: comp.department || '',
        departments: comp.departments || comp.department || '',
        source: 'สถานประกอบการทางการ',
        isOfficial: true,
      });
    });

    // 2. ดึงข้อมูลสถานประกอบการเพิ่มเติมจากคำร้องนักศึกษา (รุ่นพี่/ปัจจุบัน) ที่ไม่ถูกปฏิเสธหรือยกเลิก
    const completedStatuses = ['ฝึกงานเสร็จแล้ว', 'เสร็จสิ้นสมบูรณ์', 'ผ่านการฝึกงาน', 'ประเมินเสร็จแล้ว', 'ประเมินจากสถานประกอบการแล้ว', 'ประเมินจากอาจารย์แล้ว'];
    const [requestRows] = await pool.query(`
      SELECT id, company, department, position, status, details, company_email, evaluator_email FROM ${REQUESTS} requests
      WHERE status NOT ILIKE '%ไม่อนุมัติ%'
        AND status NOT IN ('ปฏิเสธ', 'ยกเลิก', 'ร่าง')
      ORDER BY updated_at DESC
    `).catch(() => [[]]);

    requestRows.forEach((request) => {
      const rawDetails =
        typeof request.details === 'string'
          ? (() => {
              try {
                return JSON.parse(request.details);
              } catch (_) {
                return {};
              }
            })()
          : request.details || {};

      const companyName =
        request.companyName || request.company || rawDetails.companyName || rawDetails.company || '';
      if (!companyName) return;

      const normName = normalizeCompanyName(companyName);
      if (map.has(normName)) {
        // If official entry exists, add this request's department to the company's list
        const dept = request.department || rawDetails.department;
        if (dept) {
          const comp = map.get(normName);
          const depts = new Set(comp.departments || []);
          depts.add(dept);
          comp.departments = Array.from(depts);
          comp.department = comp.departments.join(', ');
        }
        return;
      }

      const positionStr = request.position || rawDetails.position || '';
      let addressRaw = rawDetails.companyAddress || request.address || '';
      let provinceStr = rawDetails.province || '';

      if (typeof addressRaw === 'object' && addressRaw !== null) {
        provinceStr = addressRaw.province || provinceStr;
        addressRaw = [
          addressRaw.house ? `เลขที่ ${addressRaw.house}` : '',
          addressRaw.moo ? `หมู่ ${addressRaw.moo}` : '',
          addressRaw.soi ? (/^(ซอย|ตรอก|ซ\.)/.test(addressRaw.soi) ? addressRaw.soi : `ซ.${addressRaw.soi}`) : '',
          addressRaw.road ? (/^(ถนน|ถ\.)/.test(addressRaw.road) ? addressRaw.road : `ถ.${addressRaw.road}`) : '',
          addressRaw.tambon ? `ต.${addressRaw.tambon}` : '',
          addressRaw.amphur ? `อ.${addressRaw.amphur}` : '',
          addressRaw.province ? `จ.${addressRaw.province}` : '',
          addressRaw.postal || '',
          addressRaw.detail || ''
        ].filter(Boolean).join(' ');
      }

      const addressStr = typeof addressRaw === 'string' ? addressRaw : '';
      // key จริงในฟอร์มคำร้อง: contactPerson / contactPhone / contactEmail (+ fallback รูปแบบเก่าและคอลัมน์ requests)
      const phoneStr =
        rawDetails.contactPhone || rawDetails.supervisorPhone || rawDetails.companyPhone || rawDetails.phone || '';
      const emailStr =
        rawDetails.contactEmail || rawDetails.evaluatorEmail || request.company_email || request.evaluator_email || '';
      const contactStr =
        rawDetails.contactPerson || rawDetails.supervisor || request.evaluator_name || '';
      const contactPositionStr =
        rawDetails.contactPosition || rawDetails.supervisorPosition || request.evaluator_position || '';
      const deptStr = request.department || rawDetails.department || '';

      if (search) {
        const s = search.toLowerCase();
        const matches = companyName.toLowerCase().includes(s) || 
                        positionStr.toLowerCase().includes(s) || 
                        addressStr.toLowerCase().includes(s) ||
                        deptStr.toLowerCase().includes(s);
        if (!matches) return;
      }

      addCompanyEntry(map, {
        id: `req-${request.id}`,
        name: companyName,
        businessType: positionStr ? `ตำแหน่งงาน: ${positionStr}` : 'สถานประกอบการจากรุ่นพี่',
        address: addressStr,
        province: provinceStr,
        contactPerson: contactStr,
        contactPosition: contactPositionStr,
        phone: phoneStr,
        email: emailStr,
        contactPhone: phoneStr,
        contactEmail: emailStr,
        website: '',
        positions: positionStr,
        benefits: '',
        imageUrl: rawDetails.imageUrl || null,
        department: deptStr,
        departments: deptStr ? [deptStr] : [],
        source: completedStatuses.includes(request.status)
          ? 'จากรุ่นพี่ที่ฝึกงานเสร็จแล้ว'
          : 'จากคำร้องนักศึกษา',
        isOfficial: false,
      });
    });

    const data = Array.from(map.values());

    // นับจำนวนนักศึกษาที่ยื่นคำร้อง/ฝึกงานในแต่ละบริษัท (ไม่นับสถานะที่ถูกปฏิเสธ/ยกเลิก)
    const [countRows] = await pool.query(`
      SELECT company, COUNT(*) AS c
      FROM ${REQUESTS} requests
      WHERE company IS NOT NULL AND TRIM(company) != ''
        AND status NOT IN ('ไม่อนุมัติ', 'ปฏิเสธ', 'ยกเลิก')
      GROUP BY company
    `).catch(() => [[]]);
    const countMap = new Map();
    countRows.forEach((r) => {
      const k = normalizeCompanyName(r.company);
      countMap.set(k, (countMap.get(k) || 0) + Number(r.c));
    });
    data.forEach((comp) => {
      comp.studentCount = countMap.get(normalizeCompanyName(comp.name)) || 0;
    });

    res.json({ success: true, data });
  } catch (error) {
    console.error('Public companies error:', error);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดข้อมูลสถานประกอบการได้' });
  }
});

// GET /api/public/companies/:name/students — รายชื่อนักศึกษาที่ฝึกงานในบริษัทนั้น
// เป็นข้อมูลส่วนบุคคล: แอดมิน/เจ้าหน้าที่เห็นทั้งหมด อาจารย์เห็นเฉพาะนักศึกษาในความรับผิดชอบ (หน้าสาธารณะใช้ studentCount จาก /companies)
router.get('/companies/:name/students', authenticate, authorize('admin', 'staff', 'advisor'), async (req, res) => {
  try {
    const visible = await visibleStudents(req.user);
    const name = String(req.params.name || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อสถานประกอบการ' });
    const core = name.replace(/\s+/g, '');
    // เทียบชื่อแบบตัดช่องว่าง และยอมให้ชื่อหนึ่งเป็นส่วนหนึ่งของอีกชื่อ
    const sameCompany = (column) => `(nullif(replace(trim(${column}), ' ', ''), '') IS NOT NULL AND (strpos(lower(replace(trim(${column}), ' ', '')), lower($1::text)) > 0 OR strpos(lower($1::text), lower(replace(trim(${column}), ' ', ''))) > 0))`;

    const [rows] = await pool.query(`
      SELECT r.id, r."studentId", r."studentName", r.department, r.position, r.status,
             r.internship_start_date, r.internship_end_date, r."supervisionAppointment", r."submittedDate",
             p.first_name_th AS firstname, p.last_name_th AS lastname,
             reloc.new_company_name AS relocated_to,
             reloc.updated_at AS relocated_at
      FROM ${REQUESTS} r
      LEFT JOIN public.students p ON p.id = r.student_id
      LEFT JOIN ${RELOCATIONS} reloc
        ON reloc.id = (
          SELECT MAX(rr.id) FROM ${RELOCATIONS} rr
          WHERE rr.internship_request_id = r.id AND rr.status = 'completed'
        )
      WHERE ${sameCompany('r.company')} AND ($2::uuid[] IS NULL OR r.student_id = ANY($2))
      ORDER BY r."studentId" ASC, r.id DESC
    `, [core, visible]);

    // นักศึกษาที่ย้ายเข้ามาฝึกที่บริษัทนี้ (คำร้องตั้งต้นอยู่ที่อื่น แต่ย้ายเข้าสำเร็จ)
    const [inRows] = await pool.query(`
      SELECT r.id, r."studentId", r."studentName", r.department, r.position, r.status, r.company,
             r.internship_start_date, r.internship_end_date, r."supervisionAppointment", r."submittedDate",
             p.first_name_th AS firstname, p.last_name_th AS lastname,
             reloc.updated_at AS relocated_in_at
      FROM ${REQUESTS} r
      JOIN ${RELOCATIONS} reloc
        ON reloc.id = (
          SELECT MAX(rr.id) FROM ${RELOCATIONS} rr
          WHERE rr.internship_request_id = r.id AND rr.status = 'completed'
        )
      LEFT JOIN public.students p ON p.id = r.student_id
      WHERE ${sameCompany('reloc.new_company_name')} AND NOT coalesce(${sameCompany('r.company')}, false) AND ($2::uuid[] IS NULL OR r.student_id = ANY($2))
      ORDER BY r."studentId" ASC, r.id DESC
    `, [core, visible]);

    const seenRequestIds = new Set(rows.map((r) => r.id));

    const mapRow = (r, extra = {}) => {
      let advisorName = '';
      try {
        const appt = typeof r.supervisionAppointment === 'string' ? JSON.parse(r.supervisionAppointment) : r.supervisionAppointment;
        advisorName = appt?.advisorName || '';
      } catch (_) {}
      return {
        requestId: r.id,
        studentId: r.studentId,
        studentName: r.studentName || [r.firstname, r.lastname].filter(Boolean).join(' ') || '-',
        department: r.department || '-',
        position: r.position || '-',
        advisorName: advisorName || '-',
        startDate: r.internship_start_date,
        endDate: r.internship_end_date,
        status: r.status,
        relocated: Boolean(r.relocated_to),
        relocatedTo: r.relocated_to || null,
        relocatedAt: r.relocated_at || null,
        is_relocated_in: false,
        previous_company_name: null,
        ...extra,
      };
    };

    const data = rows.map((r) => mapRow(r));
    inRows.forEach((r) => {
      if (seenRequestIds.has(r.id)) return;
      data.push(mapRow(r, {
        is_relocated_in: true,
        previous_company_name: r.company,
        relocatedAt: r.relocated_in_at || null,
      }));
    });

    res.json({ success: true, data });
  } catch (error) {
    console.error('Company students error:', error);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดรายชื่อนักศึกษาได้' });
  }
});

// POST /api/public/companies/import — นำเข้าข้อมูลสถานประกอบการหลายแห่งผ่าน CSV
router.post('/companies/import', async (req, res) => {
  try {
    const { companies } = req.body;
    if (!Array.isArray(companies) || companies.length === 0) {
      return res.status(400).json({ success: false, message: 'ข้อมูลนำเข้าว่างเปล่าหรือไม่ถูกต้อง' });
    }

    let inserted = 0;
    let errors = [];

    for (let i = 0; i < companies.length; i++) {
      const c = companies[i];
      const name = (c.name || c['ชื่อสถานประกอบการ'] || c['ชื่อบริษัท'] || '').trim();
      if (!name) continue;

      const businessType = (c.businessType || c['ประเภทธุรกิจ'] || c['ลักษณะงาน'] || '').trim();
      const address = (c.address || c['ที่อยู่'] || '').trim();
      const province = (c.province || c['จังหวัด'] || '').trim();
      const contactPerson = (c.contactPerson || c['ผู้ติดต่อ'] || c['ผู้ประสานงาน'] || '').trim();
      const phone = (c.phone || c['เบอร์โทร'] || c['เบอร์โทรศัพท์'] || '').trim();
      const email = (c.email || c['อีเมล'] || '').trim();
      const website = (c.website || c['เว็บไซต์'] || '').trim();
      const positions = (c.positions || c['ตำแหน่งที่รับ'] || c['ตำแหน่งงาน'] || '').trim();
      const benefits = (c.benefits || c['สวัสดิการ'] || '').trim();
      const note = (c.note || c['หมายเหตุ'] || '').trim();
      const department = (c.department || c['สาขา'] || c['สาขาวิชา'] || '').trim();

      try {
        await pool.query(
          `INSERT INTO coop.companies (name, business_type, address, province, contact_person, phone, email, website, positions, benefits, note, department, departments)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [name, businessType || null, address || null, province || null, contactPerson || null, phone || null, email || null, website || null, positions || null, benefits || null, note || null, department || null, department || null]
        );
        inserted++;
      } catch (err) {
        errors.push({ index: i + 1, name, error: err.message });
      }
    }

    res.json({
      success: true,
      message: `นำเข้าข้อมูลสถานประกอบการสำเร็จ ${inserted} รายการ`,
      inserted,
      errors
    });
  } catch (error) {
    console.error('Import companies error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/public/companies — เพิ่มสถานประกอบการใหม่ (1 รายการ)
router.post('/companies', async (req, res) => {
  try {
    const { name, businessType, address, province, contactPerson, phone, email, website, positions, benefits, note, imageUrl, department, departments } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อสถานประกอบการ' });
    }

    const deptStr = Array.isArray(departments) ? departments.join(', ') : (department || null);
    const deptsJson = Array.isArray(departments) ? JSON.stringify(departments) : (departments || deptStr);

    const [[result]] = await pool.query(
      `INSERT INTO coop.companies (name, business_type, address, province, contact_person, phone, email, website, positions, benefits, note, image_url, department, departments)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [name.trim(), businessType || null, address || null, province || null, contactPerson || null, phone || null, email || null, website || null, positions || null, benefits || null, note || null, imageUrl || null, deptStr, deptsJson]
    );

    const [newRow] = await pool.query(`SELECT * FROM ${COMPANIES} companies WHERE id = $1`, [result.id]);
    res.status(201).json({ success: true, message: 'เพิ่มสถานประกอบการสำเร็จ', data: newRow[0] });
  } catch (error) {
    console.error('Add company error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/public/companies/:id — อัปเดตข้อมูลสถานประกอบการ
router.put('/companies/:id', async (req, res) => {
  try {
    const { name, businessType, address, province, contactPerson, phone, email, website, positions, benefits, note, imageUrl, department, departments } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อสถานประกอบการ' });
    }

    const deptStr = Array.isArray(departments) ? departments.join(', ') : (department || null);
    const deptsJson = Array.isArray(departments) ? JSON.stringify(departments) : (departments || deptStr);

    await pool.query(
      `UPDATE coop.companies SET updated_at = now(), name = $1, business_type = $2, address = $3, province = $4, contact_person = $5, phone = $6, email = $7, website = $8, positions = $9, benefits = $10, note = $11, image_url = $12, department = $13, departments = $14
       WHERE id = $15`,
      [name.trim(), businessType || null, address || null, province || null, contactPerson || null, phone || null, email || null, website || null, positions || null, benefits || null, note || null, imageUrl || null, deptStr, deptsJson, req.params.id]
    );

    const [updated] = await pool.query(`SELECT * FROM ${COMPANIES} companies WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'อัปเดตข้อมูลสำเร็จ', data: updated[0] });
  } catch (error) {
    console.error('Update company error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/public/companies/batch — ลบหลายรายการ
router.post('/companies/batch-delete', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุรายการที่ต้องการลบ' });
    }

    await pool.query(`DELETE FROM coop.companies WHERE id = ANY($1)`, [numericIds(ids)]);
    res.json({ success: true, message: `ลบสถานประกอบการเรียบร้อยแล้ว ${ids.length} รายการ` });
  } catch (error) {
    console.error('Batch delete error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/public/companies/:id — ลบสถานประกอบการ
router.delete('/companies/:id', async (req, res) => {
  try {
    await pool.query(`DELETE FROM coop.companies WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'ลบสถานประกอบการเรียบร้อยแล้ว' });
  } catch (error) {
    console.error('Delete company error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/public/stats — ตัวเลขภาพรวมหน้าแรก: บริษัท / กำลังฝึกจริง / สำเร็จการฝึกจริง
// กำลังฝึก = ออกหนังสือส่งตัวแล้ว + อยู่ในช่วงวันฝึก + ยังไม่ถูกประเมินรอบสุดท้าย
// สำเร็จ  = พ้นวันสิ้นสุดฝึกแล้ว + สถานะยืนยันว่าประเมินจากสถานประกอบการครบแล้วเท่านั้น
router.get('/stats', async (req, res) => {
  try {
    const [[{ c: companies }]] = await pool.query(`SELECT COUNT(*) AS c FROM ${COMPANIES} companies`).catch(() => [[{ c: 0 }]]);

    const [[{ c: activeStudents }]] = await pool.query(`
      SELECT COUNT(*) AS c FROM ${REQUESTS} requests
      WHERE status IN ('ออกฝึกงาน', 'กำลังออกฝึกงาน')
        AND (internship_start_date IS NULL OR internship_start_date <= (now() AT TIME ZONE 'Asia/Bangkok')::date)
        AND (internship_end_date IS NULL OR internship_end_date >= (now() AT TIME ZONE 'Asia/Bangkok')::date)
    `).catch(() => [[{ c: 0 }]]);

    const [[{ c: completedStudents }]] = await pool.query(`
      SELECT COUNT(*) AS c FROM ${REQUESTS} requests
      WHERE status IN ('ประเมินเสร็จแล้ว', 'ฝึกงานเสร็จแล้ว', 'ผ่านการฝึกงาน', 'เสร็จสิ้นสมบูรณ์')
        AND (internship_end_date IS NULL OR internship_end_date < (now() AT TIME ZONE 'Asia/Bangkok')::date)
    `).catch(() => [[{ c: 0 }]]);

    res.json({ success: true, data: { companies, activeStudents, completedStudents } });
  } catch (error) {
    console.error('Public stats error:', error);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดสถิติได้' });
  }
});

// GET /api/public/contact — ข้อมูลติดต่อแอดมินสำหรับแถบติดต่อด้านบน
// อ่านจาก site_settings.contact_info ก่อน (แก้ไขได้ในหน้า Home Editor) แล้ว fallback เป็น user admin
router.get('/contact', async (req, res) => {
  try {
    // ถ้าตาราง site_settings ยังไม่มี (env ที่ยังไม่ migrate) ให้ข้ามไป fallback admin ทันที
    let settingRows = [];
    try {
      [settingRows] = await pool.query(
        `SELECT setting_value FROM coop.site_settings WHERE setting_key = 'contact_info'`
      );
    } catch (_) { /* table ยังไม่มี — ใช้ fallback ด้านล่าง */ }
    if (settingRows[0]?.setting_value) {
      try {
        const info = JSON.parse(settingRows[0].setting_value);
        if (info.phone || info.email || info.facebook_url) {
          return res.json({
            success: true,
            data: {
              name: info.name || 'ผู้ดูแลระบบ',
              email: info.email || '',
              phone: info.phone || '',
              facebook_url: info.facebook_url || '',
              facebook_name: info.facebook_name || ''
            }
          });
        }
      } catch (_) { /* ไม่ใช่ JSON — ข้ามไป fallback */ }
    }

    const [rows] = await pool.query(
      `SELECT username, email, phone, first_name AS firstname, last_name AS lastname FROM ${COOP_USERS} u WHERE role = 'admin' AND is_active ORDER BY created_at, id LIMIT 1`
    );

    if (rows.length > 0) {
      const admin = rows[0];
      const fullName = (admin.firstname && admin.lastname) 
        ? `${admin.firstname} ${admin.lastname}`.trim()
        : (admin.username || 'ผู้ดูแลระบบ');
      const phone = admin.phone || '';
      const email = admin.email || '';

      return res.json({
        success: true,
        data: {
          name: fullName,
          email: email,
          phone: phone,
        }
      });
    }

    res.json({
      success: true,
      data: {
        name: 'ผู้ดูแลระบบ',
        email: '',
        phone: ''
      }
    });
  } catch (error) {
    console.error('Public contact error:', error);
    res.status(500).json({ success: false, message: 'ไม่สามารถโหลดข้อมูลติดต่อได้' });
  }
});

module.exports = router;
