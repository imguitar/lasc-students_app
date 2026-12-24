import { useMemo } from 'react';
import PageHeader from '../PageHeader';

/**
 * Page Header สำหรับหน้านักศึกษา — ใช้ component กลาง PageHeader เดียวกับทุกบทบาท
 * พร้อมเติมป้ายผู้ใช้ "ชื่อ-นามสกุล (รหัสนักศึกษา)" ทางขวาอัตโนมัติ
 */
const readIdentity = () => {
  try {
    const u = JSON.parse(localStorage.getItem('user') || 'null') || {};
    const code = String(u.student_code || u.studentId || u.username || '').trim();
    const name = String(u.full_name || u.name || '').trim() || code || 'นักศึกษา';
    return { name, code };
  } catch {
    return { name: 'นักศึกษา', code: '' };
  }
};

const StudentPageHeader = ({ icon, title, subtitle, right }) => {
  const { name, code } = useMemo(() => readIdentity(), []);
  const label = code && name !== code ? `${name} (${code})` : name;

  return <PageHeader icon={icon} title={title} subtitle={subtitle} pill={label} right={right} />;
};

export default StudentPageHeader;
