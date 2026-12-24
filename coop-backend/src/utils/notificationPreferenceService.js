const pool = require('../config/db');

/**
 * การตั้งค่าแจ้งเตือนและบัญชี LINE ใช้ของกลางใน lasc-erp:
 * - notification.preferences (active / email / line) — ไม่มีแถว = เปิดทั้งหมด
 * - iam.provider_identities (provider = 'line') — ผูก/ยกเลิกที่หน้าบัญชีของ lasc-erp เท่านั้น
 */
const PREFERENCES_SQL = `
  SELECT u.id AS user_id, coalesce(p.active, true) AS active, coalesce(p.email, true) AS email, coalesce(p.line, true) AS line, l.subject, l.linked_at
  FROM iam.accounts u
  LEFT JOIN notification.preferences p ON p.account_id = u.id
  LEFT JOIN LATERAL (
    SELECT subject, linked_at FROM iam.provider_identities
    WHERE account_id = u.id AND provider = 'line' AND revoked_at IS NULL ORDER BY linked_at DESC LIMIT 1
  ) l ON true`;

const formatRow = (row) => ({
  userId: row?.user_id ?? null,
  email_enabled: row ? Boolean(row.active && row.email) : true,
  line_enabled: Boolean(row?.active && row.line && row.subject),
  line_user_id: row?.subject || null,
  line_linked_at: row?.linked_at || null,
});

const getUserPreferences = async (userId) => {
  if (!userId) return formatRow(null);
  const [rows] = await pool.query(`${PREFERENCES_SQL} WHERE u.id = $1`, [userId]);
  return formatRow(rows[0]);
};

const getPreferencesByEmail = async (email) => {
  if (!email) return formatRow(null);
  const [rows] = await pool.query(`${PREFERENCES_SQL} WHERE lower(u.email) = lower($1) OR u.username = $1 LIMIT 1`, [email]);
  return formatRow(rows[0]);
};

const updateUserPreferences = async (userId, { email_enabled, line_enabled }) => {
  const current = await getUserPreferences(userId);
  const email = email_enabled !== undefined ? Boolean(email_enabled) : current.email_enabled;
  const line = line_enabled !== undefined ? Boolean(line_enabled) : current.line_enabled;

  if (line_enabled && !current.line_user_id) {
    throw Object.assign(new Error('กรุณาเชื่อมต่อบัญชี LINE ก่อนเปิดใช้งานการแจ้งเตือนผ่าน LINE'), { statusCode: 400 });
  }

  // ยังไม่ผูก LINE: คงค่าเริ่มต้น line = true ไว้ เพื่อให้ผูกแล้วได้รับแจ้งเตือนทันทีเหมือนฝั่ง ERP
  await pool.query(
    `INSERT INTO notification.preferences (account_id, active, email, line) VALUES ($1, true, $2, $3)
     ON CONFLICT (account_id) DO UPDATE SET active = true, email = excluded.email, line = excluded.line, updated_at = now()`,
    [userId, email, current.line_user_id ? line : true]
  );
  return getUserPreferences(userId);
};

module.exports = { getUserPreferences, getPreferencesByEmail, updateUserPreferences };
