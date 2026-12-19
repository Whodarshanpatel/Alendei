const mongoose = require('mongoose');
const Counter = require('./counter.model');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const paymentSummarySchema = new mongoose.Schema(
  {
    lastPaymentStatus: {
      type: String,
      enum: ['none', 'success', 'failed', 'refunded'],
      default: 'none'
    },
    lastPaymentAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    lastPaymentAt: {
      type: Date,
      default: null
    },
    lastTransactionId: {
      type: String,
      trim: true,
      default: ''
    },
    latestPaymentId: {
      type: String,
      trim: true,
      default: ''
    },
    latestOrderId: {
      type: String,
      trim: true,
      default: ''
    },
    latestCurrency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR'
    },
    latestEventId: {
      type: String,
      trim: true,
      default: ''
    },
    latestFailureReason: {
      type: String,
      trim: true,
      default: ''
    },
    latestRefundReason: {
      type: String,
      trim: true,
      default: ''
    },
    totalPaid: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    customerId: {
      type: String,
      unique: true,
      trim: true,
      uppercase: true
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [120, 'Full name cannot exceed 120 characters']
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: [160, 'Email address cannot exceed 160 characters'],
      match: [EMAIL_REGEX, 'Please provide a valid email address']
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      minlength: [7, 'Phone number must be at least 7 characters'],
      maxlength: [25, 'Phone number cannot exceed 25 characters']
    },
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: [2, 'Company name must be at least 2 characters'],
      maxlength: [120, 'Company name cannot exceed 120 characters']
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: [100, 'Job title cannot exceed 100 characters'],
      default: ''
    },
    address: {
      type: String,
      trim: true,
      maxlength: [250, 'Address cannot exceed 250 characters'],
      default: ''
    },
    city: {
      type: String,
      trim: true,
      maxlength: [100, 'City cannot exceed 100 characters'],
      default: ''
    },
    state: {
      type: String,
      trim: true,
      maxlength: [100, 'State cannot exceed 100 characters'],
      default: ''
    },
    country: {
      type: String,
      trim: true,
      maxlength: [100, 'Country cannot exceed 100 characters'],
      default: ''
    },
    status: {
      type: String,
      enum: {
        values: ['Active', 'Inactive'],
        message: 'Status must be either Active or Inactive'
      },
      default: 'Active'
    },
    source: {
      type: String,
      trim: true,
      maxlength: [80, 'Customer source cannot exceed 80 characters'],
      default: 'Website'
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Notes cannot exceed 2000 characters'],
      default: ''
    },
    // Integration-ready payment metadata for future Payment Gateway Simulator webhooks
    paymentSummary: {
      type: paymentSummarySchema,
      default: () => ({})
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

customerSchema.index({ status: 1 });
customerSchema.index({ companyName: 1 });
customerSchema.index({ createdAt: -1 });

/**
 * Generates an atomic human-readable customerId (e.g., CUST-1001) before first save.
 */
customerSchema.pre('save', async function generateCustomerId(next) {
  if (!this.isNew || this.customerId) {
    return next();
  }

  try {
    const seq = await Counter.getNextSequence('customerId');
    this.customerId = `CUST-${seq}`;
    return next();
  } catch (error) {
    return next(error);
  }
});

module.exports = mongoose.model('Customer', customerSchema);
