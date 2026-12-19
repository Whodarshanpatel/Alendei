const mongoose = require('mongoose');
const { SUPPORTED_WEBHOOK_EVENTS } = require('./WebhookConfiguration');
const { PAYMENT_STATUSES } = require('./Payment');

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'eventId is required'],
      trim: true,
      maxlength: [64, 'eventId cannot exceed 64 characters']
    },
    idempotencyKey: {
      type: String,
      required: [true, 'idempotencyKey is required'],
      trim: true,
      maxlength: [140, 'idempotencyKey cannot exceed 140 characters']
    },
    eventType: {
      type: String,
      required: [true, 'eventType is required'],
      enum: {
        values: SUPPORTED_WEBHOOK_EVENTS,
        message: `eventType must be one of: ${SUPPORTED_WEBHOOK_EVENTS.join(', ')}`
      }
    },
    paymentRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: [true, 'paymentRef is required']
    },
    paymentId: {
      type: String,
      required: [true, 'paymentId is required'],
      trim: true
    },
    orderId: {
      type: String,
      required: [true, 'orderId is required'],
      trim: true
    },
    customerId: {
      type: String,
      required: [true, 'customerId is required'],
      trim: true
    },
    amount: {
      type: Number,
      required: [true, 'amount is required'],
      min: [0.01, 'amount must be greater than 0']
    },
    currency: {
      type: String,
      required: [true, 'currency is required'],
      trim: true,
      uppercase: true
    },
    paymentStatus: {
      type: String,
      required: [true, 'paymentStatus is required'],
      enum: PAYMENT_STATUSES
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'payload is required']
    },
    eventTimestamp: {
      type: Date,
      required: [true, 'eventTimestamp is required']
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

webhookEventSchema.index({ eventId: 1 }, { unique: true });
webhookEventSchema.index({ idempotencyKey: 1 }, { unique: true });
webhookEventSchema.index({ paymentId: 1, eventType: 1 });
webhookEventSchema.index({ eventType: 1, createdAt: -1 });
webhookEventSchema.index({ createdAt: -1 });

const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);

module.exports = {
  WebhookEvent
};
