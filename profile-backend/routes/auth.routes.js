const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { auth } = require('../middleware/auth');
const { ownAccount } = require('../utils/erp');

// บัญชี รหัสผ่าน และการเข้าสู่ระบบอยู่ที่ lasc-erp ระบบนี้ใช้เซสชันเดียวกัน
router.get('/login', authController.login);
router.post('/logout', authController.logout);
router.get('/me', auth, authController.getMe);

// ข้อมูลติดต่อ รูป และรหัสผ่านของบัญชีตนเอง: บันทึกที่บัญชีกลางของ lasc-erp
router.get('/contact', auth, ownAccount.getContact);
router.patch('/contact', auth, ownAccount.updateContact);
router.post('/password', auth, ownAccount.changePassword);
router.put('/avatar', auth, ownAccount.setAvatar);
router.delete('/avatar', auth, ownAccount.removeAvatar);

module.exports = router;
