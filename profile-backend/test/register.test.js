process.env.JWT_SECRET = 'test-only-secret';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const created = [];
const id = require.resolve('../prismaClient');
require.cache[id] = { id, filename: id, loaded: true, exports: { user: { findFirst: async () => null, create: async ({ data }) => { created.push(data); return { id: 1, ...data }; } } } };
const { register } = require('../controllers/auth.controller');

test('POST /auth/register: role และสถานะจาก body ไม่มีผล ได้ student เสมอ', async () => {
  for (const extra of [{ role: 'admin', isActive: false, id: 999 }, { role: 'advisor' }, {}]) {
    let status; let body;
    const res = { status(code) { status = code; return this; }, json(data) { body = data; } };
    await register({ body: { username: 'u', email: 'u@x.test', password: 'pass1234', ...extra } }, res);
    assert.equal(status, 201);
    assert.equal(body.data.user.role, 'student');
    const data = created.at(-1);
    assert.equal(data.role, 'student');
    assert.ok(!('isActive' in data) && !('id' in data));
  }
});
