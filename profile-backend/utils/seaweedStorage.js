const path = require('node:path');

/**
 * ที่เก็บไฟล์ SeaweedFS ผ่าน Filer API (วิธีเดียวกับ coop-backend/src/utils/seaweedStorage.js; แต่ละ backend แยก deploy จึงใช้ไฟล์ร่วมกันไม่ได้)
 * ยังไม่ตั้ง SEAWEED_FILER_URL หรือเชื่อมต่อไม่ได้: ผู้เรียกเก็บลง /uploads แทน
 */
const FILER_URL = (process.env.SEAWEED_FILER_URL || '').trim().replace(/\/+$/, '');
const BUCKET = (process.env.SEAWEED_PROFILE_PREFIX || 'profile').trim().replace(/^\/+|\/+$/g, '') || 'profile';
const TIMEOUT_MS = Number(process.env.SEAWEED_TIMEOUT_MS) || 15000;

const isSeaweedConfigured = () => /^https?:\/\//i.test(FILER_URL);
const request = (key, method, options = {}) =>
  fetch(`${FILER_URL}/${[BUCKET, ...key.split('/')].map(encodeURIComponent).join('/')}`, { method, signal: AbortSignal.timeout(TIMEOUT_MS), ...options });

const putObject = async (key, buffer, contentType) => {
  const res = await request(key, 'PUT', { headers: { 'Content-Type': contentType, 'Content-Length': String(buffer.length) }, body: buffer });
  if (!res.ok) throw new Error(`SeaweedFS upload failed (${res.status})`);
};
const getObject = (key, range) => request(key, 'GET', { headers: /^bytes=\d*-\d*$/.test(range || '') ? { Range: range } : {} });
const deleteObject = (key) => request(key, 'DELETE');

/** RFC 5987: ชื่อไฟล์ภาษาไทยใช้ได้ทั้ง iOS Safari และ Android Chrome */
const contentDisposition = (filename, inline) => {
  const clean = path.basename(String(filename).replace(/[\r\n"\\/]/g, '_')).trim() || 'download';
  const ext = path.extname(clean);
  const ascii = `${path.basename(clean, ext).replace(/[^\x20-\x7E]|[;%]/g, '_')}${ext.replace(/[^.a-zA-Z0-9]/g, '')}`;
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
};

module.exports = { isSeaweedConfigured, putObject, getObject, deleteObject, contentDisposition };
