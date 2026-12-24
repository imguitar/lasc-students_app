// ค่าลับสำหรับ sign/verify JWT ของระบบศูนย์ฝึก — ไม่มีค่าสำรองในโค้ดโดยเจตนา
// COOP_JWT_SECRET คือชื่อหลัก; JWT_SECRET รองรับไว้สำหรับ .env เดิมที่ใช้ชื่อเก่า
const PLACEHOLDER = /^(your[_-]|change[_-]?(this|me)|example|placeholder|secret$|<)/i;

const getJwtSecret = () => {
  const secret = String(process.env.COOP_JWT_SECRET || process.env.JWT_SECRET || '').trim();
  if (!secret) throw new Error('ยังไม่ได้ตั้งค่า COOP_JWT_SECRET');
  if (PLACEHOLDER.test(secret)) throw new Error('COOP_JWT_SECRET ยังเป็นค่าตัวอย่าง กรุณาตั้งเป็นค่าสุ่ม');
  return secret;
};

module.exports = { getJwtSecret };
