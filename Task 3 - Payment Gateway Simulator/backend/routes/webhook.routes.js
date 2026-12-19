const express = require('express');
const webhookController = require('../controllers/webhook.controller');
const {
  validateCreateWebhook,
  validateUpdateWebhook,
  validateListWebhooksQuery,
  validateListDeliveryLogsQuery,
  validateListWebhookEventsQuery
} = require('../middleware/webhook.validator');

const router = express.Router();

router.post('/', validateCreateWebhook, webhookController.createWebhook);
router.get('/', validateListWebhooksQuery, webhookController.listWebhooks);
router.get('/events', validateListWebhookEventsQuery, webhookController.listWebhookEvents);
router.get('/logs', validateListDeliveryLogsQuery, webhookController.listDeliveryLogs);
router.post('/logs/:logId/retry', webhookController.retryDeliveryLog);
router.get('/:id/logs', validateListDeliveryLogsQuery, webhookController.getWebhookDeliveryLogs);
router.get('/:id', webhookController.getWebhookById);
router.put('/:id', validateUpdateWebhook, webhookController.updateWebhook);
router.delete('/:id', webhookController.deleteWebhook);

module.exports = router;
