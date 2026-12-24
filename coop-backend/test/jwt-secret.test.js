const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../src/middlewares/auth');
const { getJwtSecret } = require('../src/config/jwt');

const OLD_FALLBACK = 'your_jwt_secret_key';
const setSecret = (coop, legacy) => {
  for (const [key, value] of [['COOP_JWT_SECRET', coop], ['JWT_SECRET', legacy]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
};
const verify = (token) => {
  let result = 'next';
  const res = { status(code) { result = code; return this; }, json() {} };
  authenticate({ headers: { authorization: `Bearer ${token}` } }, res, () => {});
  return result;
};

test('ไม่ตั้งค่าหรือเป็นค่าตัวอย่าง → ไม่มีค่าสำรอง และ token ที่ปลอมด้วยค่าเดิมถูกปฏิเสธ', () => {
  const forged = jwt.sign({ id: 1, role: 'admin' }, OLD_FALLBACK);
  for (const value of [undefined, '', '   ', OLD_FALLBACK, 'change_this_coop_secret']) {
    setSecret(value);
    assert.throws(getJwtSecret, /COOP_JWT_SECRET/);
    assert.equal(verify(forged), 401);
  }
  setSecret('a-real-random-value');
  assert.equal(verify(forged), 401);
});

test('ใช้เฉพาะ COOP_JWT_SECRET ไม่ใช้ JWT_SECRET แทน', () => {
  setSecret('primary-value', 'legacy-value');
  assert.equal(verify(jwt.sign({ id: 1 }, 'primary-value')), 'next');
  assert.equal(verify(jwt.sign({ id: 1 }, 'legacy-value')), 401);
  setSecret(undefined, 'legacy-value');
  assert.throws(getJwtSecret, /COOP_JWT_SECRET/);
  assert.equal(verify(jwt.sign({ id: 1 }, 'legacy-value')), 401);
});

test('เซิร์ฟเวอร์ไม่เริ่มทำงานถ้าไม่มีค่าลับ', () => {
  // cwd อยู่นอก repo เพื่อไม่ให้ dotenv โหลดไฟล์ .env ของเครื่อง
  const server = path.join(__dirname, '..', 'src', 'server.js');
  const run = spawnSync(process.execPath, [server], { cwd: os.tmpdir(), env: { PATH: process.env.PATH }, timeout: 15000, encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /COOP_JWT_SECRET/);
  assert.doesNotMatch(run.stdout, /Server is running/);
});
