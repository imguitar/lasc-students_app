const express = require('express');
const router = express.Router();
const newsEventController = require('../controllers/newsEvent.controller');
const { auth, authorize } = require('../middleware/auth');

router.get('/', auth, newsEventController.getAllNewsEvents);

// สิทธิ์จัดการข่าวตรวจใน controller (newsScope)
router.get('/manage', auth, newsEventController.getManagedNews);
router.post('/', auth, newsEventController.createNewsEvent);
router.get('/:id', auth, newsEventController.getNewsEventById);
router.put('/:id', auth, newsEventController.updateNewsEvent);
router.delete('/:id', auth, newsEventController.deleteNewsEvent);
router.patch('/:id/pin', auth, newsEventController.togglePin);

// Email notification routes (Admin only)
router.get('/:id/email-recipients', auth, authorize('admin'), newsEventController.getEventEmailRecipients);
router.post('/:id/send-email', auth, authorize('admin'), newsEventController.sendNewsEventEmailBatch);
router.get('/:id/email-history', auth, authorize('admin'), newsEventController.getNewsEventEmailHistory);
router.post('/:id/retry-failed-email', auth, authorize('admin'), newsEventController.retryFailedNewsEventEmail);

module.exports = router;

