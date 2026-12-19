const { AppError } = require('./error.middleware');
const {
  PAYMENT_STATUSES,
  SUPPORTED_CURRENCIES,
  PAYMENT_METHODS
} = require('../models/Payment');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID_REGEX = /^[A-Za-z0-9_-]{3,64}$/;
const INITIAL_ALLOWED_STATUSES = new Set(['Created', 'Pending']);
const SIMULATE_OUTCOMES = new Map([
  ['pending', 'Pending'],
  ['success', 'Success'],
  ['failed', 'Failed']
]);

const normalizePaymentMethod = (rawMethod) => {
  if (typeof rawMethod !== 'string') {
    return null;
  }
  const trimmed = rawMethod.trim().toLowerCase();
  return PAYMENT_METHODS.find((m) => m.toLowerCase() === trimmed) || null;
};

const isPlainObject = (value) =>
  Object.prototype.toString.call(value) === '[object Object]';

const validateCreatePayment = (req, res, next) => {
  const errors = [];
  const body = req.body || {};

  const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : '';
  const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
  const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';

  if (!customerId) {
    errors.push({ field: 'customerId', message: 'customerId is required' });
  } else if (customerId.length > 64) {
    errors.push({ field: 'customerId', message: 'customerId cannot exceed 64 characters' });
  }

  if (!customerName || customerName.length < 2) {
    errors.push({
      field: 'customerName',
      message: 'customerName is required and must be at least 2 characters'
    });
  } else if (customerName.length > 120) {
    errors.push({ field: 'customerName', message: 'customerName cannot exceed 120 characters' });
  }

  if (!customerEmail) {
    errors.push({ field: 'customerEmail', message: 'customerEmail is required' });
  } else if (!EMAIL_REGEX.test(customerEmail)) {
    errors.push({ field: 'customerEmail', message: 'customerEmail must be a valid email address' });
  }

  const parsedAmount = typeof body.amount === 'string' && body.amount.trim() !== ''
    ? Number(body.amount)
    : body.amount;

  if (typeof parsedAmount !== 'number' || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    errors.push({ field: 'amount', message: 'amount must be a valid number greater than 0' });
  }

  if (body.currency !== undefined) {
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
    if (!SUPPORTED_CURRENCIES.includes(currency)) {
      errors.push({
        field: 'currency',
        message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`
      });
    }
  }

  if (body.paymentId !== undefined) {
    const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
    if (!ID_REGEX.test(paymentId)) {
      errors.push({
        field: 'paymentId',
        message: 'paymentId must be 3-64 characters using letters, numbers, underscores, or hyphens'
      });
    }
  }

  if (body.orderId !== undefined) {
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!ID_REGEX.test(orderId)) {
      errors.push({
        field: 'orderId',
        message: 'orderId must be 3-64 characters using letters, numbers, underscores, or hyphens'
      });
    }
  }

  if (body.status !== undefined) {
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    if (!INITIAL_ALLOWED_STATUSES.has(status)) {
      errors.push({
        field: 'status',
        message: 'Initial payment status can only be Created or Pending'
      });
    }
  }

  if (body.description !== undefined && typeof body.description !== 'string') {
    errors.push({ field: 'description', message: 'description must be a string' });
  } else if (typeof body.description === 'string' && body.description.trim().length > 500) {
    errors.push({ field: 'description', message: 'description cannot exceed 500 characters' });
  }

  if (body.metadata !== undefined && !isPlainObject(body.metadata)) {
    errors.push({ field: 'metadata', message: 'metadata must be a JSON object' });
  }

  if (body.paymentMethod !== undefined) {
    const normalizedMethod = normalizePaymentMethod(body.paymentMethod);
    if (!normalizedMethod) {
      errors.push({
        field: 'paymentMethod',
        message: `paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}`
      });
    } else {
      req.body.paymentMethod = normalizedMethod;
    }
  }

  if (errors.length > 0) {
    return next(new AppError('Payment validation failed', 400, errors));
  }

  req.body.amount = parsedAmount;
  return next();
};

const validateListPaymentsQuery = (req, res, next) => {
  const errors = [];
  const { status, page, limit, sortOrder } = req.query;

  if (status !== undefined && status !== '' && !PAYMENT_STATUSES.includes(status)) {
    errors.push({
      field: 'status',
      message: `status must be one of: ${PAYMENT_STATUSES.join(', ')}`
    });
  }

  if (page !== undefined) {
    const parsedPage = Number.parseInt(page, 10);
    if (Number.isNaN(parsedPage) || parsedPage < 1) {
      errors.push({ field: 'page', message: 'page must be a positive integer' });
    }
  }

  if (limit !== undefined) {
    const parsedLimit = Number.parseInt(limit, 10);
    if (Number.isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      errors.push({ field: 'limit', message: 'limit must be an integer between 1 and 100' });
    }
  }

  if (sortOrder !== undefined && !['asc', 'desc'].includes(String(sortOrder).toLowerCase())) {
    errors.push({ field: 'sortOrder', message: 'sortOrder must be asc or desc' });
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid query parameters', 400, errors));
  }

  return next();
};

const validateSimulatePayment = (req, res, next) => {
  const errors = [];
  const body = req.body || {};
  const rawOutcome = typeof body.outcome === 'string' ? body.outcome.trim().toLowerCase() : '';

  if (!rawOutcome || !SIMULATE_OUTCOMES.has(rawOutcome)) {
    errors.push({
      field: 'outcome',
      message: 'outcome is required and must be one of: success, failed, pending'
    });
  }

  if (body.failureReason !== undefined && typeof body.failureReason !== 'string') {
    errors.push({ field: 'failureReason', message: 'failureReason must be a string' });
  } else if (typeof body.failureReason === 'string' && body.failureReason.trim().length > 300) {
    errors.push({ field: 'failureReason', message: 'failureReason cannot exceed 300 characters' });
  }

  if (body.paymentMethod !== undefined) {
    const normalizedMethod = normalizePaymentMethod(body.paymentMethod);
    if (!normalizedMethod) {
      errors.push({
        field: 'paymentMethod',
        message: `paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}`
      });
    } else {
      req.body.paymentMethod = normalizedMethod;
    }
  }

  if (body.notes !== undefined && typeof body.notes !== 'string') {
    errors.push({ field: 'notes', message: 'notes must be a string' });
  } else if (typeof body.notes === 'string' && body.notes.trim().length > 300) {
    errors.push({ field: 'notes', message: 'notes cannot exceed 300 characters' });
  }

  if (errors.length > 0) {
    return next(new AppError('Simulation validation failed', 400, errors));
  }

  req.body.targetStatus = SIMULATE_OUTCOMES.get(rawOutcome);
  return next();
};

const validateRefundPayment = (req, res, next) => {
  const errors = [];
  const body = req.body || {};

  if (body.reason !== undefined && typeof body.reason !== 'string') {
    errors.push({ field: 'reason', message: 'reason must be a string' });
  } else if (typeof body.reason === 'string' && body.reason.trim().length > 300) {
    errors.push({ field: 'reason', message: 'reason cannot exceed 300 characters' });
  }

  if (errors.length > 0) {
    return next(new AppError('Refund validation failed', 400, errors));
  }

  return next();
};

module.exports = {
  validateCreatePayment,
  validateListPaymentsQuery,
  validateSimulatePayment,
  validateRefundPayment
};
