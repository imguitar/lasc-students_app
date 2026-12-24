import api from '../api/axios';
import { getProfileUrl, loadSessionUser } from './sso';

/** ข้อมูลติดต่อ รูป และรหัสผ่านของบัญชีตนเอง (บันทึกที่บัญชีกลางของ LASC ERP ผ่าน coop-backend) */
export const getContact = async () => (await api.get('/auth/contact')).data.data;

export const saveContact = async (fields, expectedVersion) => {
  const { data } = await api.patch('/auth/contact', { ...fields, expectedVersion });
  await loadSessionUser();
  return data.data;
};

export const changePassword = (currentPassword, newPassword) => api.post('/auth/password', { currentPassword, newPassword });

export const removeAvatar = async () => {
  await api.delete('/auth/avatar');
  await loadSessionUser();
};

const AVATAR_SIZE = 320;

/** ครอบตัดกึ่งกลางเป็นสี่เหลี่ยมจัตุรัสและย่อก่อนส่ง เพื่อไม่ให้ทะเบียนกลางเก็บไฟล์ใหญ่ */
export const saveAvatar = async (file) => {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('รองรับเฉพาะไฟล์รูป JPG, PNG หรือ WebP');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('เปิดไฟล์รูปนี้ไม่ได้'); });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bitmap.close();
  const { data } = await api.put('/auth/avatar', { dataUrl: canvas.toDataURL('image/jpeg', 0.85) });
  await loadSessionUser();
  return data.data.avatar;
};

/** รูปที่อัปโหลดจากระบบฐานข้อมูลนักศึกษาเก็บเป็น /uploads/... ของระบบนั้น; รูปสำเร็จรูปของ ERP (preset:) ไม่มีไฟล์ให้แสดง */
export const avatarUrl = (value) => {
  if (!value || value.startsWith('preset:')) return null;
  return /^(https?:|data:image\/)/i.test(value) ? value : `${getProfileUrl().replace(/\/+$/, '')}/${value.replace(/^\/+/, '')}`;
};

export const errorMessage = (error, fallback) => error.response?.data?.message || (error.response ? fallback : error.message) || fallback;
