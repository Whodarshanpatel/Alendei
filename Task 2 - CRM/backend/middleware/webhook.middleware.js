const crypto = require('crypto');
const env = require('../config/env');
const { AppError } = require('./error.middleware');

/**
 * Verifies incoming Payment Gateway Simulator webhook signatures using HMAC-SHA256
 * over the exact raw request body and a timing-safe comparison.
 */
const verifyWebhookSignature = (req, res, next) => {
  if (!env.webhookSecret) {
    return next(
      new AppError('Webhook signing secret is not configured on the CRM server', 503)
    );
  }

  const rawSignatureHeader = req.get('X-Webhook-Signature');
  if (!rawSignatureHeader || typeof rawSignatureHeader !== 'string') {
    return next(new AppError('Missing X-Webhook-Signature header', 401));
  }

  if (!Buffer.isBuffer(req.rawBody)) {
    return next(new AppError('Raw request body is unavailable for signature verification', 400));
  }

  const normalizedIncoming = rawSignatureHeader
    .trim()
    .replace(/^sha256=/i, '')
    .toLowerCase();

  if (!/^[a-f0-9]{64}$/.test(normalizedIncoming)) {
    return next(new AppError('Invalid webhook signature', 401));
  }

  const expectedHex = crypto
    .createHmac('sha256', env.webhookSecret)
    .update(req.rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(normalizedIncoming, 'utf8');

  if (
    expectedBuf.length !== receivedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    return next(new AppError('Invalid webhook signature', 401));
  }

  req.webhookMeta = {
    verified: true,
    hasRawBody: true
  };

  return next();
};

module.exports = {
  verifyWebhookSignature
};
