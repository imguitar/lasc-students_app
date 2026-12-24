const prisma = require('../prismaClient');
const { HttpError, sendError } = require('../utils/registry');
const { PROFILE_WEB_URL } = require('../utils/erp');
const { readNews } = require('../utils/newsInput');
const { deleteNewsFiles, downloadUrl } = require('../utils/newsFiles');
const emailService = require('../services/email.service');
const notificationService = require('../services/notification.service');

/**
 * ข่าวสารและประกาศของทั้ง profile และ coop อยู่ใน student_app.news_events ตารางเดียว เขียนได้จากที่นี่ที่เดียว
 * ใครเห็นข่าวใดตัดสินใน student_app.visible_news (lasc-erp migration 0087) ซึ่ง coop-backend ใช้ร่วมกัน
 */

// Helper to convert BE or CE year to CE number
const parseYearToCE = (yearStr) => {
  if (!yearStr) return null;
  const y = parseInt(yearStr, 10);
  if (isNaN(y)) return null;
  return y > 2400 ? y - 543 : y;
};

// Helper to compute student year level from profile_id (e.g. '6811506101' -> year 2568)
const computeStudentYear = (profileId) => {
  if (!profileId) return null;
  const match = profileId.match(/^(\d{2})/);
  if (!match) return null;
  const batch = parseInt(match[1], 10);
  const entryBE = 2500 + batch;
  const currentBE = new Date().getFullYear() + 543;
  return Math.max(1, currentBE - entryBE + 1);
};

const include = {
  creator: { select: { id: true, role: true, first_name: true, last_name: true } },
  department: { select: { id: true, department_name: true, department_id: true } },
  faculty: { select: { id: true, faculty_name: true } }
};

const publishedAt = (row) => row.publish_at || row.created_at;
const newestFirst = (a, b) => Number(b.is_pinned) - Number(a.is_pinned) || publishedAt(b) - publishedAt(a);

const present = ({ image_url, attachment_url, attachment_name, type, legacy_announcement_id, notified_at, author_name, ...row }) => ({
  ...row,
  cover_image: image_url,
  attachments: row.attachments.map((file) => ({ ...file, download_url: downloadUrl(file) })),
  author: author_name || [row.creator?.first_name, row.creator?.last_name].filter(Boolean).join(' ') || null,
  published_at: publishedAt(row)
});
const filesOf = (row) => [row.image_url, ...row.gallery.map((file) => file.url), ...row.attachments.map((file) => file.url)].filter(Boolean);

const newsId = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'รหัสไม่ถูกต้อง');
  return id;
};

/**
 * สิทธิ์จัดการข่าว: แอดมินจัดการได้ทั้งหมด, ผู้ดูแลระบบฝึกประสบการณ์จัดการข่าวที่แสดงใน coop,
 * อาจารย์สร้างข่าวใน profile ถึงสาขาของตนเอง; null = ไม่มีสิทธิ์
 */
const newsScope = async (user) => {
  if (user.role === 'admin') return { all: true, systems: ['profile', 'coop'] };
  if (!['advisor', 'teacher'].includes(user.role)) return null;
  const [{ coop }] = await prisma.$queryRaw`SELECT student_app.is_coop_admin(${user.id}) AS coop`;
  return { all: false, coop, systems: coop ? ['profile', 'coop'] : ['profile'] };
};
exports.newsScope = newsScope;

const requireScope = async (req) => {
  const scope = await newsScope(req.user);
  if (!scope) throw new HttpError(403, 'คุณไม่มีสิทธิ์จัดการข่าวสาร');
  return scope;
};
const manageable = (scope, user) => (scope.all ? {} : { OR: [{ created_by: user.id }, ...(scope.coop ? [{ target_systems: { equals: ['coop'] } }] : [])] });
const requireManageable = async (req) => {
  const scope = await requireScope(req);
  const row = await prisma.newsEvent.findFirst({ where: { id: newsId(req), ...manageable(scope, req.user) } });
  if (row) return { scope, row };
  if (await prisma.newsEvent.count({ where: { id: newsId(req) } })) throw new HttpError(403, 'คุณจัดการได้เฉพาะข่าวที่ตนเองดูแล');
  throw new HttpError(404, 'ไม่พบข่าวนี้');
};

/** ผู้ที่ไม่ใช่แอดมินเลือกได้เฉพาะระบบและกลุ่มผู้อ่านในขอบเขตของตนเอง */
const applyScope = async (data, scope, user) => {
  if (scope.all || (scope.coop && data.target_systems.includes('coop'))) {
    if (data.target_type.startsWith('department') && !data.department_id) throw new HttpError(400, 'กรุณาเลือกสาขาวิชา');
    return data;
  }
  if (data.target_systems.includes('coop')) throw new HttpError(403, 'เฉพาะแอดมินและผู้ดูแลระบบฝึกประสบการณ์วิชาชีพเผยแพร่ข่าวในระบบฝึกประสบการณ์ได้');
  const profile = await prisma.profile.findUnique({ where: { profile_id: user.username }, select: { department_id: true } });
  if (!profile?.department_id) throw new HttpError(400, 'ไม่พบข้อมูลสาขาวิชาของคุณ จึงไม่สามารถสร้างข่าวสารได้');
  return { ...data, target_type: data.target_type.endsWith('year') ? 'department_year' : 'department', department_id: profile.department_id, faculty_id: null };
};

/**
 * แจ้งเตือนในแอปครั้งเดียวต่อข่าว เมื่อข่าวแสดงใน profile แล้ว (ข่าวที่ตั้งเวลาไว้ถูกเรียกจาก server.js ทุกนาที)
 * จองข่าวด้วย notified_at ก่อนส่ง จึงไม่ซ้ำแม้มีหลายคำขอพร้อมกัน
 */
const notifyLiveNews = async () => {
  const live = await prisma.$queryRaw`
    UPDATE student_app.news_events n SET notified_at = now()
    WHERE n.notified_at IS NULL AND student_app.news_is_live(n, 'profile') RETURNING n.id, n.title, n.summary, n.category`;
  for (const news of live) {
    // ข่าวถึงทุกคนแจ้งเฉพาะนักศึกษาตามเดิม ข่าวที่เลือกบทบาทแจ้งตามบทบาทนั้น
    const readers = await prisma.$queryRaw`
      SELECT v.account_id FROM student_app.news_viewers v JOIN student_app.news_events n ON n.id = ${news.id}
      WHERE v.account_id IS DISTINCT FROM n.created_by AND student_app.news_reaches(n, v)
        AND CASE WHEN 'all' = ANY (n.target_roles) THEN 'student' = ANY (v.roles) ELSE v.roles && n.target_roles END`;
    const label = news.category === 'กิจกรรม' ? 'กิจกรรมใหม่' : 'ข่าวสารใหม่';
    await notificationService.createBatchNotifications(readers.map(({ account_id }) => ({
      userId: account_id,
      type: news.category === 'กิจกรรม' ? 'activity' : 'news',
      title: `${label}: ${news.title}`,
      message: news.summary || `มี${label} "${news.title}" สำหรับคุณ`,
      link: `/news-events?id=${news.id}`,
      requestId: news.id
    })));
    console.log(`[News] แจ้งเตือนข่าว #${news.id} ถึง ${readers.length} คน`);
  }
};
exports.notifyLiveNews = notifyLiveNews;

/** เผยแพร่ทันที = เวลาเผยแพร่คือตอนนี้ (เวลาของฐานข้อมูล ซึ่งใช้ตัดสินว่าข่าวแสดงแล้วหรือยัง) */
const afterSave = async (id) => {
  await prisma.$executeRaw`UPDATE student_app.news_events SET publish_at = now() WHERE id = ${id} AND status = 'published' AND publish_at IS NULL`;
  notifyLiveNews().catch((error) => console.error('[News] แจ้งเตือนไม่สำเร็จ:', error.message));
  return present(await prisma.newsEvent.findUnique({ where: { id }, include }));
};

// @desc    ข่าวที่ผู้ใช้คนนี้เห็นใน profile ตอนนี้ (ปักหมุดก่อน แล้วเรียงใหม่ไปเก่า)
// @route   GET /api/news-events
// @access  Private
exports.getAllNewsEvents = async (req, res) => {
  try {
    const { month, year, category, search } = req.query;
    const visible = await prisma.$queryRaw`SELECT id FROM student_app.visible_news(${req.user.id}, 'profile')`;
    const where = { id: { in: visible.map((row) => row.id) }, AND: [] };
    if (category) where.category = category;

    const ceYear = parseYearToCE(year);
    const m = parseInt(month, 10);
    if (ceYear) {
      const monthly = m >= 1 && m <= 12;
      const range = { gte: new Date(Date.UTC(ceYear, monthly ? m - 1 : 0, 1)), lt: new Date(Date.UTC(monthly ? ceYear : ceYear + 1, monthly ? m : 0, 1)) };
      where.AND.push({ OR: [{ event_date: range }, { event_date: null, publish_at: range }, { event_date: null, publish_at: null, created_at: range }] });
    }
    if (typeof search === 'string' && search.trim()) {
      const contains = { contains: search.trim(), mode: 'insensitive' };
      where.AND.push({ OR: ['title', 'summary', 'description', 'location'].map((field) => ({ [field]: contains })) });
    }

    const rows = await prisma.newsEvent.findMany({ where, include });
    res.status(200).json({ success: true, count: rows.length, data: rows.sort(newestFirst).map(present) });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการดึงข้อมูลข่าวสารและกิจกรรม');
  }
};

// @desc    ข่าวทุกสถานะที่ผู้ใช้จัดการได้ (ไม่รวมเนื้อหาเต็ม)
// @route   GET /api/news-events/manage
// @access  Private (ผู้มีสิทธิ์จัดการข่าว)
exports.getManagedNews = async (req, res) => {
  try {
    const scope = await requireScope(req);
    const rows = await prisma.newsEvent.findMany({ where: manageable(scope, req.user), include });
    res.json({ success: true, data: rows.sort(newestFirst).map((row) => ({ ...present(row), content: undefined, description: undefined })) });
  } catch (error) {
    sendError(res, error, 'ดึงรายการข่าวไม่สำเร็จ');
  }
};

// @desc    Get single news/event by ID
// @route   GET /api/news-events/:id
// @access  Private
exports.getNewsEventById = async (req, res) => {
  try {
    const id = newsId(req);
    const scope = await newsScope(req.user);
    const [visible] = await prisma.$queryRaw`SELECT 1 AS found FROM student_app.visible_news(${req.user.id}, 'profile') WHERE id = ${id}`;
    const event = (visible || scope) && await prisma.newsEvent.findFirst({ where: { id, ...(visible ? {} : manageable(scope, req.user)) }, include });
    if (!event) throw new HttpError(404, 'ไม่พบข่าวนี้ หรือข่าวยังไม่เผยแพร่');
    res.status(200).json({ success: true, data: present(event) });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการดึงข้อมูล');
  }
};

// @desc    Create a news item
// @route   POST /api/news-events
exports.createNewsEvent = async (req, res) => {
  try {
    const scope = await requireScope(req);
    const data = await applyScope(readNews(req.body), scope, req.user);
    const { id } = await prisma.newsEvent.create({ data: { ...data, created_by: req.user.id }, select: { id: true } });
    res.status(201).json({ success: true, message: 'บันทึกข่าวเรียบร้อยแล้ว', data: await afterSave(id) });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการสร้างข่าว');
  }
};

// @desc    Update a news item (ส่งมาเฉพาะฟิลด์ที่แก้ได้)
// @route   PUT /api/news-events/:id
exports.updateNewsEvent = async (req, res) => {
  try {
    const { scope, row } = await requireManageable(req);
    const known = filesOf(row);
    const data = await applyScope(readNews({ ...row, cover_image: row.image_url, ...req.body }, known), scope, req.user);
    await prisma.newsEvent.update({ where: { id: row.id }, data });
    const kept = filesOf(data);
    await deleteNewsFiles(known.filter((url) => !kept.includes(url)));
    res.status(200).json({ success: true, message: 'บันทึกการแก้ไขเรียบร้อยแล้ว', data: await afterSave(row.id) });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการแก้ไขข้อมูล');
  }
};

// @desc    Delete a news item
// @route   DELETE /api/news-events/:id
exports.deleteNewsEvent = async (req, res) => {
  try {
    const { row } = await requireManageable(req);
    await prisma.newsEvent.delete({ where: { id: row.id } });
    await deleteNewsFiles(filesOf(row));
    res.status(200).json({ success: true, message: 'ลบข่าวเรียบร้อยแล้ว' });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการลบข้อมูล');
  }
};

// @desc    Toggle pinned status
// @route   PATCH /api/news-events/:id/pin
exports.togglePin = async (req, res) => {
  try {
    const { row } = await requireManageable(req);
    const { is_pinned } = await prisma.newsEvent.update({ where: { id: row.id }, data: { is_pinned: !row.is_pinned } });
    res.status(200).json({ success: true, message: is_pinned ? 'ปักหมุดข่าวแล้ว' : 'เลิกปักหมุดแล้ว', data: { id: row.id, is_pinned } });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาด');
  }
};

/** อีเมลส่งได้เฉพาะข่าวที่ผู้รับเปิดอ่านใน profile ได้แล้ว แบบร่างต้องไม่หลุดออกไปทางอีเมล */
const requireLive = async (id) => {
  const [row] = await prisma.$queryRaw`SELECT student_app.news_is_live(n, 'profile') AS live FROM student_app.news_events n WHERE id = ${id}`;
  if (row && !row.live) throw new HttpError(400, 'ส่งอีเมลได้เฉพาะข่าวที่กำลังเผยแพร่ในระบบฐานข้อมูลนักศึกษา');
};

// =========================================================================
// EMAIL NOTIFICATIONS FOR NEWS & EVENTS
// =========================================================================

/**
 * Helper ค้นหาและคำนวณผู้รับที่ตรงตามเงื่อนไขจาก Database จริง
 */
const resolveEventRecipients = async (eventId, options = {}) => {
  const event = await prisma.newsEvent.findUnique({
    where: { id: eventId },
    include: {
      faculty: true,
      department: true
    }
  });

  if (!event) {
    throw new Error('ไม่พบข้อมูลข่าวสารหรือกิจกรรมนี้');
  }

  const targetType = options.target_type || event.target_type || 'all';
  const facultyId = options.faculty_id ? parseInt(options.faculty_id, 10) : event.faculty_id;
  const departmentId = options.department_id ? parseInt(options.department_id, 10) : event.department_id;
  const yearLevel = options.year_level ? parseInt(options.year_level, 10) : event.year_level;
  const specificUserIds = Array.isArray(options.specific_user_ids)
    ? options.specific_user_ids.map(String).filter(Boolean)
    : [];

  // กำหนดเงื่อนไขดึง User
  let userWhere = { isActive: true };

  if (targetType === 'teachers') {
    userWhere.role = 'advisor';
  } else if (targetType === 'everyone') {
    userWhere.role = { in: ['student', 'advisor'] };
  } else if (targetType === 'specific' && specificUserIds.length > 0) {
    userWhere.id = { in: specificUserIds };
  } else {
    // เป้าหมายปกติ (all, faculty, department, year, department_year) เป็นของนักศึกษา
    userWhere.role = 'student';
  }

  const users = await prisma.user.findMany({
    where: userWhere,
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      isActive: true
    }
  });

  if (users.length === 0) {
    return { event, recipients: [] };
  }

  // ดึง Profile เพื่อทราบ คณะ, สาขา, และชั้นปี
  const usernames = users.map(u => u.username);
  const profiles = await prisma.profile.findMany({
    where: { profile_id: { in: usernames } },
    include: {
      faculty: true,
      department: true
    }
  });

  const profileMap = new Map();
  profiles.forEach(p => profileMap.set(p.profile_id, p));

  // ดึงประวัติการเลื่อนชั้นปีเพื่อคำนวณชั้นปีจริง
  const studentIds = profiles.map(p => p.student_id).filter(Boolean);
  const promotionMap = new Map();

  if (studentIds.length > 0) {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const effectiveHistories = await prisma.promotionHistory.findMany({
      where: {
        student_id: { in: studentIds },
        status: 'promoted',
        batch: {
          status: 'executed',
          effective_date: { lte: endOfToday }
        }
      },
      include: {
        profile: { select: { profile_id: true } },
        batch: { select: { academic_year: true, effective_date: true } }
      },
      orderBy: [
        { batch: { academic_year: 'desc' } },
        { batch: { effective_date: 'desc' } },
        { id: 'desc' }
      ]
    });

    for (const h of effectiveHistories) {
      if (!promotionMap.has(h.profile.profile_id)) {
        promotionMap.set(h.profile.profile_id, h);
      }
    }
  }

  // ดึงประวัติที่เคยส่งอีเมลกิจกรรมนี้สำเร็จแล้ว เพื่อป้องกันการส่งซ้ำ
  const sentNotifications = await prisma.eventEmailNotification.findMany({
    where: {
      news_event_id: eventId,
      status: 'SENT'
    },
    select: {
      user_id: true,
      recipient_email: true
    }
  });

  const sentUserIds = new Set(sentNotifications.filter(n => n.user_id).map(n => n.user_id));
  const sentEmails = new Set(sentNotifications.map(n => n.recipient_email?.toLowerCase().trim()));

  const recipients = [];

  for (const u of users) {
    const p = profileMap.get(u.username);

    // กรองสำหรับนักศึกษา
    if (u.role === 'student') {
      if (targetType === 'faculty' && facultyId) {
        if (!p || p.faculty_id !== facultyId) continue;
      }
      if ((targetType === 'department' || targetType === 'department_year') && departmentId) {
        if (!p || p.department_id !== departmentId) continue;
      }

      // คำนวณชั้นปี
      let studentYear = null;
      let isGraduated = false;
      if (p) {
        const promo = promotionMap.get(p.profile_id);
        if (promo) {
          studentYear = promo.to_year;
          if (studentYear >= 5) isGraduated = true;
        } else {
          const match = p.profile_id.match(/^(\d{2})/);
          if (match) {
            const entryBE = 2500 + parseInt(match[1], 10);
            const currentBE = new Date().getFullYear() + 543;
            studentYear = Math.max(1, currentBE - entryBE + 1);
          }
        }
        if (p.student_status === 'graduated' || p.graduation_year !== null) {
          isGraduated = true;
        }
      }

      // ไม่ส่งให้นักศึกษาที่จบการศึกษาแล้ว
      if (isGraduated) continue;

      // กรองตามชั้นปี
      if ((targetType === 'year' || targetType === 'department_year') && yearLevel) {
        if (studentYear !== yearLevel) continue;
      }
    } else if (u.role === 'advisor' || u.role === 'teacher') {
      // ถ้าเลือกเฉพาะสาขา กรองอาจารย์ในสาขานั้นด้วย
      if (departmentId && p && p.department_id && p.department_id !== departmentId) {
        continue;
      }
    }

    const email = u.email ? u.email.trim() : '';
    const hasValidEmail = Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    const alreadySent = sentUserIds.has(u.id) || (hasValidEmail && sentEmails.has(email.toLowerCase()));

    const displayName = p
      ? `${p.prefix ? p.prefix + ' ' : ''}${p.firstname} ${p.lastname}`.trim()
      : u.username;

    recipients.push({
      userId: u.id,
      username: u.username,
      name: displayName,
      email: email || null,
      role: u.role,
      departmentId: p?.department_id || null,
      departmentName: p?.department?.department_name || null,
      facultyId: p?.faculty_id || null,
      facultyName: p?.faculty?.faculty_name || null,
      year: u.role === 'student' ? (promotionMap.get(u.username)?.to_year || computeStudentYear(u.username)) : null,
      hasEmail: hasValidEmail,
      alreadySent
    });
  }

  return { event, recipients };
};

// @desc    Preview email recipients for an event
// @route   GET /api/news-events/:id/email-recipients
// @access  Private (Admin only)
exports.getEventEmailRecipients = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: 'รหัสกิจกรรมไม่ถูกต้อง' });
    }

    const { target_type, faculty_id, department_id, year_level, specific_user_ids } = req.query;

    const parsedSpecificIds = specific_user_ids
      ? (typeof specific_user_ids === 'string' ? specific_user_ids.split(',') : specific_user_ids)
      : [];

    const { event, recipients } = await resolveEventRecipients(id, {
      target_type,
      faculty_id,
      department_id,
      year_level,
      specific_user_ids: parsedSpecificIds
    });

    const totalCount = recipients.length;
    const hasEmailCount = recipients.filter(r => r.hasEmail).length;
    const missingEmailCount = recipients.filter(r => !r.hasEmail).length;
    const alreadySentCount = recipients.filter(r => r.alreadySent).length;
    const readyToSendCount = recipients.filter(r => r.hasEmail && !r.alreadySent).length;

    res.status(200).json({
      success: true,
      data: {
        event: {
          id: event.id,
          title: event.title,
          type: event.type,
          event_date: event.event_date,
          target_type: event.target_type,
          location: event.location
        },
        summary: {
          total: totalCount,
          hasEmail: hasEmailCount,
          missingEmail: missingEmailCount,
          alreadySent: alreadySentCount,
          readyToSend: readyToSendCount
        },
        recipients
      }
    });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการค้นหาผู้รับอีเมล');
  }
};

// @desc    Send email notification batch to event recipients
// @route   POST /api/news-events/:id/send-email
// @access  Private (Admin only)
exports.sendNewsEventEmailBatch = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: 'รหัสกิจกรรมไม่ถูกต้อง' });
    }

    const {
      target_type,
      faculty_id,
      department_id,
      year_level,
      specific_user_ids,
      force_resend = false,
      start_time,
      end_time,
      location
    } = req.body;

    await requireLive(id);

    // หากมีการระบุหรือแก้ไขเวลาและสถานที่ในคำขอส่งอีเมล ให้บันทึกลงฐานข้อมูลกิจกรรมด้วย
    const updateEventData = {};
    if (start_time !== undefined) updateEventData.start_time = start_time ? start_time.trim() : null;
    if (end_time !== undefined) updateEventData.end_time = end_time ? end_time.trim() : null;
    if (location !== undefined) updateEventData.location = location ? location.trim() : null;

    if (Object.keys(updateEventData).length > 0) {
      await prisma.newsEvent.update({
        where: { id },
        data: updateEventData
      });
    }

    const { event, recipients } = await resolveEventRecipients(id, {
      target_type,
      faculty_id,
      department_id,
      year_level,
      specific_user_ids
    });

    if (recipients.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'ไม่พบผู้รับที่ตรงตามเงื่อนไขที่กำหนด'
      });
    }

    const batchId = `batch_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    // ประมวลผลทีละคน เพื่อป้องกันการส่งล้มเหลวคนหนึ่งทำให้ทุกคนล้มเหลว
    for (const r of recipients) {
      // 1. กรณีไม่มีอีเมล
      if (!r.hasEmail || !r.email) {
        await prisma.eventEmailNotification.create({
          data: {
            news_event_id: event.id,
            user_id: r.userId,
            recipient_email: r.email || `no-email-${r.username || r.userId}@placeholder`,
            recipient_name: r.name,
            recipient_role: r.role,
            status: 'SKIPPED',
            error_message: 'ไม่มีข้อมูลอีเมลในระบบ',
            batch_id: batchId
          }
        });
        skippedCount++;
        continue;
      }

      // 2. กรณีเคยส่งแล้ว และไม่ได้ระบุให้ส่งซ้ำ (force_resend)
      if (r.alreadySent && !force_resend) {
        skippedCount++;
        continue;
      }

      // 3. สร้าง Notification Record สถานะ PENDING
      const notification = await prisma.eventEmailNotification.create({
        data: {
          news_event_id: event.id,
          user_id: r.userId,
          recipient_email: r.email,
          recipient_name: r.name,
          recipient_role: r.role,
          status: 'PENDING',
          batch_id: batchId
        }
      });

      // 4. ส่งอีเมล
      try {
        const sendResult = await emailService.sendNewsEventEmail({
          to: r.email,
          recipientName: r.name,
          event,
          clientUrl: PROFILE_WEB_URL
        });

        if (sendResult.success) {
          await prisma.eventEmailNotification.update({
            where: { id: notification.id },
            data: {
              status: 'SENT',
              sent_at: new Date()
            }
          });
          sentCount++;
        } else {
          await prisma.eventEmailNotification.update({
            where: { id: notification.id },
            data: {
              status: 'FAILED',
              error_message: sendResult.error || 'ส่งอีเมลไม่สำเร็จ'
            }
          });
          failedCount++;
        }
      } catch (err) {
        console.error(`Error sending email (event ${event.id}):`, err.message);
        await prisma.eventEmailNotification.update({
          where: { id: notification.id },
          data: {
            status: 'FAILED',
            error_message: err.message
          }
        });
        failedCount++;
      }
    }

    const activeProvider = emailService.getActiveProvider();

    res.status(200).json({
      success: true,
      message: `ดำเนินการส่งอีเมลแจ้งเตือนเรียบร้อยแล้ว`,
      data: {
        batchId,
        total: recipients.length,
        sent: sentCount,
        failed: failedCount,
        skipped: skippedCount,
        provider: activeProvider,
        simulated: activeProvider === 'simulated'
      }
    });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการส่งอีเมลแจ้งเตือน');
  }
};

// @desc    Get email notification history for an event
// @route   GET /api/news-events/:id/email-history
// @access  Private (Admin only)
exports.getNewsEventEmailHistory = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: 'รหัสกิจกรรมไม่ถูกต้อง' });
    }

    const event = await prisma.newsEvent.findUnique({
      where: { id },
      select: { id: true, title: true, type: true, event_date: true }
    });

    if (!event) {
      return res.status(404).json({ success: false, message: 'ไม่พบกิจกรรมนี้' });
    }

    const logs = await prisma.eventEmailNotification.findMany({
      where: { news_event_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            first_name: true,
            last_name: true
          }
        }
      }
    });

    const summary = {
      total: logs.length,
      sent: logs.filter(l => l.status === 'SENT').length,
      failed: logs.filter(l => l.status === 'FAILED').length,
      skipped: logs.filter(l => l.status === 'SKIPPED').length,
      pending: logs.filter(l => l.status === 'PENDING').length
    };

    res.status(200).json({
      success: true,
      data: {
        event,
        summary,
        logs
      }
    });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการดึงประวัติการส่งอีเมล');
  }
};

// @desc    Retry sending failed email notifications
// @route   POST /api/news-events/:id/retry-failed-email
// @access  Private (Admin only)
exports.retryFailedNewsEventEmail = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: 'รหัสกิจกรรมไม่ถูกต้อง' });
    }

    const event = await prisma.newsEvent.findUnique({ where: { id } });
    if (!event) {
      return res.status(404).json({ success: false, message: 'ไม่พบกิจกรรมนี้' });
    }

    await requireLive(id);

    const { notification_ids } = req.body;
    const where = {
      news_event_id: id,
      status: 'FAILED'
    };

    if (Array.isArray(notification_ids) && notification_ids.length > 0) {
      where.id = { in: notification_ids.map(nid => parseInt(nid, 10)) };
    }

    const failedLogs = await prisma.eventEmailNotification.findMany({ where });

    if (failedLogs.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'ไม่มีรายการที่ล้มเหลวสำหรับส่งใหม่',
        data: { retried: 0, sent: 0, failed: 0 }
      });
    }

    let sentCount = 0;
    let failedCount = 0;

    for (const log of failedLogs) {
      try {
        const sendResult = await emailService.sendNewsEventEmail({
          to: log.recipient_email,
          recipientName: log.recipient_name,
          event,
          clientUrl: PROFILE_WEB_URL
        });

        if (sendResult.success) {
          await prisma.eventEmailNotification.update({
            where: { id: log.id },
            data: {
              status: 'SENT',
              sent_at: new Date(),
              error_message: null
            }
          });
          sentCount++;
        } else {
          await prisma.eventEmailNotification.update({
            where: { id: log.id },
            data: {
              error_message: sendResult.error || 'ส่งอีเมลไม่สำเร็จ'
            }
          });
          failedCount++;
        }
      } catch (err) {
        await prisma.eventEmailNotification.update({
          where: { id: log.id },
          data: {
            error_message: err.message
          }
        });
        failedCount++;
      }
    }

    res.status(200).json({
      success: true,
      message: `ส่งอีเมลใหม่อีกครั้งแล้ว (สำเร็จ: ${sentCount}, ล้มเหลว: ${failedCount})`,
      data: {
        retried: failedLogs.length,
        sent: sentCount,
        failed: failedCount
      }
    });
  } catch (error) {
    sendError(res, error, 'เกิดข้อผิดพลาดในการส่งใหม่อีกครั้ง');
  }
};

