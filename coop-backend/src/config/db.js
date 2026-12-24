const { Pool, types } = require('pg');
require('dotenv').config({ quiet: true });

// คงรูปแบบค่าที่ API ส่งออกอยู่เดิม: boolean เป็น 1/0, วันที่เป็น 'YYYY-MM-DD' (ไม่ผ่านเขตเวลา), count/numeric เป็นตัวเลข
types.setTypeParser(types.builtins.BOOL, (value) => (value === 't' ? 1 : 0));
types.setTypeParser(types.builtins.DATE, (value) => value);
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.NUMERIC, Number);

// ฐานเดียวกับ lasc-erp ใช้ชื่อตัวแปรเดียวกัน
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (PostgreSQL ของ lasc-erp)');
if (!/^postgres(ql)?:/.test(process.env.DATABASE_URL)) throw new Error('DATABASE_URL ต้องเป็น PostgreSQL (postgres://)');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX) || 10,
  application_name: 'lasc_coop',
  options: '-c timezone=Asia/Bangkok',
});
pool.on('error', (error) => console.error('[DB] idle client error:', error.message));

// คืน [rows, result] — SQL เป็น PostgreSQL ($1, $2, ...) และ result.rowCount คือจำนวนแถวที่ถูกเขียน
const run = async (client, text, params) => {
  const result = await client.query(text, params);
  return [result.rows, result];
};

// ทำหลายคำสั่งให้สำเร็จหรือยกเลิกพร้อมกัน: transaction(async (db) => { await db.query(...) })
const transaction = async (work) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await work({ query: (text, params) => run(client, text, params) });
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

// คำสั่งที่ประกอบแบบไดนามิกเขียน ? ตามลำดับค่าได้ แล้วแปลงเป็น $1, $2, ... ครั้งเดียวก่อนส่ง
const numbered = (sql) => { let n = 0; return sql.replace(/\?/g, () => `$${++n}`); };

const isUniqueViolation = (error) => error?.code === '23505';

module.exports = {
  query: (text, params) => run(pool, text, params),
  transaction,
  numbered,
  isUniqueViolation,
  end: () => pool.end(),
};
