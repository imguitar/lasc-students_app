/** ตัวเลือกของข่าว ต้องตรงกับที่ profile-backend/utils/newsInput.js ยอมรับ */
export const NEWS_CATEGORIES = ['ประชาสัมพันธ์', 'ฝึกประสบการณ์วิชาชีพ', 'กิจกรรม', 'วิชาการ', 'ศิษย์เก่า', 'ด่วน'];

export const NEWS_SYSTEMS = [
  { value: 'profile', label: 'แสดงในระบบฐานข้อมูลนักศึกษา', short: 'ฐานข้อมูลนักศึกษา' },
  { value: 'coop', label: 'แสดงในระบบฝึกประสบการณ์วิชาชีพ', short: 'ฝึกประสบการณ์วิชาชีพ' },
];

export const NEWS_ROLES = [
  { value: 'all', label: 'ทุกคน' },
  { value: 'student', label: 'นักศึกษา' },
  { value: 'advisor', label: 'อาจารย์' },
  { value: 'alumni', label: 'ศิษย์เก่า' },
  { value: 'staff', label: 'เจ้าหน้าที่' },
];

export const NEWS_TARGETS = [
  { value: 'all', label: 'ทุกคณะและสาขาวิชา' },
  { value: 'faculty', label: 'เฉพาะคณะ' },
  { value: 'department', label: 'เฉพาะสาขาวิชา' },
  { value: 'year', label: 'เฉพาะชั้นปี' },
  { value: 'department_year', label: 'เฉพาะสาขาวิชาและชั้นปี' },
];

export const NEWS_STATUSES = [
  { value: 'published', label: 'กำลังเผยแพร่' },
  { value: 'scheduled', label: 'ตั้งเวลาไว้' },
  { value: 'expired', label: 'หมดอายุแล้ว' },
  { value: 'draft', label: 'แบบร่าง' },
  { value: 'archived', label: 'เก็บถาวร' },
];

/** สถานะที่ผู้ใช้เห็นจริง: ข่าวที่เผยแพร่แล้วอาจยังไม่ถึงเวลาหรือหมดอายุ */
export const newsStatus = ({ status, publish_at, expire_at }, now = Date.now()) => {
  if (status !== 'published') return status || 'draft';
  if (publish_at && new Date(publish_at) > now) return 'scheduled';
  if (expire_at && new Date(expire_at) <= now) return 'expired';
  return 'published';
};
export const statusLabel = (value) => NEWS_STATUSES.find((item) => item.value === value)?.label || value;

export const systemsLabel = (systems) => NEWS_SYSTEMS.filter((item) => systems?.includes(item.value)).map((item) => item.short).join(' + ');

/** ข้อความล้วนจาก HTML สำหรับการ์ดข่าว (DOMParser ไม่รันสคริปต์และไม่โหลดรูป) */
export const plainText = (html) => (new DOMParser().parseFromString((html || '').replace(/<\/(p|h\d|li|blockquote)>|<br\s*\/?>/gi, '$& '), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();

export const errorMessage = (error, fallback) => error?.response?.data?.message || fallback;
