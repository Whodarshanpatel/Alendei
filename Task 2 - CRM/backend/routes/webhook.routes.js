const express = require('express');
const webhookController = require('../controllers/webhook.controller');
const { verifyWebhookSignature } = require('../middleware/webhook.middleware');

const router = express.Router();

router.get('/payment/status', webhookController.getWebhookStatus);
router.get('/payment/events', webhookController.listPaymentEvents);
router.post('/payment', verifyWebhookSignature, webhookController.handlePaymentWebhook);

module.exports = router;
