/**
 * ข้อมูลติดต่อ ข้อมูลส่วนบุคคล เกรดเฉลี่ย และผลประเมินฝึกงานของนักศึกษา/ศิษย์เก่า เห็นได้เฉพาะเจ้าของ แอดมิน และอาจารย์
 * ผู้ชมคนอื่น (รวมถึงบทบาทที่ไม่รู้จัก) ได้เฉพาะข้อมูลสาธารณะ โดยฟิลด์เหล่านี้จะไม่อยู่ใน response เลย
 */
const PRIVATE_FIELDS = new Set(['email', 'phone', 'birth_date', 'address', 'addresses', 'contact_info']);
const PRIVATE_EDUCATION = ['gpa'];
const PRIVATE_INTERNSHIP = ['evaluation_score', 'evaluation_status'];

const canSeePrivate = (viewer, studentId) =>
  ['admin', 'advisor'].includes(viewer.role) || (Boolean(studentId) && viewer.student_id === studentId);

const rowsVisibleTo = (viewer, studentId, rows, hidden) => (canSeePrivate(viewer, studentId)
  ? rows
  : rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !hidden.includes(key)))));
const educationsVisibleTo = (viewer, studentId, rows) => rowsVisibleTo(viewer, studentId, rows, PRIVATE_EDUCATION);
const internshipsVisibleTo = (viewer, studentId, rows) => rowsVisibleTo(viewer, studentId, rows, PRIVATE_INTERNSHIP);

const visibleTo = (viewer, studentId, record) => {
  if (canSeePrivate(viewer, studentId)) return record;
  const shown = Object.fromEntries(Object.entries(record).filter(([key]) => !PRIVATE_FIELDS.has(key)));
  if (shown.user) shown.user = { id: shown.user.id, role: shown.user.role, isActive: shown.user.isActive };
  if (shown.internships) shown.internships = internshipsVisibleTo(viewer, studentId, shown.internships);
  return shown;
};

module.exports = { visibleTo, educationsVisibleTo, internshipsVisibleTo };
