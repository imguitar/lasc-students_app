const SIZE = 320;

/** ครอบตัดกึ่งกลางเป็นสี่เหลี่ยมจัตุรัสและย่อก่อนส่ง เพื่อไม่ให้บัญชีกลางเก็บไฟล์ใหญ่ */
export const squareAvatar = async (file) => {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('เปิดไฟล์รูปนี้ไม่ได้'); });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, SIZE, SIZE);
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
};
