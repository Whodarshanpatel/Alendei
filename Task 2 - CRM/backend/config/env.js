const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const parseOrigins = (value) => {
  if (!value || !value.trim()) {
    return isProduction ? [] : ['http://localhost:4200'];
  }
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const mongodbUri = (
  process.env.MONGODB_URI || (isProduction ? '' : 'mongodb://127.0.0.1:27017/crm_db')
).trim();

if (!mongodbUri) {
  throw new Error('MONGODB_URI is required in environment configuration.');
}

const corsOrigins = parseOrigins(process.env.CORS_ORIGIN);
if (isProduction && corsOrigins.length === 0) {
  throw new Error('CORS_ORIGIN must be configured in production mode.');
}

const webhookSecret = (
  process.env.PAYMENT_WEBHOOK_SECRET ||
  process.env.WEBHOOK_SECRET ||
  ''
).trim();

const env = Object.freeze({
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongodbUri,
  corsOrigins,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 300,
  webhookSecret
});

module.exports = env;
