const mongoose = require('mongoose');

const PAYMENT_EVENT_TYPES = Object.freeze([
  'payment.success',
  'payment.failed',
  'payment.refunded'
]);

const paymentEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'eventId is required'],
      trim: true,
      maxlength: [80, 'eventId cannot exceed 80 characters']
    },
    eventType: {
      type: String,
      required: [true, 'eventType is required'],
      enum: {
        values: PAYMENT_EVENT_TYPES,
        message: `eventType must be one of: ${PAYMENT_EVENT_TYPES.join(', ')}`
      }
    },
    customerRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'customerRef is required']
    },
    customerId: {
      type: String,
      required: [true, 'customerId is required'],
      trim: true,
      uppercase: true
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
    amount: {
      type: Number,
      required: [true, 'amount is required'],
      min: [0.01, 'amount must be greater than 0']
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR'
    },
    paymentStatus: {
      type: String,
      required: [true, 'paymentStatus is required'],
      trim: true
    },
    transactionReference: {
      type: String,
      trim: true,
      default: null
    },
    failureReason: {
      type: String,
      trim: true,
      default: null
    },
    refundReason: {
      type: String,
      trim: true,
      default: null
    },
    paymentMethod: {
      type: String,
      trim: true,
      default: 'Simulated'
    },
    eventTimestamp: {
      type: Date,
      required: [true, 'eventTimestamp is required']
    },
    processedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

paymentEventSchema.index({ eventId: 1 }, { unique: true });
paymentEventSchema.index({ customerId: 1, eventTimestamp: -1 });
paymentEventSchema.index({ paymentId: 1 });
paymentEventSchema.index({ eventType: 1, eventTimestamp: -1 });

module.exports = mongoose.model('PaymentEvent', paymentEventSchema);
