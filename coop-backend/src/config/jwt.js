// ค่าลับสำหรับ sign/verify JWT ของระบบศูนย์ฝึก — ไม่มีค่าสำรองในโค้ดโดยเจตนา
// อ่านจาก COOP_JWT_SECRET ชื่อเดียว (ไม่ใช้ JWT_SECRET เพื่อไม่ให้ปนกับของระบบ profile)
const PLACEHOLDER = /^(your[_-]|change[_-]?(this|me)|example|placeholder|secret$|<)/i;

const getJwtSecret = () => {
  const secret = String(process.env.COOP_JWT_SECRET || '').trim();
  if (!secret) throw new Error('ยังไม่ได้ตั้งค่า COOP_JWT_SECRET');
  if (PLACEHOLDER.test(secret)) throw new Error('COOP_JWT_SECRET ยังเป็นค่าตัวอย่าง กรุณาตั้งเป็นค่าสุ่ม');
  return secret;
};

module.exports = { getJwtSecret };
