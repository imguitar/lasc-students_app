const express = require('express');
const router = express.Router();
const advisorController = require('../controllers/advisor.controller');
const { auth, authorize } = require('../middleware/auth');
const { managedInErp } = require('../utils/erp');

router.get('/', auth, advisorController.getAllAdvisors);
router.get('/:id', auth, advisorController.getAdvisor);
router.post('/', auth, authorize('admin'), managedInErp('ข้อมูลอาจารย์'));
router.put('/:id', auth, authorize('admin'), managedInErp('ข้อมูลอาจารย์'));
router.delete('/:id', auth, authorize('admin'), managedInErp('ข้อมูลอาจารย์'));

module.exports = router;
