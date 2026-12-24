const { FilterXSS, safeAttrValue } = require('xss');
const { HttpError } = require('./registry');
const { isNewsFile } = require('./newsFiles');

const CATEGORIES = ['ประชาสัมพันธ์', 'ฝึกประสบการณ์วิชาชีพ', 'กิจกรรม', 'วิชาการ', 'ศิษย์เก่า', 'ด่วน'];
const SYSTEMS = ['profile', 'coop'];
const ROLES = ['all', 'student', 'advisor', 'alumni', 'staff'];
const STATUSES = ['draft', 'published', 'archived'];
const TARGETS = ['all', 'faculty', 'department', 'year', 'department_year'];

// อนุญาตเฉพาะแท็กที่ตัวแก้ไขข้อความสร้าง; แท็กอื่นถูกตัดทิ้ง ส่วนแท็กที่รันโค้ดได้ถูกตัดทั้งเนื้อใน
const DANGEROUS = ['script', 'style', 'iframe', 'object', 'svg', 'math', 'template', 'noscript', 'textarea', 'title', 'xmp', 'select'];
const TAGS = ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'hr', 'code', 'pre'];
const contentFilter = new FilterXSS({
  whiteList: { ...Object.fromEntries(TAGS.map((tag) => [tag, []])), a: ['href'] },
  stripIgnoreTag: true,
  stripIgnoreTagBody: DANGEROUS,
  css: false,
  onTagAttr: (tag, name, value) => {
    const href = tag === 'a' && name === 'href' ? safeAttrValue(tag, name, value) : '';
    return /^(https?:\/\/|mailto:|tel:)/i.test(href) ? `href="${href}" target="_blank" rel="noopener noreferrer"` : '';
  },
});
const textFilter = new FilterXSS({ whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: DANGEROUS });
const sanitizeContent = (html) => contentFilter.process(html).trim();

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
/** ข้อความล้วนของเนื้อหา ใช้ค้นหา แจ้งเตือน และอีเมล */
const plainText = (html) => textFilter.process(html.replace(/<br\s*\/?>|<\/(p|h\d|li|blockquote|pre)>/gi, '$&\n'))
  .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name) => ENTITIES[name]).replace(/[ \t\u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const fail = (message) => { throw new HttpError(400, message); };
const text = (value, label, max) => {
  const clean = value === null || value === undefined ? '' : String(value).trim();
  if (clean.length > max) fail(`${label}ยาวเกิน ${max} ตัวอักษร`);
  return clean || null;
};
const oneOf = (value, allowed, message) => (allowed.includes(value) ? value : fail(message));
const subset = (value, allowed, message) => {
  const list = [...new Set(Array.isArray(value) ? value : [])];
  return list.length && list.every((item) => allowed.includes(item)) ? list : fail(message);
};
const date = (value, label) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fail(`${label}ไม่ถูกต้อง`) : parsed;
};
const number = (value) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);

/**
 * ตรวจและจัดรูปข้อมูลจากฟอร์มข่าวให้พร้อมบันทึก
 * known = ไฟล์ที่ข่าวนี้มีอยู่แล้ว (ข่าวเก่าอาจเก็บรูปเป็น data: หรือลิงก์ภายนอก จึงคงค่าเดิมได้ แต่เพิ่มใหม่ต้องมาจากการอัปโหลด)
 */
const readNews = (body, known = []) => {
  const file = (url, label) => (isNewsFile(url) || known.includes(url) ? url : fail(`${label}ไม่ถูกต้อง กรุณาอัปโหลดใหม่`));
  const files = (value, label, max) => {
    const list = Array.isArray(value) ? value : [];
    if (list.length > max) fail(`${label}ได้ไม่เกิน ${max} ไฟล์`);
    return list.map((item) => ({
      url: file(item?.url, label),
      name: text(item.name, 'ชื่อไฟล์', 200) || label,
      ...(number(item.size) ? { size: Number(item.size) } : {}),
    }));
  };

  const title = text(body.title, 'หัวข้อ', 250) || fail('กรุณากรอกหัวข้อข่าว');
  const content = sanitizeContent(String(body.content || ''));
  if (content.length > 100000) fail('เนื้อหายาวเกินไป');
  const description = plainText(content);
  const status = oneOf(body.status || 'draft', STATUSES, 'สถานะไม่ถูกต้อง');
  if (status !== 'draft' && !description) fail('กรุณากรอกเนื้อหาข่าวก่อนเผยแพร่');
  const category = oneOf(body.category, CATEGORIES, 'กรุณาเลือกหมวดหมู่');
  const roles = subset(body.target_roles, ROLES, 'กรุณาเลือกกลุ่มผู้อ่าน');

  const external_url = text(body.external_url, 'ลิงก์เพิ่มเติม', 2000);
  if (external_url && !(/^https?:\/\//i.test(external_url) && URL.canParse(external_url))) fail('ลิงก์เพิ่มเติมต้องขึ้นต้นด้วย http:// หรือ https://');

  const publish_at = date(body.publish_at, 'วันเวลาเผยแพร่');
  const expire_at = date(body.expire_at, 'วันเวลาหมดอายุ');
  if (expire_at && expire_at <= (publish_at || (status === 'published' ? new Date() : new Date(0)))) fail('วันหมดอายุต้องอยู่หลังวันเผยแพร่');
  const event_date = date(body.event_date, 'วันที่จัดกิจกรรม');
  const end_date = event_date && date(body.end_date, 'วันสิ้นสุดกิจกรรม');
  if (end_date && end_date < event_date) fail('วันสิ้นสุดกิจกรรมต้องไม่อยู่ก่อนวันที่จัดกิจกรรม');

  const target_type = oneOf(body.target_type || 'all', TARGETS, 'ขอบเขตผู้อ่านไม่ถูกต้อง');
  const byDepartment = target_type.startsWith('department');
  return {
    title, content, description, category, status, publish_at, expire_at, external_url, event_date, end_date, target_type,
    summary: text(body.summary, 'สรุปสั้น', 300) || description.replace(/\s+/g, ' ').slice(0, 200) || null,
    type: category,
    is_published: status === 'published',
    is_pinned: Boolean(body.is_pinned),
    target_systems: subset(body.target_systems, SYSTEMS, 'กรุณาเลือกระบบที่จะแสดงข่าวอย่างน้อย 1 ระบบ'),
    target_roles: roles.includes('all') ? ['all'] : roles,
    image_url: body.cover_image ? file(body.cover_image, 'รูปปก') : null,
    gallery: files(body.gallery, 'รูปประกอบ', 12),
    attachments: files(body.attachments, 'ไฟล์แนบ', 10),
    attachment_url: null,
    attachment_name: null,
    cta_label: external_url && text(body.cta_label, 'ข้อความบนปุ่ม', 60),
    start_time: event_date && text(body.start_time, 'เวลาเริ่ม', 5),
    end_time: event_date && text(body.end_time, 'เวลาสิ้นสุด', 5),
    location: event_date && text(body.location, 'สถานที่', 200),
    faculty_id: target_type === 'faculty' ? number(body.faculty_id) : null,
    department_id: byDepartment ? number(body.department_id) : null,
    year_level: target_type.endsWith('year') ? number(body.year_level) : null,
  };
};

module.exports = { readNews };
