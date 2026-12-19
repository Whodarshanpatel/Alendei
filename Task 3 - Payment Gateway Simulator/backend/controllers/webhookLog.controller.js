const env = require('../config/env');
const webhookEngine = require('../services/webhookEngine.service');

const listDeliveryLogs = async (req, res, next) => {
  try {
    const result = await webhookEngine.listDeliveryLogs(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
      meta: {
        maxAttempts: env.webhookMaxRetries
      }
    });
  } catch (err) {
    next(err);
  }
};

const getDeliveryLogById = async (req, res, next) => {
  try {
    const log = await webhookEngine.getDeliveryLogById(req.params.id);
    res.status(200).json({
      success: true,
      data: log
    });
  } catch (err) {
    next(err);
  }
};

const getDeliveryLogsByEvent = async (req, res, next) => {
  try {
    const result = await webhookEngine.getDeliveryLogsByEvent(req.params.eventId, req.query);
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
    const log = await webhookEngine.retryDeliveryLog(req.params.id);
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
  listDeliveryLogs,
  getDeliveryLogById,
  getDeliveryLogsByEvent,
  retryDeliveryLog
};
