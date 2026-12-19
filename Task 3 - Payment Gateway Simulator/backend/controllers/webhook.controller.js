const webhookService = require('../services/webhook.service');
const webhookEngine = require('../services/webhookEngine.service');

const createWebhook = async (req, res, next) => {
  try {
    const webhook = await webhookService.createWebhook(req.body);
    res.status(201).json({
      success: true,
      message:
        'Webhook configuration registered successfully. Store the signingSecret securely; it will not be shown again in GET requests.',
      data: webhook
    });
  } catch (err) {
    next(err);
  }
};

const listWebhooks = async (req, res, next) => {
  try {
    const result = await webhookService.listWebhooks(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (err) {
    next(err);
  }
};

const getWebhookById = async (req, res, next) => {
  try {
    const webhook = await webhookService.getWebhookById(req.params.id);
    res.status(200).json({
      success: true,
      data: webhook
    });
  } catch (err) {
    next(err);
  }
};

const updateWebhook = async (req, res, next) => {
  try {
    const webhook = await webhookService.updateWebhook(req.params.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Webhook configuration updated successfully',
      data: webhook
    });
  } catch (err) {
    next(err);
  }
};

const deleteWebhook = async (req, res, next) => {
  try {
    const deleted = await webhookService.deleteWebhook(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Webhook configuration deleted successfully',
      data: deleted
    });
  } catch (err) {
    next(err);
  }
};

const listWebhookEvents = async (req, res, next) => {
  try {
    const result = await webhookEngine.listWebhookEvents(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (err) {
    next(err);
  }
};

const listDeliveryLogs = async (req, res, next) => {
  try {
    const result = await webhookEngine.listDeliveryLogs(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (err) {
    next(err);
  }
};

const getWebhookDeliveryLogs = async (req, res, next) => {
  try {
    const result = await webhookEngine.getDeliveryLogsByWebhook(req.params.id, req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (err) {
    next(err);
  }
};

const retryDeliveryLog = async (req, res, next) => {
  try {
    const log = await webhookEngine.retryDeliveryLog(req.params.logId);
    res.status(200).json({
      success: true,
      message:
        log.deliveryStatus === 'Success'
          ? 'Webhook delivery retry succeeded'
          : 'Webhook delivery retry attempted and failed',
      data: log
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createWebhook,
  listWebhooks,
  getWebhookById,
  updateWebhook,
  deleteWebhook,
  listWebhookEvents,
  listDeliveryLogs,
  getWebhookDeliveryLogs,
  retryDeliveryLog
};
