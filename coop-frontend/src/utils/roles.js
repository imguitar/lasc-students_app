/** บทบาทในระบบฝึกประสบการณ์ (กำหนดที่หน้าสิทธิ์การใช้งานของ LASC ERP) ใช้เลือกเมนูและหน้าเท่านั้น สิทธิ์จริงตรวจที่ backend ทุกคำขอ */
export const roleOf = (user) => String(user?.role || '').toLowerCase();

export const readRole = () => {
  try { return roleOf(JSON.parse(localStorage.getItem('user'))); } catch { return ''; }
};

/** สำนักงาน: ผู้ดูแลระบบ หรือเจ้าหน้าที่จัดการคำร้อง ใช้หน้าคำร้องชุดเดียวกัน */
export const isOffice = (role) => role === 'admin' || role === 'staff';

export const roleLabel = (role) => {
  if (role === 'admin') return 'ผู้ดูแลระบบ';
  if (role === 'staff') return 'เจ้าหน้าที่จัดการคำร้อง';
  if (role === 'advisor' || role === 'teacher') return 'อาจารย์ที่ปรึกษา';
  return 'นักศึกษา';
};

export const roleHome = (role) => {
  if (isOffice(role)) return '/admin-dashboard';
  if (role === 'advisor' || role === 'teacher') return '/advisor-dashboard';
  return '/dashboard';
};

const STAFF_PAGES = ['requests', 'relocations', 'notifications', 'profile', 'settings'];

/** เจ้าหน้าที่จัดการคำร้องเปิดได้เฉพาะหน้างานคำร้องของ /admin-dashboard */
export const staffMayOpen = (pathname) => {
  const [root, page] = pathname.split('/').filter(Boolean);
  return root !== 'admin-dashboard' || !page || STAFF_PAGES.includes(page);
};
