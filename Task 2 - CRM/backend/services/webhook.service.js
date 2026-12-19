const Customer = require('../models/customer.model');
const PaymentEvent = require('../models/paymentEvent.model');
const { AppError } = require('../middleware/error.middleware');

const OBJECT_ID_HEX_REGEX = /^[a-f\d]{24}$/i;

const SUPPORTED_PAYMENT_EVENTS = Object.freeze([
  'payment.success',
  'payment.failed',
  'payment.refunded'
]);

const EVENT_TO_SUMMARY_STATUS = Object.freeze({
  'payment.success': 'success',
  'payment.failed': 'failed',
  'payment.refunded': 'refunded'
});

const roundTwoDecimals = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * Exposes CRM webhook receiver capabilities and signature contract.
 */
const getWebhookCapabilities = () => ({
  supportedEvents: SUPPORTED_PAYMENT_EVENTS,
  signatureHeader: 'X-Webhook-Signature',
  signatureAlgorithm: 'HMAC-SHA256',
  status: 'active'
});

/**
 * Validates incoming Payment Gateway Simulator webhook payloads.
 */
const validateWebhookPayload = (payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError('Webhook payload must be a JSON object', 400);
  }

  const errors = [];
  const eventId = typeof payload.eventId === 'string' ? payload.eventId.trim() : '';
  const eventType = typeof payload.eventType === 'string' ? payload.eventType.trim() : '';
  const data = payload.data && typeof payload.data === 'object' ? payload.data : null;

  if (!eventId) {
    errors.push({ field: 'eventId', message: 'eventId is required' });
  }
  if (!eventType || !SUPPORTED_PAYMENT_EVENTS.includes(eventType)) {
    errors.push({
      field: 'eventType',
      message: `eventType must be one of: ${SUPPORTED_PAYMENT_EVENTS.join(', ')}`
    });
  }
  if (!data) {
    errors.push({ field: 'data', message: 'data object is required' });
  } else {
    if (typeof data.paymentId !== 'string' || !data.paymentId.trim()) {
      errors.push({ field: 'data.paymentId', message: 'data.paymentId is required' });
    }
    if (typeof data.orderId !== 'string' || !data.orderId.trim()) {
      errors.push({ field: 'data.orderId', message: 'data.orderId is required' });
    }
    if (typeof data.customerId !== 'string' || !data.customerId.trim()) {
      errors.push({ field: 'data.customerId', message: 'data.customerId is required' });
    }
    if (typeof data.amount !== 'number' || !Number.isFinite(data.amount) || data.amount <= 0) {
      errors.push({ field: 'data.amount', message: 'data.amount must be a positive number' });
    }
    if (typeof data.status !== 'string' || !data.status.trim()) {
      errors.push({ field: 'data.status', message: 'data.status is required' });
    }
  }

  let eventTimestamp = new Date();
  if (payload.timestamp !== undefined) {
    const parsed = new Date(payload.timestamp);
    if (Number.isNaN(parsed.getTime())) {
      errors.push({ field: 'timestamp', message: 'timestamp must be a valid ISO date' });
    } else {
      eventTimestamp = parsed;
    }
  }

  if (errors.length > 0) {
    throw new AppError('Invalid payment webhook payload', 400, errors);
  }

  return {
    eventId,
    eventType,
    eventTimestamp,
    data: {
      paymentId: data.paymentId.trim(),
      orderId: data.orderId.trim(),
      customerId: data.customerId.trim(),
      amount: roundTwoDecimals(data.amount),
      currency: typeof data.currency === 'string' && data.currency.trim()
        ? data.currency.trim().toUpperCase()
        : 'INR',
      status: data.status.trim(),
      transactionReference:
        typeof data.transactionReference === 'string' && data.transactionReference.trim()
          ? data.transactionReference.trim()
          : null,
      failureReason:
        typeof data.failureReason === 'string' && data.failureReason.trim()
          ? data.failureReason.trim()
          : null,
      refundReason:
        typeof data.refundReason === 'string' && data.refundReason.trim()
          ? data.refundReason.trim()
          : null,
      paymentMethod:
        typeof data.paymentMethod === 'string' && data.paymentMethod.trim()
          ? data.paymentMethod.trim()
          : 'Simulated'
    }
  };
};

/**
 * Processes a verified payment webhook event idempotently, stores event history,
 * and updates the matching CRM customer's payment summary.
 */
const processPaymentWebhook = async (rawPayload) => {
  const validated = validateWebhookPayload(rawPayload);
  const { eventId, eventType, eventTimestamp, data } = validated;

  // Idempotency check: skip duplicate events cleanly
  const existingEvent = await PaymentEvent.findOne({ eventId }).lean();
  if (existingEvent) {
    return {
      duplicate: true,
      processed: false,
      eventId,
      eventType,
      customerId: existingEvent.customerId,
      message: 'Duplicate webhook event ignored (already processed)'
    };
  }

  const customerQuery = OBJECT_ID_HEX_REGEX.test(data.customerId)
    ? { $or: [{ customerId: data.customerId.toUpperCase() }, { _id: data.customerId }] }
    : { customerId: data.customerId.toUpperCase() };

  const customer = await Customer.findOne(customerQuery);
  if (!customer) {
    throw new AppError(`Customer not found for customerId: ${data.customerId}`, 404);
  }

  let createdEvent;
  try {
    createdEvent = await PaymentEvent.create({
      eventId,
      eventType,
      customerRef: customer._id,
      customerId: customer.customerId,
      paymentId: data.paymentId,
      orderId: data.orderId,
      amount: data.amount,
      currency: data.currency,
      paymentStatus: data.status,
      transactionReference: data.transactionReference,
      failureReason: data.failureReason,
      refundReason: data.refundReason,
      paymentMethod: data.paymentMethod,
      eventTimestamp,
      processedAt: new Date()
    });
  } catch (err) {
    if (err.code === 11000) {
      return {
        duplicate: true,
        processed: false,
        eventId,
        eventType,
        customerId: customer.customerId,
        message: 'Duplicate webhook event ignored (already processed)'
      };
    }
    throw err;
  }

  const summary = customer.paymentSummary ? customer.paymentSummary.toObject() : {};
  const previousTotalPaid = Number(summary.totalPaid) || 0;
  let nextTotalPaid = previousTotalPaid;

  if (eventType === 'payment.success') {
    nextTotalPaid = roundTwoDecimals(previousTotalPaid + data.amount);
  } else if (eventType === 'payment.refunded') {
    nextTotalPaid = roundTwoDecimals(Math.max(0, previousTotalPaid - data.amount));
  }

  customer.paymentSummary = {
    lastPaymentStatus: EVENT_TO_SUMMARY_STATUS[eventType],
    lastPaymentAmount: data.amount,
    lastPaymentAt: eventTimestamp,
    lastTransactionId: data.transactionReference || data.paymentId,
    latestPaymentId: data.paymentId,
    latestOrderId: data.orderId,
    latestCurrency: data.currency,
    latestEventId: eventId,
    latestFailureReason: eventType === 'payment.failed' ? data.failureReason || '' : '',
    latestRefundReason: eventType === 'payment.refunded' ? data.refundReason || '' : '',
    totalPaid: nextTotalPaid
  };

  await customer.save();

  return {
    duplicate: false,
    processed: true,
    eventId,
    eventType,
    customerId: customer.customerId,
    paymentSummary: customer.paymentSummary,
    paymentEvent: createdEvent
  };
};

/**
 * Lists stored payment webhook event history with optional customerId/eventType filters.
 */
const listPaymentEvents = async (query = {}) => {
  const filter = {};
  if (query.customerId) {
    filter.customerId = String(query.customerId).trim().toUpperCase();
  }
  if (query.eventType && SUPPORTED_PAYMENT_EVENTS.includes(query.eventType)) {
    filter.eventType = query.eventType;
  }
  if (query.paymentId) {
    filter.paymentId = String(query.paymentId).trim();
  }

  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return PaymentEvent.find(filter).sort({ eventTimestamp: -1 }).limit(limit).lean();
};

module.exports = {
  SUPPORTED_PAYMENT_EVENTS,
  getWebhookCapabilities,
  processPaymentWebhook,
  listPaymentEvents
};
