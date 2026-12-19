const axios = require('axios');
const mongoose = require('mongoose');
const env = require('../config/env');
const { WebhookConfiguration, SUPPORTED_WEBHOOK_EVENTS } = require('../models/WebhookConfiguration');
const { WebhookEvent } = require('../models/WebhookEvent');
const { WebhookDeliveryLog } = require('../models/WebhookDeliveryLog');
const { AppError } = require('../middleware/error.middleware');
const { generateEventId, generateDeliveryLogId } = require('../utils/idGenerator.util');
const { signWebhookPayload } = require('../utils/crypto.util');
const realtimeService = require('./realtime.service');

const pendingRetryTimers = new Set();
const inFlightDeliveryRetries = new Set();
const LOG_SORTABLE_FIELDS = new Set(['deliveredAt', 'createdAt', 'attemptNumber', 'deliveryStatus']);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const truncateString = (value, maxLen) => {
  if (value === null || value === undefined) {
    return null;
  }
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  if (!str) {
    return null;
  }
  return str.length > maxLen ? `${str.slice(0, maxLen - 3)}...` : str;
};

const formatResponseMessage = (response) => {
  if (!response) {
    return null;
  }
  if (response.data !== undefined && response.data !== '') {
    return truncateString(response.data, 2000);
  }
  return response.statusText ? truncateString(response.statusText, 2000) : `HTTP ${response.status}`;
};

const generateUniqueId = async (Model, field, generator) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generator();
    const exists = await Model.exists({ [field]: candidate });
    if (!exists) {
      return candidate;
    }
  }
  throw new AppError(`Failed to generate unique ${field}`, 500);
};

const buildEventPayload = (eventId, eventType, eventTimestamp, payment) => ({
  eventId,
  eventType,
  timestamp: eventTimestamp.toISOString(),
  data: {
    paymentId: payment.paymentId,
    orderId: payment.orderId,
    customerId: payment.customerId,
    customerName: payment.customerName,
    customerEmail: payment.customerEmail,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    transactionReference: payment.transactionReference || null,
    failureReason: payment.failureReason || null,
    refundReason: payment.refundReason || null,
    paymentMethod: payment.paymentMethod || 'Simulated',
    metadata: payment.metadata || {}
  }
});

/**
 * Executes a single signed HTTP POST delivery attempt and persists a WebhookDeliveryLog entry.
 */
const executeDeliveryAttempt = async ({
  event,
  webhook,
  attemptNumber,
  allowAutoRetry = true,
  retriedFromLogId = null
}) => {
  const rawPayload = JSON.stringify(event.payload);
  const signature = signWebhookPayload(rawPayload, webhook.signingSecret);
  const startedAt = Date.now();
  const deliveredAt = new Date();

  let deliveryStatus = 'Failed';
  let httpStatus = null;
  let responseMessage = null;
  let errorDetails = null;

  try {
    const response = await axios.post(webhook.url, rawPayload, {
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signature,
        'X-Webhook-Event': event.eventType,
        'X-Webhook-Event-Id': event.eventId,
        'X-Webhook-Timestamp': event.eventTimestamp.toISOString(),
        'User-Agent': 'PaymentGatewaySimulator-Webhook/1.0'
      },
      timeout: env.webhookTimeoutMs,
      validateStatus: () => true
    });

    httpStatus = response.status;
    responseMessage = formatResponseMessage(response);

    if (response.status >= 200 && response.status < 300) {
      deliveryStatus = 'Success';
    } else {
      errorDetails = `Destination responded with HTTP ${response.status}`;
    }
  } catch (err) {
    httpStatus = err.response?.status ?? null;
    responseMessage = err.response ? formatResponseMessage(err.response) : null;
    const errCode = err.code ? `${err.code}: ` : '';
    errorDetails = truncateString(`${errCode}${err.message || 'Network delivery failure'}`, 1000);
  }

  const durationMs = Math.max(0, Date.now() - startedAt);
  const willRetry =
    allowAutoRetry &&
    deliveryStatus === 'Failed' &&
    attemptNumber < env.webhookMaxAutoRetries;

  const finalLogStatus = willRetry ? 'Retrying' : deliveryStatus;
  const retryDelayMs = willRetry
    ? env.webhookRetryBaseDelayMs * Math.pow(2, attemptNumber - 1)
    : 0;
  const nextRetryAt = willRetry ? new Date(Date.now() + retryDelayMs) : null;

  const logId = await generateUniqueId(WebhookDeliveryLog, 'logId', generateDeliveryLogId);

  const deliveryLog = await WebhookDeliveryLog.create({
    logId,
    eventRef: event._id,
    eventId: event.eventId,
    eventType: event.eventType,
    webhookRef: webhook._id,
    webhookId: webhook.webhookId,
    destinationUrl: webhook.url,
    deliveryStatus: finalLogStatus,
    httpStatus,
    responseMessage,
    attemptNumber,
    deliveredAt,
    durationMs,
    errorDetails,
    nextRetryAt,
    retriedFromLogId
  });

  realtimeService.broadcast('paysim.updated', {
    scope: 'webhookLog',
    action: 'delivery.logged',
    id: deliveryLog.logId,
    eventId: event.eventId,
    webhookId: webhook.webhookId
  });

  if (retriedFromLogId) {
    await WebhookDeliveryLog.updateOne(
      { logId: retriedFromLogId },
      { $set: { retriedByLogId: logId } }
    );
  }

  if (willRetry) {
    const timer = setTimeout(async () => {
      pendingRetryTimers.delete(timer);
      try {
        const alreadySucceeded = await WebhookDeliveryLog.exists({
          eventId: event.eventId,
          webhookId: webhook.webhookId,
          deliveryStatus: 'Success'
        });
        if (alreadySucceeded) {
          await WebhookDeliveryLog.updateOne(
            { _id: deliveryLog._id, deliveryStatus: 'Retrying' },
            { $set: { deliveryStatus: 'Failed', nextRetryAt: null } }
          );
          return;
        }

        const freshWebhook = await WebhookConfiguration.findOne({
          _id: webhook._id,
          isActive: true
        }).select('+signingSecret');

        if (!freshWebhook) {
          await WebhookDeliveryLog.updateOne(
            { _id: deliveryLog._id, deliveryStatus: 'Retrying' },
            { $set: { deliveryStatus: 'Failed', nextRetryAt: null } }
          );
          return;
        }

        const nextLog = await executeDeliveryAttempt({
          event,
          webhook: freshWebhook,
          attemptNumber: attemptNumber + 1,
          allowAutoRetry: true,
          retriedFromLogId: deliveryLog.logId
        });

        await WebhookDeliveryLog.updateOne(
          { _id: deliveryLog._id, deliveryStatus: 'Retrying' },
          {
            $set: {
              deliveryStatus: 'Failed',
              nextRetryAt: null,
              retriedByLogId: nextLog.logId
            }
          }
        );
      } catch (retryErr) {
        await WebhookDeliveryLog.updateOne(
          { _id: deliveryLog._id, deliveryStatus: 'Retrying' },
          { $set: { deliveryStatus: 'Failed', nextRetryAt: null } }
        ).catch(() => {});
        console.error(
          `[WebhookEngine] Scheduled retry failed for event ${event.eventId} -> ${webhook.webhookId}:`,
          retryErr.message
        );
      }
    }, retryDelayMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    pendingRetryTimers.add(timer);
  }

  return deliveryLog;
};

/**
 * Generates a deduplicated WebhookEvent for a payment lifecycle event and dispatches
 * Attempt 1 to all active subscribed webhook configurations.
 */
const emitPaymentEvent = async (payment, eventType) => {
  if (!SUPPORTED_WEBHOOK_EVENTS.includes(eventType)) {
    throw new AppError(`Unsupported webhook event type: ${eventType}`, 400);
  }

  const idempotencyKey = `${payment.paymentId}:${eventType}`;
  const existingEvent = await WebhookEvent.findOne({ idempotencyKey });
  if (existingEvent) {
    return {
      event: existingEvent,
      deliveryLogs: [],
      deduplicated: true
    };
  }

  const eventId = await generateUniqueId(WebhookEvent, 'eventId', generateEventId);
  const eventTimestamp = new Date();
  const payload = buildEventPayload(eventId, eventType, eventTimestamp, payment);

  let createdEvent;
  try {
    createdEvent = await WebhookEvent.create({
      eventId,
      idempotencyKey,
      eventType,
      paymentRef: payment._id,
      paymentId: payment.paymentId,
      orderId: payment.orderId,
      customerId: payment.customerId,
      amount: payment.amount,
      currency: payment.currency,
      paymentStatus: payment.status,
      payload,
      eventTimestamp
    });
  } catch (err) {
    if (err.code === 11000) {
      const concurrentEvent = await WebhookEvent.findOne({ idempotencyKey });
      return {
        event: concurrentEvent,
        deliveryLogs: [],
        deduplicated: true
      };
    }
    throw err;
  }

  const activeSubscribers = await WebhookConfiguration.find({
    isActive: true,
    subscribedEvents: eventType
  }).select('+signingSecret');

  if (activeSubscribers.length === 0) {
    return {
      event: createdEvent,
      deliveryLogs: [],
      deduplicated: false
    };
  }

  const settled = await Promise.allSettled(
    activeSubscribers.map((webhook) =>
      executeDeliveryAttempt({
        event: createdEvent,
        webhook,
        attemptNumber: 1,
        allowAutoRetry: true
      })
    )
  );

  const deliveryLogs = settled
    .filter((item) => item.status === 'fulfilled')
    .map((item) => item.value);

  return {
    event: createdEvent,
    deliveryLogs,
    deduplicated: false
  };
};

/**
 * Manually retries a failed webhook delivery log entry.
 */
const retryDeliveryLog = async (logIdentifier) => {
  const query = mongoose.Types.ObjectId.isValid(String(logIdentifier))
    ? { $or: [{ logId: logIdentifier }, { _id: logIdentifier }] }
    : { logId: logIdentifier };

  const targetLog = await WebhookDeliveryLog.findOne(query);
  if (!targetLog) {
    throw new AppError(`Webhook delivery log not found: ${logIdentifier}`, 404);
  }

  if (targetLog.deliveryStatus === 'Success') {
    throw new AppError(
      `Delivery log '${targetLog.logId}' already succeeded and cannot be retried`,
      409
    );
  }

  if (targetLog.deliveryStatus === 'Retrying') {
    throw new AppError(
      `Delivery log '${targetLog.logId}' is already queued for an automatic retry`,
      409
    );
  }

  const lockKey = `${targetLog.eventId}:${targetLog.webhookId}`;
  if (inFlightDeliveryRetries.has(lockKey)) {
    throw new AppError(
      `A retry is already in progress for event '${targetLog.eventId}' and webhook '${targetLog.webhookId}'`,
      409
    );
  }

  inFlightDeliveryRetries.add(lockKey);

  try {
    const alreadySucceeded = await WebhookDeliveryLog.exists({
      eventId: targetLog.eventId,
      webhookId: targetLog.webhookId,
      deliveryStatus: 'Success'
    });
    if (alreadySucceeded) {
      throw new AppError(
        `Event '${targetLog.eventId}' was already delivered successfully to webhook '${targetLog.webhookId}'`,
        409
      );
    }

    const latestAttempt = await WebhookDeliveryLog.findOne({
      eventId: targetLog.eventId,
      webhookId: targetLog.webhookId
    })
      .sort({ attemptNumber: -1 })
      .select('logId attemptNumber deliveryStatus')
      .lean();

    if (targetLog.retriedByLogId || (latestAttempt && targetLog.attemptNumber < latestAttempt.attemptNumber)) {
      throw new AppError(
        `Delivery log '${targetLog.logId}' was already retried (latest attempt: ${latestAttempt?.logId}). Retry the latest failed log instead.`,
        409
      );
    }

    if (latestAttempt && latestAttempt.deliveryStatus === 'Retrying') {
      throw new AppError(
        `Delivery for event '${targetLog.eventId}' is currently in 'Retrying' state`,
        409
      );
    }

    const currentAttemptCount = latestAttempt?.attemptNumber || targetLog.attemptNumber;
    if (currentAttemptCount >= env.webhookMaxRetries) {
      throw new AppError(
        `Maximum retry attempt limit (${env.webhookMaxRetries}) reached for event '${targetLog.eventId}' and webhook '${targetLog.webhookId}'`,
        409,
        {
          eventId: targetLog.eventId,
          webhookId: targetLog.webhookId,
          attemptsMade: currentAttemptCount,
          maxAttempts: env.webhookMaxRetries
        }
      );
    }

    const [event, webhook] = await Promise.all([
      WebhookEvent.findById(targetLog.eventRef),
      WebhookConfiguration.findById(targetLog.webhookRef).select('+signingSecret')
    ]);

    if (!event) {
      throw new AppError(`Associated webhook event '${targetLog.eventId}' no longer exists`, 404);
    }
    if (!webhook) {
      throw new AppError(`Associated webhook configuration '${targetLog.webhookId}' no longer exists`, 404);
    }
    if (!webhook.isActive) {
      throw new AppError(
        `Webhook configuration '${webhook.webhookId}' is currently disabled. Enable it before retrying.`,
        409
      );
    }

    const nextAttemptNumber = currentAttemptCount + 1;

    return await executeDeliveryAttempt({
      event,
      webhook,
      attemptNumber: nextAttemptNumber,
      allowAutoRetry: false,
      retriedFromLogId: targetLog.logId
    });
  } finally {
    inFlightDeliveryRetries.delete(lockKey);
  }
};

/**
 * Lists webhook delivery logs with optional filtering, sorting, and pagination.
 */
const listDeliveryLogs = async (query = {}) => {
  const filter = {};

  if (query.deliveryStatus) {
    filter.deliveryStatus = query.deliveryStatus;
  }
  const webhookIdFilter = query.webhookId || query.webhookConfigurationId;
  if (webhookIdFilter) {
    filter.webhookId = String(webhookIdFilter).trim();
  }
  if (query.eventId) {
    filter.eventId = String(query.eventId).trim();
  }
  if (query.eventType) {
    filter.eventType = query.eventType;
  }
  if (query.search && String(query.search).trim()) {
    const regex = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    filter.$or = [
      { logId: regex },
      { eventId: regex },
      { webhookId: regex },
      { destinationUrl: regex },
      { errorDetails: regex }
    ];
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const sortBy = LOG_SORTABLE_FIELDS.has(query.sortBy) ? query.sortBy : 'deliveredAt';
  const sortOrder = String(query.sortOrder || 'desc').toLowerCase() === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    WebhookDeliveryLog.find(filter)
      .sort({ [sortBy]: sortOrder, attemptNumber: sortOrder })
      .skip(skip)
      .limit(limit)
      .lean(),
    WebhookDeliveryLog.countDocuments(filter)
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
};

/**
 * Retrieves a single webhook delivery log by logId or MongoDB _id.
 */
const getDeliveryLogById = async (identifier) => {
  const trimmed = String(identifier || '').trim();
  const query = mongoose.Types.ObjectId.isValid(trimmed)
    ? { $or: [{ logId: trimmed }, { _id: trimmed }] }
    : { logId: trimmed };

  const log = await WebhookDeliveryLog.findOne(query)
    .populate('eventRef', 'eventId eventType paymentId orderId payload eventTimestamp')
    .populate('webhookRef', 'webhookId name isActive')
    .lean();

  if (!log) {
    throw new AppError(`Webhook delivery log not found: ${identifier}`, 404);
  }

  const populatedEvent =
    log.eventRef && typeof log.eventRef === 'object' ? log.eventRef : null;
  const populatedWebhook =
    log.webhookRef && typeof log.webhookRef === 'object' ? log.webhookRef : null;

  return {
    ...log,
    eventRef: populatedEvent?._id || log.eventRef,
    webhookRef: populatedWebhook?._id || log.webhookRef,
    eventPayload: populatedEvent?.payload || null,
    webhookName: populatedWebhook?.name || null,
    webhookActive: populatedWebhook?.isActive ?? null,
    maxAttempts: env.webhookMaxRetries
  };
};

/**
 * Retrieves all delivery attempts for a specific eventId.
 */
const getDeliveryLogsByEvent = async (eventId, query = {}) => {
  const trimmedEventId = String(eventId || '').trim();
  const eventExists = await WebhookEvent.exists({ eventId: trimmedEventId });
  if (!eventExists) {
    throw new AppError(`Webhook event not found: ${trimmedEventId}`, 404);
  }
  return listDeliveryLogs({ ...query, eventId: trimmedEventId });
};

/**
 * Lists delivery logs for a specific webhook configuration by webhookId or _id.
 */
const getDeliveryLogsByWebhook = async (webhookIdentifier, query = {}) => {
  const idQuery = mongoose.Types.ObjectId.isValid(String(webhookIdentifier))
    ? { $or: [{ webhookId: webhookIdentifier }, { _id: webhookIdentifier }] }
    : { webhookId: webhookIdentifier };

  const webhook = await WebhookConfiguration.findOne(idQuery).select('webhookId').lean();
  if (!webhook) {
    throw new AppError(`Webhook configuration not found for identifier: ${webhookIdentifier}`, 404);
  }

  return listDeliveryLogs({ ...query, webhookId: webhook.webhookId });
};

/**
 * Lists generated webhook events with optional filtering and pagination.
 */
const listWebhookEvents = async (query = {}) => {
  const filter = {};

  if (query.eventType) {
    filter.eventType = query.eventType;
  }
  if (query.paymentId) {
    filter.paymentId = String(query.paymentId).trim();
  }
  if (query.orderId) {
    filter.orderId = String(query.orderId).trim();
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    WebhookEvent.find(filter)
      .sort({ eventTimestamp: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WebhookEvent.countDocuments(filter)
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
};

const clearPendingRetries = () => {
  for (const timer of pendingRetryTimers) {
    clearTimeout(timer);
  }
  pendingRetryTimers.clear();
};

module.exports = {
  emitPaymentEvent,
  retryDeliveryLog,
  listDeliveryLogs,
  getDeliveryLogById,
  getDeliveryLogsByEvent,
  getDeliveryLogsByWebhook,
  listWebhookEvents,
  clearPendingRetries
};
