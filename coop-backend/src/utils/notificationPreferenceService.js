const crypto = require('crypto');
const pool = require('../config/db');

let tableReady = null;

/**
 * สร้างตาราง user_notification_preferences แบบ idempotent (Backward-Compatible)
 * ค่าเริ่มต้น: email_enabled = 1, line_enabled = 0
 */
const ensurePreferencesTable = () => {
  if (!tableReady) {
    tableReady = pool.query(`
      CREATE TABLE IF NOT EXISTS user_notification_preferences (
        id INT NOT NULL AUTO_INCREMENT,
        user_id INT NOT NULL,
        email_enabled TINYINT(1) NOT NULL DEFAULT 1,
        line_enabled TINYINT(1) NOT NULL DEFAULT 0,
        line_user_id VARCHAR(128) DEFAULT NULL,
        line_linked_at DATETIME(3) DEFAULT NULL,
        line_link_code VARCHAR(32) DEFAULT NULL,
        line_link_expires_at DATETIME(3) DEFAULT NULL,
        preferences_json JSON DEFAULT NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY unq_user_notif_pref_user_id (user_id),
        KEY idx_user_notif_pref_line_user_id (line_user_id),
        KEY idx_user_notif_pref_link_code (line_link_code)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
};

ensurePreferencesTable().catch(() => {});

const DEFAULT_PREFERENCES = {
  email_enabled: true,
  line_enabled: false,
  line_user_id: null,
  line_linked_at: null,
  preferences_json: null,
};

const formatRow = (row) => {
  if (!row) return { ...DEFAULT_PREFERENCES };
  return {
    email_enabled: row.email_enabled === undefined ? true : Boolean(row.email_enabled),
    line_enabled: Boolean(row.line_enabled),
    line_user_id: row.line_user_id || null,
    line_linked_at: row.line_linked_at || null,
    line_link_code: row.line_link_code || null,
    line_link_expires_at: row.line_link_expires_at || null,
    preferences_json: row.preferences_json || null,
  };
};

const getUserPreferences = async (userId) => {
  if (!userId) return { ...DEFAULT_PREFERENCES };
  await ensurePreferencesTable();
  const [rows] = await pool.query(
    'SELECT * FROM user_notification_preferences WHERE user_id = ? LIMIT 1',
    [userId]
  );
  return formatRow(rows[0]);
};

const getPreferencesByEmail = async (email) => {
  if (!email) return { userId: null, ...DEFAULT_PREFERENCES };
  await ensurePreferencesTable();
  const [rows] = await pool.query(
    `SELECT u.id AS uid, p.*
     FROM \`user\` u
     LEFT JOIN user_notification_preferences p ON p.user_id = u.id
     WHERE u.email = ? OR u.username = ?
     LIMIT 1`,
    [email, email]
  );
  if (!rows[0]) return { userId: null, ...DEFAULT_PREFERENCES };
  return { userId: rows[0].uid, ...formatRow(rows[0].user_id ? rows[0] : null) };
};

const updateUserPreferences = async (userId, { email_enabled, line_enabled }) => {
  await ensurePreferencesTable();
  const current = await getUserPreferences(userId);
  const nextEmail = email_enabled !== undefined ? Boolean(email_enabled) : current.email_enabled;
  const nextLine = line_enabled !== undefined ? Boolean(line_enabled) : current.line_enabled;

  if (nextLine && !current.line_user_id) {
    const err = new Error('กรุณาเชื่อมต่อบัญชี LINE ก่อนเปิดใช้งานการแจ้งเตือนผ่าน LINE');
    err.statusCode = 400;
    throw err;
  }

  await pool.query(
    `INSERT INTO user_notification_preferences (user_id, email_enabled, line_enabled)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       email_enabled = VALUES(email_enabled),
       line_enabled = VALUES(line_enabled)`,
    [userId, nextEmail ? 1 : 0, nextLine ? 1 : 0]
  );

  return getUserPreferences(userId);
};

const generateLineLinkCode = async (userId) => {
  await ensurePreferencesTable();
  const code = `LASC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await pool.query(
    `INSERT INTO user_notification_preferences (user_id, email_enabled, line_enabled, line_link_code, line_link_expires_at)
     VALUES (?, 1, 0, ?, ?)
     ON DUPLICATE KEY UPDATE
       line_link_code = VALUES(line_link_code),
       line_link_expires_at = VALUES(line_link_expires_at)`,
    [userId, code, expiresAt]
  );

  return { code, expiresAt };
};

const linkLineAccountByCode = async (code, lineUserId) => {
  if (!code || !lineUserId) return { ok: false, reason: 'invalid_input' };
  await ensurePreferencesTable();
  const normalized = String(code).trim().toUpperCase();

  const [rows] = await pool.query(
    'SELECT user_id, line_link_expires_at FROM user_notification_preferences WHERE line_link_code = ? LIMIT 1',
    [normalized]
  );
  const row = rows[0];
  if (!row) return { ok: false, reason: 'not_found' };
  if (!row.line_link_expires_at || new Date(row.line_link_expires_at) < new Date()) {
    return { ok: false, reason: 'expired' };
  }

  // ยกเลิกการผูก line_user_id เดิมของบัญชีอื่น (ถ้ามี) เพื่อป้องกันซ้ำ
  await pool.query(
    'UPDATE user_notification_preferences SET line_user_id = NULL, line_linked_at = NULL, line_enabled = 0 WHERE line_user_id = ? AND user_id != ?',
    [lineUserId, row.user_id]
  );

  await pool.query(
    `UPDATE user_notification_preferences
     SET line_user_id = ?, line_linked_at = NOW(3), line_enabled = 1, line_link_code = NULL, line_link_expires_at = NULL
     WHERE user_id = ?`,
    [lineUserId, row.user_id]
  );

  return { ok: true, userId: row.user_id };
};

const unlinkLineAccount = async (userId) => {
  await ensurePreferencesTable();
  await pool.query(
    `UPDATE user_notification_preferences
     SET line_user_id = NULL, line_linked_at = NULL, line_enabled = 0, line_link_code = NULL, line_link_expires_at = NULL
     WHERE user_id = ?`,
    [userId]
  );
  return getUserPreferences(userId);
};

module.exports = {
  ensurePreferencesTable,
  getUserPreferences,
  getPreferencesByEmail,
  updateUserPreferences,
  generateLineLinkCode,
  linkLineAccountByCode,
  unlinkLineAccount,
};
