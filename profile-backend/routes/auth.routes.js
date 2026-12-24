const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { auth } = require('../middleware/auth');

// บัญชี รหัสผ่าน และการเข้าสู่ระบบอยู่ที่ lasc-erp ระบบนี้ใช้เซสชันเดียวกัน
router.get('/login', authController.login);
router.post('/logout', authController.logout);
router.get('/me', auth, authController.getMe);

module.exports = router;
