const { AppError } = require('./error.middleware');
const {
  SUPPORTED_WEBHOOK_EVENTS,
  isValidHttpUrl
} = require('../models/WebhookConfiguration');
const { DELIVERY_STATUSES } = require('../models/WebhookDeliveryLog');

const validateSubscribedEvents = (events, errors) => {
  if (!Array.isArray(events) || events.length === 0) {
    errors.push({
      field: 'subscribedEvents',
      message: 'subscribedEvents must be a non-empty array of event names'
    });
    return null;
  }

  const normalized = [];
  const invalidEvents = [];

  for (const rawEvent of events) {
    const evt = typeof rawEvent === 'string' ? rawEvent.trim() : '';
    if (!evt || !SUPPORTED_WEBHOOK_EVENTS.includes(evt)) {
      invalidEvents.push(rawEvent);
    } else if (!normalized.includes(evt)) {
      normalized.push(evt);
    }
  }

  if (invalidEvents.length > 0) {
    errors.push({
      field: 'subscribedEvents',
      message: `Unsupported event(s): ${invalidEvents.join(', ')}. Supported events: ${SUPPORTED_WEBHOOK_EVENTS.join(', ')}`
    });
    return null;
  }

  return normalized;
};

const validateCreateWebhook = (req, res, next) => {
  const errors = [];
  const body = req.body || {};

  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  const rawDescription = typeof body.description === 'string' ? body.description.trim() : '';
  const effectiveName = rawName || rawDescription.slice(0, 120);

  if (body.name !== undefined && typeof body.name !== 'string') {
    errors.push({ field: 'name', message: 'name must be a string' });
  } else if (!effectiveName || effectiveName.length < 2) {
    errors.push({
      field: 'name',
      message: 'name or description is required and must be at least 2 characters'
    });
  } else if (rawName.length > 120) {
    errors.push({ field: 'name', message: 'name cannot exceed 120 characters' });
  }

  if (body.description !== undefined && typeof body.description !== 'string') {
    errors.push({ field: 'description', message: 'description must be a string' });
  } else if (rawDescription.length > 500) {
    errors.push({ field: 'description', message: 'description cannot exceed 500 characters' });
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    errors.push({ field: 'url', message: 'url is required' });
  } else if (rawUrl.length > 500) {
    errors.push({ field: 'url', message: 'url cannot exceed 500 characters' });
  } else if (!isValidHttpUrl(rawUrl)) {
    errors.push({ field: 'url', message: 'url must be a valid HTTP or HTTPS URL' });
  }

  const normalizedEvents = validateSubscribedEvents(body.subscribedEvents, errors);

  if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
    errors.push({ field: 'isActive', message: 'isActive must be a boolean' });
  }

  if (errors.length > 0) {
    return next(new AppError('Webhook configuration validation failed', 400, errors));
  }

  req.body.name = effectiveName;
  req.body.description = rawDescription;
  req.body.url = rawUrl;
  req.body.subscribedEvents = normalizedEvents;
  return next();
};

const validateUpdateWebhook = (req, res, next) => {
  const errors = [];
  const body = req.body || {};

  const updatableKeys = ['name', 'description', 'url', 'subscribedEvents', 'isActive'];
  const hasAnyField = updatableKeys.some((key) => body[key] !== undefined);

  if (!hasAnyField) {
    return next(
      new AppError(
        'At least one updatable field (name, description, url, subscribedEvents, isActive) is required',
        400
      )
    );
  }

  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length < 2 || name.length > 120) {
      errors.push({
        field: 'name',
        message: 'name must be a string between 2 and 120 characters'
      });
    } else {
      req.body.name = name;
    }
  }

  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.trim().length > 500) {
      errors.push({
        field: 'description',
        message: 'description must be a string of at most 500 characters'
      });
    } else {
      req.body.description = body.description.trim();
    }
  }

  if (body.url !== undefined) {
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    if (!url || url.length > 500 || !isValidHttpUrl(url)) {
      errors.push({
        field: 'url',
        message: 'url must be a valid HTTP or HTTPS URL (max 500 characters)'
      });
    } else {
      req.body.url = url;
    }
  }

  if (body.subscribedEvents !== undefined) {
    const normalizedEvents = validateSubscribedEvents(body.subscribedEvents, errors);
    if (normalizedEvents) {
      req.body.subscribedEvents = normalizedEvents;
    }
  }

  if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
    errors.push({ field: 'isActive', message: 'isActive must be a boolean' });
  }

  if (errors.length > 0) {
    return next(new AppError('Webhook update validation failed', 400, errors));
  }

  return next();
};

const validateListWebhooksQuery = (req, res, next) => {
  const errors = [];
  const { isActive, event, page, limit } = req.query;

  if (isActive !== undefined && !['true', 'false'].includes(String(isActive).toLowerCase())) {
    errors.push({ field: 'isActive', message: 'isActive must be true or false' });
  }

  if (event !== undefined && event !== '' && !SUPPORTED_WEBHOOK_EVENTS.includes(event)) {
    errors.push({
      field: 'event',
      message: `event must be one of: ${SUPPORTED_WEBHOOK_EVENTS.join(', ')}`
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

  if (errors.length > 0) {
    return next(new AppError('Invalid webhook query parameters', 400, errors));
  }

  return next();
};

const validatePaginationParams = (page, limit, errors) => {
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
};

const validateListDeliveryLogsQuery = (req, res, next) => {
  const errors = [];
  const { deliveryStatus, eventType, sortBy, sortOrder, page, limit } = req.query;

  if (
    deliveryStatus !== undefined &&
    deliveryStatus !== '' &&
    !DELIVERY_STATUSES.includes(deliveryStatus)
  ) {
    errors.push({
      field: 'deliveryStatus',
      message: `deliveryStatus must be one of: ${DELIVERY_STATUSES.join(', ')}`
    });
  }

  if (eventType !== undefined && eventType !== '' && !SUPPORTED_WEBHOOK_EVENTS.includes(eventType)) {
    errors.push({
      field: 'eventType',
      message: `eventType must be one of: ${SUPPORTED_WEBHOOK_EVENTS.join(', ')}`
    });
  }

  if (
    sortBy !== undefined &&
    sortBy !== '' &&
    !['deliveredAt', 'createdAt', 'attemptNumber', 'deliveryStatus'].includes(sortBy)
  ) {
    errors.push({
      field: 'sortBy',
      message: 'sortBy must be one of: deliveredAt, createdAt, attemptNumber, deliveryStatus'
    });
  }

  if (sortOrder !== undefined && !['asc', 'desc'].includes(String(sortOrder).toLowerCase())) {
    errors.push({ field: 'sortOrder', message: 'sortOrder must be asc or desc' });
  }

  validatePaginationParams(page, limit, errors);

  if (errors.length > 0) {
    return next(new AppError('Invalid delivery log query parameters', 400, errors));
  }

  return next();
};

const validateListWebhookEventsQuery = (req, res, next) => {
  const errors = [];
  const { eventType, page, limit } = req.query;

  if (eventType !== undefined && eventType !== '' && !SUPPORTED_WEBHOOK_EVENTS.includes(eventType)) {
    errors.push({
      field: 'eventType',
      message: `eventType must be one of: ${SUPPORTED_WEBHOOK_EVENTS.join(', ')}`
    });
  }

  validatePaginationParams(page, limit, errors);

  if (errors.length > 0) {
    return next(new AppError('Invalid webhook event query parameters', 400, errors));
  }

  return next();
};

module.exports = {
  validateCreateWebhook,
  validateUpdateWebhook,
  validateListWebhooksQuery,
  validateListDeliveryLogsQuery,
  validateListWebhookEventsQuery
};
