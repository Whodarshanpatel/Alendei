const express = require('express');
const webhookLogController = require('../controllers/webhookLog.controller');
const { validateListDeliveryLogsQuery } = require('../middleware/webhook.validator');

const router = express.Router();

router.get('/', validateListDeliveryLogsQuery, webhookLogController.listDeliveryLogs);
router.get('/event/:eventId', validateListDeliveryLogsQuery, webhookLogController.getDeliveryLogsByEvent);
router.get('/:id', webhookLogController.getDeliveryLogById);
router.post('/:id/retry', webhookLogController.retryDeliveryLog);

module.exports = router;
