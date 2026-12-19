const mongoose = require('mongoose');
const { WebhookConfiguration } = require('../models/WebhookConfiguration');
const { AppError } = require('../middleware/error.middleware');
const { generateWebhookId } = require('../utils/idGenerator.util');
const { generateWebhookSecret, maskWebhookSecret } = require('../utils/crypto.util');
const realtimeService = require('./realtime.service');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeUrl = (rawUrl) => {
  const parsed = new URL(rawUrl.trim());
  const normalizedPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host.toLowerCase()}${normalizedPath}${parsed.search}`;
};

const buildIdentifierQuery = (identifier) => {
  const trimmed = String(identifier || '').trim();
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return { $or: [{ webhookId: trimmed }, { _id: trimmed }] };
  }
  return { webhookId: trimmed };
};

const sanitizeWebhookDoc = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.signingSecret;
  return obj;
};

const findWebhookOrFail = async (identifier) => {
  const webhook = await WebhookConfiguration.findOne(buildIdentifierQuery(identifier));
  if (!webhook) {
    throw new AppError(`Webhook configuration not found for identifier: ${identifier}`, 404);
  }
  return webhook;
};

const generateUniqueWebhookId = async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = generateWebhookId();
    const exists = await WebhookConfiguration.exists({ webhookId: candidate });
    if (!exists) {
      return candidate;
    }
  }
  throw new AppError('Failed to generate a unique webhookId', 500);
};

/**
 * Registers a new webhook configuration with a cryptographically secure signing secret.
 * Returns the full signingSecret only once upon creation.
 */
const createWebhook = async (payload) => {
  const normalizedUrl = normalizeUrl(payload.url);

  const duplicateUrl = await WebhookConfiguration.exists({ url: normalizedUrl });
  if (duplicateUrl) {
    throw new AppError(
      `A webhook configuration for URL '${normalizedUrl}' already exists`,
      409,
      { field: 'url', value: normalizedUrl }
    );
  }

  const webhookId = await generateUniqueWebhookId();
  const signingSecret = generateWebhookSecret();
  const secretMasked = maskWebhookSecret(signingSecret);

  try {
    const created = await WebhookConfiguration.create({
      webhookId,
      name: payload.name,
      description: payload.description || '',
      url: normalizedUrl,
      subscribedEvents: payload.subscribedEvents,
      signingSecret,
      secretMasked,
      isActive: payload.isActive !== undefined ? payload.isActive : true
    });

    const responseData = sanitizeWebhookDoc(created);
    responseData.signingSecret = signingSecret;
    realtimeService.broadcast('paysim.updated', {
      scope: 'webhook',
      action: 'webhook.created',
      id: created.webhookId
    });
    return responseData;
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError(
        `Duplicate webhook configuration for '${normalizedUrl}'`,
        409,
        err.keyValue
      );
    }
    throw err;
  }
};

/**
 * Lists webhook configurations without exposing signing secrets.
 */
const listWebhooks = async (query = {}) => {
  const filter = {};

  if (query.isActive !== undefined) {
    filter.isActive = String(query.isActive).toLowerCase() === 'true';
  }

  if (query.event) {
    filter.subscribedEvents = query.event;
  }

  if (query.search && String(query.search).trim()) {
    const regex = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    filter.$or = [
      { webhookId: regex },
      { name: regex },
      { description: regex },
      { url: regex }
    ];
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    WebhookConfiguration.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WebhookConfiguration.countDocuments(filter)
  ]);

  return {
    items: items.map(sanitizeWebhookDoc),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
};

/**
 * Retrieves a single webhook configuration by webhookId or _id without exposing signingSecret.
 */
const getWebhookById = async (identifier) => {
  const webhook = await findWebhookOrFail(identifier);
  return sanitizeWebhookDoc(webhook);
};

/**
 * Updates URL, name, description, subscribedEvents, or active status for a webhook configuration.
 */
const updateWebhook = async (identifier, payload) => {
  const webhook = await findWebhookOrFail(identifier);

  if (payload.url !== undefined) {
    const normalizedUrl = normalizeUrl(payload.url);
    const duplicate = await WebhookConfiguration.exists({
      url: normalizedUrl,
      _id: { $ne: webhook._id }
    });
    if (duplicate) {
      throw new AppError(
        `Another webhook configuration already uses URL '${normalizedUrl}'`,
        409,
        { field: 'url', value: normalizedUrl }
      );
    }
    webhook.url = normalizedUrl;
  }

  if (payload.name !== undefined) {
    webhook.name = payload.name;
  }
  if (payload.description !== undefined) {
    webhook.description = payload.description;
  }
  if (payload.subscribedEvents !== undefined) {
    webhook.subscribedEvents = payload.subscribedEvents;
  }
  if (payload.isActive !== undefined) {
    webhook.isActive = payload.isActive;
  }

  await webhook.save();
  realtimeService.broadcast('paysim.updated', {
    scope: 'webhook',
    action: 'webhook.updated',
    id: webhook.webhookId
  });
  return sanitizeWebhookDoc(webhook);
};

/**
 * Deletes a webhook configuration by webhookId or _id.
 */
const deleteWebhook = async (identifier) => {
  const webhook = await findWebhookOrFail(identifier);
  await WebhookConfiguration.deleteOne({ _id: webhook._id });
  realtimeService.broadcast('paysim.updated', {
    scope: 'webhook',
    action: 'webhook.deleted',
    id: webhook.webhookId
  });
  return sanitizeWebhookDoc(webhook);
};

module.exports = {
  createWebhook,
  listWebhooks,
  getWebhookById,
  updateWebhook,
  deleteWebhook
};
