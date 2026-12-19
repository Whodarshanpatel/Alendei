const webhookService = require('../services/webhook.service');
const realtimeService = require('../services/realtime.service');

/**
 * GET /api/webhooks/payment/status - Exposes supported webhook events and signature status.
 */
const getWebhookStatus = (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Payment webhook receiver is active and ready',
    data: webhookService.getWebhookCapabilities()
  });
};

/**
 * POST /api/webhooks/payment - Processes signed Payment Gateway Simulator events.
 */
const handlePaymentWebhook = async (req, res, next) => {
  try {
    const result = await webhookService.processPaymentWebhook(req.body);
    if (!result.duplicate) {
      realtimeService.broadcast('crm.updated', {
        action: 'customer.paymentUpdated',
        customerId: result.customerId,
        eventType: result.eventType,
        eventId: result.eventId
      });
    }
    res.status(200).json({
      success: true,
      message: result.duplicate
        ? 'Duplicate webhook event ignored'
        : `Processed ${result.eventType} for customer ${result.customerId}`,
      data: result
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/webhooks/payment/events - Lists stored payment event history.
 */
const listPaymentEvents = async (req, res, next) => {
  try {
    const events = await webhookService.listPaymentEvents(req.query);
    res.status(200).json({
      success: true,
      data: events
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getWebhookStatus,
  handlePaymentWebhook,
  listPaymentEvents
};
