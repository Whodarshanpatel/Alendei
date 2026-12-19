const mongoose = require('mongoose');
const { SUPPORTED_WEBHOOK_EVENTS } = require('./WebhookConfiguration');

const DELIVERY_STATUSES = Object.freeze(['Success', 'Failed', 'Retrying']);

const webhookDeliveryLogSchema = new mongoose.Schema(
  {
    logId: {
      type: String,
      required: [true, 'logId is required'],
      trim: true,
      maxlength: [64, 'logId cannot exceed 64 characters']
    },
    eventRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebhookEvent',
      required: [true, 'eventRef is required']
    },
    eventId: {
      type: String,
      required: [true, 'eventId is required'],
      trim: true
    },
    eventType: {
      type: String,
      required: [true, 'eventType is required'],
      enum: SUPPORTED_WEBHOOK_EVENTS
    },
    webhookRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WebhookConfiguration',
      required: [true, 'webhookRef is required']
    },
    webhookId: {
      type: String,
      required: [true, 'webhookId is required'],
      trim: true
    },
    destinationUrl: {
      type: String,
      required: [true, 'destinationUrl is required'],
      trim: true
    },
    deliveryStatus: {
      type: String,
      required: [true, 'deliveryStatus is required'],
      enum: {
        values: DELIVERY_STATUSES,
        message: `deliveryStatus must be one of: ${DELIVERY_STATUSES.join(', ')}`
      }
    },
    httpStatus: {
      type: Number,
      default: null
    },
    responseMessage: {
      type: String,
      trim: true,
      maxlength: [2000, 'responseMessage cannot exceed 2000 characters'],
      default: null
    },
    attemptNumber: {
      type: Number,
      required: [true, 'attemptNumber is required'],
      min: [1, 'attemptNumber must be at least 1']
    },
    deliveredAt: {
      type: Date,
      required: [true, 'deliveredAt is required']
    },
    durationMs: {
      type: Number,
      min: 0,
      default: 0
    },
    errorDetails: {
      type: String,
      trim: true,
      maxlength: [1000, 'errorDetails cannot exceed 1000 characters'],
      default: null
    },
    nextRetryAt: {
      type: Date,
      default: null
    },
    retriedFromLogId: {
      type: String,
      trim: true,
      default: null
    },
    retriedByLogId: {
      type: String,
      trim: true,
      default: null
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

webhookDeliveryLogSchema.index({ logId: 1 }, { unique: true });
webhookDeliveryLogSchema.index({ eventId: 1, webhookId: 1, attemptNumber: 1 });
webhookDeliveryLogSchema.index({ webhookId: 1, deliveredAt: -1 });
webhookDeliveryLogSchema.index({ deliveryStatus: 1, deliveredAt: -1 });
webhookDeliveryLogSchema.index({ deliveredAt: -1 });

const WebhookDeliveryLog = mongoose.model('WebhookDeliveryLog', webhookDeliveryLogSchema);

module.exports = {
  WebhookDeliveryLog,
  DELIVERY_STATUSES
};
