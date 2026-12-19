const axios = require('axios');
const env = require('../config/env');
const { AppError } = require('../middleware/error.middleware');
const {
  WebhookConfiguration,
  isValidHttpUrl
} = require('../models/WebhookConfiguration');
const { generateWebhookId } = require('../utils/idGenerator.util');
const { maskWebhookSecret } = require('../utils/crypto.util');

const CRM_DEFAULT_EVENTS = Object.freeze([
  'payment.success',
  'payment.failed',
  'payment.refunded'
]);

const normalizeUrl = (rawUrl) => {
  const parsed = new URL(rawUrl.trim());
  const normalizedPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host.toLowerCase()}${normalizedPath}${parsed.search}`;
};

/**
 * Ensures the CRM webhook configuration is registered when CRM_WEBHOOK_URL and
 * CRM_WEBHOOK_SECRET environment variables are configured.
 */
const syncCrmWebhookConfiguration = async () => {
  if (!env.crmWebhookUrl || !env.crmWebhookSecret) {
    return null;
  }

  if (!isValidHttpUrl(env.crmWebhookUrl)) {
    console.warn('[CRM Integration] Skipping auto-registration: CRM_WEBHOOK_URL is not a valid HTTP/HTTPS URL.');
    return null;
  }

  const normalizedUrl = normalizeUrl(env.crmWebhookUrl);
  const secretMasked = maskWebhookSecret(env.crmWebhookSecret);

  const existing = await WebhookConfiguration.findOne({ url: normalizedUrl }).select('+signingSecret');
  if (existing) {
    if (existing.signingSecret !== env.crmWebhookSecret) {
      existing.signingSecret = env.crmWebhookSecret;
      existing.secretMasked = secretMasked;
      await existing.save();
      console.log(`[CRM Integration] Synced signing secret for CRM webhook ${existing.webhookId}.`);
    }
    return existing;
  }

  const webhookId = generateWebhookId();
  const created = await WebhookConfiguration.create({
    webhookId,
    name: 'PulseCRM Payment Receiver',
    description: 'Auto-configured CRM webhook endpoint from environment variables',
    url: normalizedUrl,
    subscribedEvents: [...CRM_DEFAULT_EVENTS],
    signingSecret: env.crmWebhookSecret,
    secretMasked,
    isActive: true
  });

  console.log(`[CRM Integration] Registered CRM webhook ${created.webhookId} -> ${normalizedUrl}`);
  return created;
};

/**
 * Verifies against CRM API that a customerId exists when CRM_API_URL is configured
 * and CRM is reachable. Rejects unknown customer IDs with 400 Bad Request so
 * payments are not orphaned from CRM.
 */
const verifyCrmCustomerExists = async (customerId) => {
  if (!env.crmApiUrl) {
    return null;
  }

  const trimmedId = String(customerId || '').trim();
  if (!trimmedId) {
    throw new AppError('customerId is required', 400, [
      { field: 'customerId', message: 'customerId is required' }
    ]);
  }

  try {
    const response = await axios.get(
      `${env.crmApiUrl}/customers/${encodeURIComponent(trimmedId)}`,
      {
        timeout: 3000,
        validateStatus: () => true
      }
    );

    if (response.status === 200 && response.data?.data) {
      return response.data.data;
    }

    if (response.status === 404 || response.status === 400) {
      throw new AppError(
        `Customer '${trimmedId}' does not exist in CRM. Select an existing CRM customer or create the customer in CRM first.`,
        400,
        [
          {
            field: 'customerId',
            message: `Customer '${trimmedId}' was not found in CRM`
          }
        ]
      );
    }

    return null;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    // Preserve Payment System availability if CRM is temporarily offline.
    console.warn(
      `[CRM Integration] Could not reach CRM to verify customer '${trimmedId}': ${err.message}`
    );
    return null;
  }
};

module.exports = {
  syncCrmWebhookConfiguration,
  verifyCrmCustomerExists
};
