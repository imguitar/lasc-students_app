const pool = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const { visibleStudents } = require('./oversight');
const { sendError } = require('./helpers');

/**
 * สิทธิ์เปิดไฟล์อัปโหลด — แหล่งเดียวที่ใช้ทั้ง /uploads และ /api/files/download
 * key = path ใต้ uploads/ (เช่น relocations/x.pdf) หรือ object key ของ SeaweedFS (เช่น private/documents/x.pdf)
 * เปิดสาธารณะเฉพาะรูปแบนเนอร์/ข่าว นอกนั้นเป็นเอกสารส่วนตัวทั้งหมด รวมถึงโฟลเดอร์ที่เพิ่มในอนาคต
 */
const isPublicFile = (key) => /^(banners|public)\//.test(key);

// ค่าในฐานเก็บเป็น '/uploads/<key>', '<key>', URL เต็มของระบบเดิม หรือ '/api/files/download?key=<key>&...' ($1 = '/' + key, $2 = '&key=<key ที่ encode แล้ว>&')
const isFile = (column) => `(right('/' || ${column}, length($1::text)) = $1::text OR strpos(replace(${column}, '?', '&') || '&', $2::text) > 0)`;
const fileParams = (key) => [`/${key}`, `&key=${encodeURIComponent(key)}&`];
const RELOCATION_FILES = ['return_letter_file', 'acceptance_proof_file', 'new_request_letter_file', 'new_acceptance_letter_file', 'new_dispatch_letter_file'];

const ownsFile = async (key, studentIds) => {
  const [rows] = await pool.query(
    `SELECT 1 FROM coop.internships i WHERE i.student_id = ANY($3) AND (
       ${isFile("(i.details #>> '{acceptanceDocument,url}')")} OR ${isFile("(i.dispatch_letter ->> 'url')")}
       OR EXISTS (SELECT 1 FROM coop.supervision_documents d JOIN coop.supervisions v ON v.id = d.supervision_id WHERE v.internship_id = i.id AND ${isFile('d.url')})
       OR EXISTS (SELECT 1 FROM coop.relocation_requests rr WHERE rr.internship_id = i.id AND (${RELOCATION_FILES.map((column) => isFile(`rr.${column}`)).join(' OR ')}))
     ) LIMIT 1`,
    [...fileParams(key), studentIds]
  );
  return Boolean(rows[0]);
};

// ผู้ถือลิงก์สาธารณะ (บริษัท/คณบดี) ไม่มีบัญชี: เปิดได้เฉพาะเอกสารที่หน้าของลิงก์นั้นแสดง
const tokenOpensFile = async (key, token) => {
  const [rows] = await pool.query(
    `SELECT 1 FROM coop.relocation_requests rr
      WHERE ($3 IN (rr.company_token, rr.dean_token) AND ${isFile('rr.return_letter_file')})
         OR (rr.acceptance_token = $3 AND ${isFile('rr.new_request_letter_file')})
     UNION ALL
     SELECT 1 FROM coop.internships i
      WHERE i.details ->> 'companyResponseToken' = $3 AND (i.details ->> 'companyResponseTokenExpiresAt')::timestamptz > now()
        AND ${isFile("(i.details #>> '{acceptanceDocument,url}')")}
     LIMIT 1`,
    [...fileParams(key), token]
  );
  return Boolean(rows[0]);
};

const requireFileAccess = async (req, res, key, next) => {
  if (isPublicFile(key)) return next();
  try {
    const { token } = req.query;
    if (typeof token === 'string' && token && await tokenOpensFile(key, token)) return next();
  } catch (error) {
    return sendError(res, error);
  }
  return authenticate(req, res, async () => {
    try {
      const visible = await visibleStudents(req.user);
      if (visible && !(await ownsFile(key, visible))) {
        return res.status(403).json({ success: false, message: 'คุณไม่มีสิทธิ์เปิดเอกสารนี้' });
      }
    } catch (error) {
      return sendError(res, error);
    }
    return next();
  });
};

module.exports = { isPublicFile, requireFileAccess };
