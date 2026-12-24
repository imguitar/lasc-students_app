/**
 * ลบคำร้องพร้อมข้อมูลที่ผูกอยู่ในธุรกรรมเดียว
 * คำร้องที่มีการนิเทศยืนยันแล้วลบไม่ได้ เพราะเป็นหลักฐานชั่วโมงที่ใช้ประเมินอาจารย์ใน lasc-erp
 */
const deleteInternships = async (db, ids) => {
  if (!ids.length) return;
  const [confirmed] = await db.query("SELECT 1 FROM coop.supervisions WHERE internship_id = ANY($1) AND status = 'confirmed' LIMIT 1", [ids]);
  if (confirmed.length) {
    throw Object.assign(new Error('คำร้องนี้มีการนิเทศที่ยืนยันชั่วโมงแล้ว จึงลบไม่ได้ (ต้องยกเลิกการยืนยันก่อน)'), { statusCode: 409 });
  }
  await db.query('UPDATE coop.daily_checkins SET internship_id = NULL WHERE internship_id = ANY($1)', [ids]);
  await db.query('DELETE FROM coop.relocation_requests WHERE internship_id = ANY($1)', [ids]);
  await db.query('DELETE FROM coop.supervisions WHERE internship_id = ANY($1)', [ids]);
  await db.query('DELETE FROM coop.internships WHERE id = ANY($1)', [ids]); // แบบประเมินลบตามด้วย ON DELETE CASCADE
};

module.exports = { deleteInternships };
