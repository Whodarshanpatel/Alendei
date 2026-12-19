const crypto = require('crypto');

const SECRET_PREFIX = 'whsec_';

/**
 * Generates a cryptographically secure random webhook signing secret.
 * @returns {string}
 */
const generateWebhookSecret = () => {
  const randomHex = crypto.randomBytes(24).toString('hex');
  return `${SECRET_PREFIX}${randomHex}`;
};

/**
 * Masks a signing secret so only prefix and last 4 characters are visible.
 * @param {string} secret
 * @returns {string}
 */
const maskWebhookSecret = (secret) => {
  if (!secret || typeof secret !== 'string') {
    return 'whsec_••••••••';
  }
  const last4 = secret.slice(-4);
  return `${SECRET_PREFIX}••••••••••••••••${last4}`;
};

/**
 * Computes an HMAC-SHA256 hex signature for a serialized JSON webhook payload.
 * @param {string} rawPayload
 * @param {string} secret
 * @returns {string}
 */
const signWebhookPayload = (rawPayload, secret) =>
  crypto.createHmac('sha256', secret).update(rawPayload, 'utf8').digest('hex');

/**
 * Performs a constant-time HMAC-SHA256 signature verification.
 * @param {string} rawPayload
 * @param {string} secret
 * @param {string} receivedSignature
 * @returns {boolean}
 */
const verifyWebhookSignature = (rawPayload, secret, receivedSignature) => {
  if (!rawPayload || !secret || typeof receivedSignature !== 'string') {
    return false;
  }
  const expected = signWebhookPayload(rawPayload, secret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(receivedSignature.trim(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
};

module.exports = {
  generateWebhookSecret,
  maskWebhookSecret,
  signWebhookPayload,
  verifyWebhookSignature
};
