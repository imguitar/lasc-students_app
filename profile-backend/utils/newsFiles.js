const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { HttpError } = require('./registry');
const { isSeaweedConfigured, putObject, getObject, deleteObject, contentDisposition } = require('./seaweedStorage');

/**
 * ไฟล์ของข่าว: รูปปก แกลเลอรี และเอกสารแนบ
 * ค่าที่เก็บในฐานข้อมูลคือ '/uploads/news/<ไฟล์>' (เก็บในเครื่อง) หรือ '/api/files/download?key=public/news/<ไฟล์>' (SeaweedFS)
 * เปิดได้โดยไม่ต้องล็อกอินเพราะหน้าข่าวของ coop เป็นหน้าสาธารณะ ชื่อไฟล์เป็น UUID จึงเดาไม่ได้
 */
const NEWS_DIR = path.join(__dirname, '..', 'uploads', 'news');
const LOCAL_PREFIX = '/uploads/news/';
const OBJECT_PREFIX = 'public/news/';
const DOWNLOAD = '/api/files/download?key=';
const FILE = /^[\w-]+\.[a-z0-9]+$/i;

// ตรวจเนื้อไฟล์จริง ไม่เชื่อนามสกุลหรือชนิดที่เบราว์เซอร์แจ้ง
const starts = (...bytes) => (b) => bytes.every((value, i) => b[i] === value);
const IMAGES = {
  '.jpg': ['image/jpeg', starts(0xff, 0xd8, 0xff)],
  '.jpeg': ['image/jpeg', starts(0xff, 0xd8, 0xff)],
  '.png': ['image/png', starts(0x89, 0x50, 0x4e, 0x47)],
  '.webp': ['image/webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
  '.gif': ['image/gif', (b) => b.toString('latin1', 0, 4) === 'GIF8'],
};
const DOCUMENTS = {
  '.pdf': ['application/pdf', (b) => b.toString('latin1', 0, 5) === '%PDF-'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', starts(0x50, 0x4b, 0x03, 0x04)],
  '.doc': ['application/msword', starts(0xd0, 0xcf, 0x11, 0xe0)],
};
const mimeOf = (name) => ({ ...IMAGES, ...DOCUMENTS }[path.extname(name).toLowerCase()] || ['application/octet-stream'])[0];

/** ชื่อไฟล์ใน '/uploads/news/x' หรือ '...?key=public/news/x'; null = ไม่ใช่ไฟล์ข่าวของระบบนี้ */
const parseUrl = (url) => {
  const local = String(url).startsWith(LOCAL_PREFIX);
  const key = local ? String(url).slice(LOCAL_PREFIX.length) : String(url).startsWith(DOWNLOAD) ? decodeURIComponent(String(url).slice(DOWNLOAD.length)) : null;
  const name = !local && key?.startsWith(OBJECT_PREFIX) ? key.slice(OBJECT_PREFIX.length) : local ? key : null;
  return name && FILE.test(name) ? { name, local } : null;
};
const isNewsFile = (url) => { try { return Boolean(parseUrl(url)); } catch (_) { return false; } };

const saveNewsFile = async (file, kind) => {
  // multer อ่านชื่อไฟล์เป็น latin1 ชื่อภาษาไทยจึงต้องแปลงกลับเป็น UTF-8
  const original = Buffer.from(file.originalname, 'latin1').toString('utf8').normalize('NFC').replace(/[/\\\r\n]/g, '_').slice(-200);
  const ext = path.extname(original).toLowerCase();
  const rule = (kind === 'image' ? IMAGES : DOCUMENTS)[ext];
  if (!rule?.[1](file.buffer)) {
    throw new HttpError(400, kind === 'image' ? 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG, WebP และ GIF' : 'รองรับเฉพาะไฟล์ PDF, DOC และ DOCX');
  }
  const name = `${randomUUID()}${ext}`;
  const saved = { file_name: name, original_name: original, file_size: file.size, mime: rule[0] };
  if (isSeaweedConfigured()) {
    try {
      await putObject(OBJECT_PREFIX + name, file.buffer, rule[0]);
      return { ...saved, file_path: DOWNLOAD + encodeURIComponent(OBJECT_PREFIX + name) };
    } catch (error) {
      console.warn('[news] เก็บไฟล์ลง SeaweedFS ไม่สำเร็จ ใช้ /uploads แทน:', error.message);
    }
  }
  await fs.promises.mkdir(NEWS_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(NEWS_DIR, name), file.buffer);
  return { ...saved, file_path: LOCAL_PREFIX + name };
};

/** ลบไฟล์ที่ข่าวไม่ใช้แล้ว; ลบไม่ได้ไม่กระทบข่าว */
const deleteNewsFiles = async (urls) => {
  for (const url of urls.filter(isNewsFile)) {
    const { name, local } = parseUrl(url);
    try {
      if (local) await fs.promises.rm(path.join(NEWS_DIR, name), { force: true });
      else if (isSeaweedConfigured()) await deleteObject(OBJECT_PREFIX + name);
    } catch (error) {
      console.warn('[news] ลบไฟล์ไม่สำเร็จ:', error.message);
    }
  }
};

/** ลิงก์ดาวน์โหลดที่คืนชื่อไฟล์เดิม */
const downloadUrl = ({ url, name }) => {
  if (!isNewsFile(url)) return url;
  const { name: file, local } = parseUrl(url);
  return `${DOWNLOAD}${encodeURIComponent((local ? LOCAL_PREFIX : OBJECT_PREFIX) + file)}&name=${encodeURIComponent(name || file)}`;
};

/** GET /api/files/download?key=...&name=<ชื่อเดิม>&disposition=inline|attachment (ไม่ระบุ name = เปิดในหน้าเว็บ) */
const downloadNewsFile = async (req, res) => {
  const { key, name, disposition } = req.query;
  const url = typeof key !== 'string' ? '' : key.startsWith(LOCAL_PREFIX) ? key : DOWNLOAD + encodeURIComponent(key);
  if (!isNewsFile(url)) return res.status(404).json({ success: false, message: 'ไม่พบไฟล์ที่ต้องการ' });
  const file = parseUrl(url);
  const label = typeof name === 'string' && name.trim() ? name.trim() : file.name;
  const inline = (disposition === 'inline' || (!name && disposition !== 'attachment')) && !/\.docx?$/i.test(file.name);
  const headers = {
    'Content-Type': mimeOf(file.name),
    'Content-Disposition': contentDisposition(label, inline),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=3600',
    'Accept-Ranges': 'bytes',
  };
  const missing = () => res.status(404).json({ success: false, message: 'ไม่พบไฟล์ที่ต้องการ' });
  if (file.local) {
    return res.sendFile(file.name, { root: NEWS_DIR, headers, cacheControl: false }, (error) => { if (error && !res.headersSent) missing(); });
  }
  if (!isSeaweedConfigured()) return res.status(503).json({ success: false, message: 'ยังไม่ได้ตั้งค่าพื้นที่จัดเก็บไฟล์' });
  try {
    const upstream = await getObject(OBJECT_PREFIX + file.name, req.headers.range);
    if (upstream.status === 404) return missing();
    if (!upstream.ok) throw new Error(`status ${upstream.status}`);
    res.status(upstream.status).set(headers);
    for (const header of ['content-length', 'content-range']) if (upstream.headers.get(header)) res.setHeader(header, upstream.headers.get(header));
    return Readable.fromWeb(upstream.body).on('error', () => res.destroy()).pipe(res);
  } catch (error) {
    console.error('[news] อ่านไฟล์จาก SeaweedFS ไม่สำเร็จ:', error.message);
    return res.status(502).json({ success: false, message: 'เชื่อมต่อพื้นที่จัดเก็บไฟล์ไม่สำเร็จ' });
  }
};

module.exports = { isNewsFile, saveNewsFile, deleteNewsFiles, downloadUrl, downloadNewsFile };
