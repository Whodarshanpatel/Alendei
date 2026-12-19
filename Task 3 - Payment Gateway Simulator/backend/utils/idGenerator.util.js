const crypto = require('crypto');

const formatUtcDateStamp = (date = new Date()) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
};

/**
 * Generates a unique prefixed identifier using cryptographically strong random bytes.
 * @param {string} prefix
 * @returns {string}
 */
const generatePrefixedId = (prefix) => {
  const dateStamp = formatUtcDateStamp();
  const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${dateStamp}-${randomHex}`;
};

const generatePaymentId = () => generatePrefixedId('PAY');

const generateOrderId = () => generatePrefixedId('ORD');

const generateTransactionReference = () => generatePrefixedId('TXN');

const generateWebhookId = () => generatePrefixedId('WHK');

const generateEventId = () => generatePrefixedId('EVT');

const generateDeliveryLogId = () => generatePrefixedId('DLV');

module.exports = {
  generatePrefixedId,
  generatePaymentId,
  generateOrderId,
  generateTransactionReference,
  generateWebhookId,
  generateEventId,
  generateDeliveryLogId
};
