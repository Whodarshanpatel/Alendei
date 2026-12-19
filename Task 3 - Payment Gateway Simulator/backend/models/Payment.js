const mongoose = require('mongoose');

const PAYMENT_STATUSES = Object.freeze([
  'Created',
  'Pending',
  'Success',
  'Failed',
  'Refunded'
]);

const SUPPORTED_CURRENCIES = Object.freeze(['INR']);

const PAYMENT_METHODS = Object.freeze([
  'UPI',
  'Card',
  'NetBanking',
  'Wallet',
  'Simulated'
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const transactionAttemptSchema = new mongoose.Schema(
  {
    attemptNumber: {
      type: Number,
      required: true,
      min: 1
    },
    paymentId: {
      type: String,
      required: true,
      trim: true
    },
    orderId: {
      type: String,
      required: true,
      trim: true
    },
    amount: {
      type: Number,
      required: true
    },
    currency: {
      type: String,
      required: true,
      uppercase: true
    },
    status: {
      type: String,
      required: true,
      enum: PAYMENT_STATUSES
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
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: 'Simulated'
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  {
    _id: false
  }
);

const paymentSchema = new mongoose.Schema(
  {
    paymentId: {
      type: String,
      required: [true, 'paymentId is required'],
      trim: true,
      maxlength: [64, 'paymentId cannot exceed 64 characters']
    },
    orderId: {
      type: String,
      required: [true, 'orderId is required'],
      trim: true,
      maxlength: [64, 'orderId cannot exceed 64 characters']
    },
    customerId: {
      type: String,
      required: [true, 'customerId is required'],
      trim: true,
      maxlength: [64, 'customerId cannot exceed 64 characters']
    },
    customerName: {
      type: String,
      required: [true, 'customerName is required'],
      trim: true,
      minlength: [2, 'customerName must be at least 2 characters'],
      maxlength: [120, 'customerName cannot exceed 120 characters']
    },
    customerEmail: {
      type: String,
      required: [true, 'customerEmail is required'],
      trim: true,
      lowercase: true,
      maxlength: [160, 'customerEmail cannot exceed 160 characters'],
      match: [EMAIL_REGEX, 'customerEmail must be a valid email address']
    },
    amount: {
      type: Number,
      required: [true, 'amount is required'],
      validate: {
        validator: (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
        message: 'amount must be a finite number greater than 0'
      }
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      enum: {
        values: SUPPORTED_CURRENCIES,
        message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`
      },
      default: 'INR'
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'description cannot exceed 500 characters'],
      default: ''
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: PAYMENT_STATUSES,
        message: `status must be one of: ${PAYMENT_STATUSES.join(', ')}`
      },
      default: 'Created'
    },
    transactionReference: {
      type: String,
      trim: true,
      maxlength: [64, 'transactionReference cannot exceed 64 characters'],
      default: null
    },
    paymentMethod: {
      type: String,
      trim: true,
      enum: {
        values: PAYMENT_METHODS,
        message: `paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}`
      },
      default: 'Simulated'
    },
    failureReason: {
      type: String,
      trim: true,
      maxlength: [300, 'failureReason cannot exceed 300 characters'],
      default: null
    },
    refundReason: {
      type: String,
      trim: true,
      maxlength: [300, 'refundReason cannot exceed 300 characters'],
      default: null
    },
    simulatedAt: {
      type: Date,
      default: null
    },
    refundedAt: {
      type: Date,
      default: null
    },
    transactionHistory: {
      type: [transactionAttemptSchema],
      default: []
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

paymentSchema.index({ paymentId: 1 }, { unique: true });
paymentSchema.index({ orderId: 1 }, { unique: true });
paymentSchema.index(
  { transactionReference: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionReference: { $type: 'string' } }
  }
);
paymentSchema.index({ customerId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ createdAt: -1 });

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = {
  Payment,
  PAYMENT_STATUSES,
  SUPPORTED_CURRENCIES,
  PAYMENT_METHODS
};
