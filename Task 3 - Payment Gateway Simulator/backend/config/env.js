const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const parseOrigins = (rawOrigins) => {
  if (!rawOrigins || !rawOrigins.trim()) {
    return isProduction ? [] : ['http://localhost:4201'];
  }
  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const parsePositiveInt = (rawValue, fallback) => {
  const parsed = Number.parseInt(String(rawValue ?? fallback), 10);
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
};

const port = Number.parseInt(process.env.PORT || '5001', 10);
if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT environment variable: ${process.env.PORT}`);
}

const mongoUri = (
  process.env.MONGODB_URI || (isProduction ? '' : 'mongodb://127.0.0.1:27017/payment_gateway_db')
).trim();
if (!mongoUri) {
  throw new Error('MONGODB_URI environment variable is required.');
}

const corsOrigins = parseOrigins(process.env.CORS_ORIGIN);
if (isProduction && corsOrigins.length === 0) {
  throw new Error('CORS_ORIGIN must be configured in production mode.');
}

const webhookMaxRetries = parsePositiveInt(process.env.WEBHOOK_MAX_RETRIES, 3);
const webhookMaxAutoRetries = Math.min(
  webhookMaxRetries,
  parsePositiveInt(process.env.WEBHOOK_MAX_AUTO_RETRIES, 2)
);

const deriveCrmApiUrl = (webhookUrl) => {
  if (!webhookUrl) {
    return '';
  }
  try {
    const parsed = new URL(webhookUrl);
    return `${parsed.origin}/api`;
  } catch {
    return '';
  }
};

const crmWebhookUrl = (process.env.CRM_WEBHOOK_URL || '').trim();
const crmApiUrl =
  process.env.CRM_API_URL !== undefined
    ? process.env.CRM_API_URL.trim().replace(/\/+$/, '')
    : deriveCrmApiUrl(crmWebhookUrl);

const env = Object.freeze({
  port,
  nodeEnv,
  isProduction,
  mongoUri,
  corsOrigins,
  webhookTimeoutMs: parsePositiveInt(process.env.WEBHOOK_TIMEOUT_MS, 5000),
  webhookMaxRetries,
  webhookMaxAutoRetries,
  webhookRetryBaseDelayMs: parsePositiveInt(process.env.WEBHOOK_RETRY_BASE_DELAY_MS, 1000),
  crmApiUrl,
  crmWebhookUrl,
  crmWebhookSecret: (process.env.CRM_WEBHOOK_SECRET || '').trim()
});

module.exports = env;
