const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');

const router = express.Router();
const acceptedStatuses = new Set(['paid', 'failed', 'refunded']);

function isValidSecret(providedSecret, expectedSecret) {
  if (typeof providedSecret !== 'string' || !expectedSecret) {
    return false;
  }

  const providedBuffer = Buffer.from(providedSecret);
  const expectedBuffer = Buffer.from(expectedSecret);
  return (
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

router.post('/payment', async (req, res, next) => {
  try {
    const expectedSecret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return res
        .status(503)
        .json({ message: 'Payment webhook is not configured on this server.' });
    }

    if (!isValidSecret(req.get('x-webhook-secret'), expectedSecret)) {
      return res.status(401).json({ message: 'Invalid webhook secret.' });
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ message: 'Request body must be a JSON object.' });
    }

    const { orderId, status } = req.body;
    if (typeof orderId !== 'string' || !mongoose.isValidObjectId(orderId)) {
      return res.status(400).json({ message: 'A valid orderId is required.' });
    }
    if (!acceptedStatuses.has(status)) {
      return res.status(400).json({
        message: 'status must be paid, failed, or refunded.'
      });
    }

    const order = await Order.findByIdAndUpdate(
      orderId,
      { $set: { paymentStatus: status } },
      { new: true, runValidators: true }
    );

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    return res.json({ message: 'Payment status updated.', order });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
