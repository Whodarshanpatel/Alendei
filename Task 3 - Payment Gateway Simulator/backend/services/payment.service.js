const mongoose = require('mongoose');
const { Payment } = require('../models/Payment');
const { AppError } = require('../middleware/error.middleware');
const {
  generatePaymentId,
  generateOrderId,
  generateTransactionReference
} = require('../utils/idGenerator.util');
const webhookEngine = require('./webhookEngine.service');
const { verifyCrmCustomerExists } = require('./crmIntegration.service');
const realtimeService = require('./realtime.service');

const ALLOWED_SIMULATE_TRANSITIONS = Object.freeze({
  Created: new Set(['Pending', 'Success', 'Failed']),
  Pending: new Set(['Success', 'Failed']),
  Success: new Set(),
  Failed: new Set(),
  Refunded: new Set()
});

const SORTABLE_FIELDS = new Set(['createdAt', 'updatedAt', 'amount', 'status']);

const buildHistoryEntry = ({
  payment,
  status,
  transactionReference = null,
  failureReason = null,
  paymentMethod,
  notes = null,
  timestamp = new Date()
}) => ({
  attemptNumber: (payment.transactionHistory ? payment.transactionHistory.length : 0) + 1,
  paymentId: payment.paymentId,
  orderId: payment.orderId,
  amount: payment.amount,
  currency: payment.currency,
  status,
  transactionReference,
  failureReason,
  paymentMethod: paymentMethod || payment.paymentMethod || 'Simulated',
  notes,
  timestamp
});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildIdentifierQuery = (identifier) => {
  const trimmed = String(identifier || '').trim();
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return { $or: [{ paymentId: trimmed }, { _id: trimmed }] };
  }
  return { paymentId: trimmed };
};

const findPaymentOrFail = async (identifier) => {
  const payment = await Payment.findOne(buildIdentifierQuery(identifier));
  if (!payment) {
    throw new AppError(`Payment not found for identifier: ${identifier}`, 404);
  }
  return payment;
};

/**
 * Generates a unique ID not yet present in the given field, retrying on rare collisions.
 */
const resolveUniqueId = async (providedId, fieldName, generator) => {
  if (providedId) {
    const trimmed = providedId.trim();
    const existing = await Payment.exists({ [fieldName]: trimmed });
    if (existing) {
      throw new AppError(`Duplicate ${fieldName}: '${trimmed}' already exists`, 409, {
        field: fieldName,
        value: trimmed
      });
    }
    return trimmed;
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generator();
    const existing = await Payment.exists({ [fieldName]: candidate });
    if (!existing) {
      return candidate;
    }
  }

  throw new AppError(`Failed to generate a unique ${fieldName}`, 500);
};

/**
 * Creates a new simulated payment record in Created (or Pending) status.
 */
const createPayment = async (payload) => {
  if (payload.allowExternalCustomer !== true) {
    await verifyCrmCustomerExists(payload.customerId);
  }

  const paymentId = await resolveUniqueId(payload.paymentId, 'paymentId', generatePaymentId);
  const orderId = await resolveUniqueId(payload.orderId, 'orderId', generateOrderId);
  const roundedAmount = Math.round(payload.amount * 100) / 100;
  const initialStatus = payload.status ? payload.status.trim() : 'Created';
  const currency = payload.currency ? payload.currency.trim().toUpperCase() : 'INR';
  const paymentMethod = payload.paymentMethod || 'Simulated';
  const createdTimestamp = new Date();

  try {
    const payment = await Payment.create({
      paymentId,
      orderId,
      customerId: payload.customerId.trim(),
      customerName: payload.customerName.trim(),
      customerEmail: payload.customerEmail.trim().toLowerCase(),
      amount: roundedAmount,
      currency,
      description: payload.description ? payload.description.trim() : '',
      status: initialStatus,
      paymentMethod,
      transactionHistory: [
        {
          attemptNumber: 1,
          paymentId,
          orderId,
          amount: roundedAmount,
          currency,
          status: initialStatus,
          transactionReference: null,
          failureReason: null,
          paymentMethod,
          notes: `Payment initialized in ${initialStatus} state`,
          timestamp: createdTimestamp
        }
      ],
      metadata: payload.metadata || {}
    });

    realtimeService.broadcast('paysim.updated', {
      scope: 'payment',
      action: 'payment.created',
      id: payment.paymentId
    });
    return payment;
  } catch (err) {
    if (err.code === 11000) {
      const duplicateField = Object.keys(err.keyValue || {})[0] || 'identifier';
      const duplicateValue = err.keyValue ? err.keyValue[duplicateField] : '';
      throw new AppError(
        `Duplicate ${duplicateField}: '${duplicateValue}' already exists`,
        409,
        err.keyValue
      );
    }
    throw err;
  }
};

/**
 * Retrieves paginated payment records with optional status, customer, and text search filters.
 */
const listPayments = async (query = {}) => {
  const filter = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (query.customerId) {
    filter.customerId = String(query.customerId).trim();
  }

  if (query.search && String(query.search).trim()) {
    const regex = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    filter.$or = [
      { paymentId: regex },
      { orderId: regex },
      { customerId: regex },
      { customerName: regex },
      { customerEmail: regex },
      { description: regex }
    ];
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const sortBy = SORTABLE_FIELDS.has(query.sortBy) ? query.sortBy : 'createdAt';
  const sortOrder = String(query.sortOrder || 'desc').toLowerCase() === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .sort({ [sortBy]: sortOrder })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter)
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
 * Retrieves a single payment by paymentId or MongoDB _id.
 */
const getPaymentById = async (identifier) => findPaymentOrFail(identifier);

/**
 * Simulates a payment status transition from Created/Pending to Pending, Success, or Failed.
 */
const simulatePayment = async (
  identifier,
  { targetStatus, failureReason, paymentMethod, notes }
) => {
  const payment = await findPaymentOrFail(identifier);
  const allowedTargets = ALLOWED_SIMULATE_TRANSITIONS[payment.status] || new Set();

  if (!allowedTargets.has(targetStatus)) {
    throw new AppError(
      `Cannot simulate transition from '${payment.status}' to '${targetStatus}'. Only Created or Pending payments can be simulated.`,
      409,
      {
        paymentId: payment.paymentId,
        currentStatus: payment.status,
        requestedStatus: targetStatus
      }
    );
  }

  if ((targetStatus === 'Success' || targetStatus === 'Failed') && !payment.metadata?.allowExternalCustomer) {
    await verifyCrmCustomerExists(payment.customerId);
  }

  const now = new Date();
  const activeMethod = paymentMethod || payment.paymentMethod || 'Simulated';
  const cleanedNotes = notes && notes.trim() ? notes.trim() : null;

  payment.status = targetStatus;
  payment.paymentMethod = activeMethod;

  if (targetStatus === 'Success') {
    const transactionReference = await resolveUniqueId(
      null,
      'transactionReference',
      generateTransactionReference
    );
    payment.transactionReference = transactionReference;
    payment.failureReason = null;
    payment.simulatedAt = now;
    payment.transactionHistory.push(
      buildHistoryEntry({
        payment,
        status: 'Success',
        transactionReference,
        failureReason: null,
        paymentMethod: activeMethod,
        notes: cleanedNotes || 'Simulated payment authorization succeeded',
        timestamp: now
      })
    );
  } else if (targetStatus === 'Failed') {
    const resolvedFailureReason =
      failureReason && failureReason.trim()
        ? failureReason.trim()
        : 'Simulated payment authorization declined by issuing bank';
    payment.transactionReference = null;
    payment.failureReason = resolvedFailureReason;
    payment.simulatedAt = now;
    payment.transactionHistory.push(
      buildHistoryEntry({
        payment,
        status: 'Failed',
        transactionReference: null,
        failureReason: resolvedFailureReason,
        paymentMethod: activeMethod,
        notes: cleanedNotes || 'Simulated payment attempt failed',
        timestamp: now
      })
    );
  } else if (targetStatus === 'Pending') {
    payment.transactionHistory.push(
      buildHistoryEntry({
        payment,
        status: 'Pending',
        transactionReference: null,
        failureReason: null,
        paymentMethod: activeMethod,
        notes: cleanedNotes || 'Payment moved to Pending authorization',
        timestamp: now
      })
    );
  }

  await payment.save();

  if (targetStatus === 'Success' || targetStatus === 'Failed') {
    const eventType = targetStatus === 'Success' ? 'payment.success' : 'payment.failed';
    try {
      await webhookEngine.emitPaymentEvent(payment, eventType);
    } catch (webhookErr) {
      console.error(
        `[WebhookEngine] Failed to emit ${eventType} for ${payment.paymentId}:`,
        webhookErr.message
      );
    }
  }

  realtimeService.broadcast('paysim.updated', {
    scope: 'payment',
    action: `payment.${payment.status.toLowerCase()}`,
    id: payment.paymentId
  });

  return payment;
};

/**
 * Refunds a payment that is currently in Success status.
 */
const refundPayment = async (identifier, { reason } = {}) => {
  const payment = await findPaymentOrFail(identifier);

  if (payment.status !== 'Success') {
    throw new AppError(
      `Cannot refund payment in '${payment.status}' status. Only Success payments can be refunded.`,
      409,
      {
        paymentId: payment.paymentId,
        currentStatus: payment.status,
        allowedFrom: ['Success']
      }
    );
  }

  const now = new Date();
  const resolvedReason =
    reason && reason.trim() ? reason.trim() : 'Simulated merchant refund';

  payment.status = 'Refunded';
  payment.refundReason = resolvedReason;
  payment.refundedAt = now;
  payment.transactionHistory.push(
    buildHistoryEntry({
      payment,
      status: 'Refunded',
      transactionReference: payment.transactionReference,
      failureReason: null,
      paymentMethod: payment.paymentMethod,
      notes: resolvedReason,
      timestamp: now
    })
  );

  await payment.save();

  try {
    await webhookEngine.emitPaymentEvent(payment, 'payment.refunded');
  } catch (webhookErr) {
    console.error(
      `[WebhookEngine] Failed to emit payment.refunded for ${payment.paymentId}:`,
      webhookErr.message
    );
  }

  realtimeService.broadcast('paysim.updated', {
    scope: 'payment',
    action: 'payment.refunded',
    id: payment.paymentId
  });

  return payment;
};

/**
 * Retrieves transaction attempt history for a single payment.
 */
const getPaymentTransactions = async (identifier) => {
  const payment = await findPaymentOrFail(identifier);
  const transactions = [...(payment.transactionHistory || [])].sort(
    (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
  );

  return {
    paymentId: payment.paymentId,
    orderId: payment.orderId,
    customerId: payment.customerId,
    amount: payment.amount,
    currency: payment.currency,
    currentStatus: payment.status,
    transactionReference: payment.transactionReference,
    failureReason: payment.failureReason,
    transactions
  };
};

/**
 * Retrieves flattened transaction history across all payments with optional filtering.
 */
const listAllTransactions = async (query = {}) => {
  const match = {};

  if (query.status) {
    match['transactionHistory.status'] = query.status;
  }
  if (query.paymentId) {
    match['transactionHistory.paymentId'] = String(query.paymentId).trim();
  }
  if (query.orderId) {
    match['transactionHistory.orderId'] = String(query.orderId).trim();
  }
  if (query.transactionReference) {
    match['transactionHistory.transactionReference'] = String(query.transactionReference).trim();
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const pipeline = [
    { $unwind: '$transactionHistory' },
    ...(Object.keys(match).length > 0 ? [{ $match: match }] : []),
    { $sort: { 'transactionHistory.timestamp': -1, 'transactionHistory.attemptNumber': -1 } },
    {
      $facet: {
        items: [
          { $skip: skip },
          { $limit: limit },
          { $replaceRoot: { newRoot: '$transactionHistory' } }
        ],
        meta: [{ $count: 'total' }]
      }
    }
  ];

  const [result] = await Payment.aggregate(pipeline);
  const items = result?.items || [];
  const total = result?.meta?.[0]?.total || 0;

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

module.exports = {
  createPayment,
  listPayments,
  getPaymentById,
  simulatePayment,
  refundPayment,
  getPaymentTransactions,
  listAllTransactions
};
