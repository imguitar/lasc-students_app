const { randomUUID } = require('node:crypto');
const pool = require('../config/db');
const { COOP_USERS } = require('../config/sources');

// การแจ้งเตือนทุกระบบอยู่ในกล่องเดียวของ lasc-erp (notification.inbox) แยกระบบด้วยคำนำหน้า type
const TYPE_PREFIX = 'coop:';

// สร้างการแจ้งเตือนให้ user คนเดียว — การล้มเหลวต้องไม่ทำให้ Business Logic หลักพัง
// จึง catch error ไว้ในตัวเองและคืน null แทนการ throw
const createNotification = async ({ userId, type, title, message = null, link = null, requestId = null }) => {
  if (!userId || !type || !title) return null;
  try {
    const [[row]] = await pool.query(
      `INSERT INTO notification.inbox (id, account_id, type, title, message, link_path, reference_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [randomUUID(), userId, TYPE_PREFIX + type, title, message || '', link, requestId === null || requestId === undefined ? null : String(requestId)]
    );
    return row.id;
  } catch (error) {
    console.error('[Notification] สร้างการแจ้งเตือนไม่สำเร็จ:', error.message);
    return null;
  }
};

const findUserIdByUsername = async (identifier) => {
  if (!identifier) return null;
  try {
    const [rows] = await pool.query(`SELECT id FROM ${COOP_USERS} u WHERE username = $1 OR student_code = $1 LIMIT 1`, [String(identifier)]);
    return rows[0]?.id || null;
  } catch (error) {
    console.error('[Notification] ค้นหาผู้ใช้ไม่สำเร็จ:', error.message);
    return null;
  }
};

const findUserIdsByRole = async (...roles) => {
  try {
    const [rows] = await pool.query(`SELECT id FROM ${COOP_USERS} u WHERE role = ANY($1) AND is_active`, [roles]);
    return rows.map((row) => row.id);
  } catch (error) {
    console.error('[Notification] ค้นหารายชื่อผู้ใช้ตามบทบาทไม่สำเร็จ:', error.message);
    return [];
  }
};

module.exports = { TYPE_PREFIX, createNotification, findUserIdByUsername, findUserIdsByRole };
