const mongoose = require('mongoose');

const SUPPORTED_WEBHOOK_EVENTS = Object.freeze([
  'payment.created',
  'payment.success',
  'payment.failed',
  'payment.refunded'
]);

const isValidHttpUrl = (value) => {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

const webhookConfigurationSchema = new mongoose.Schema(
  {
    webhookId: {
      type: String,
      required: [true, 'webhookId is required'],
      trim: true,
      maxlength: [64, 'webhookId cannot exceed 64 characters']
    },
    name: {
      type: String,
      required: [true, 'name is required'],
      trim: true,
      minlength: [2, 'name must be at least 2 characters'],
      maxlength: [120, 'name cannot exceed 120 characters']
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'description cannot exceed 500 characters'],
      default: ''
    },
    url: {
      type: String,
      required: [true, 'url is required'],
      trim: true,
      maxlength: [500, 'url cannot exceed 500 characters'],
      validate: {
        validator: isValidHttpUrl,
        message: 'url must be a valid HTTP or HTTPS URL'
      }
    },
    subscribedEvents: {
      type: [String],
      required: [true, 'subscribedEvents is required'],
      validate: [
        {
          validator: (events) => Array.isArray(events) && events.length > 0,
          message: 'subscribedEvents must contain at least one event'
        },
        {
          validator: (events) =>
            Array.isArray(events) && events.every((evt) => SUPPORTED_WEBHOOK_EVENTS.includes(evt)),
          message: `subscribedEvents can only include: ${SUPPORTED_WEBHOOK_EVENTS.join(', ')}`
        }
      ]
    },
    signingSecret: {
      type: String,
      required: [true, 'signingSecret is required'],
      select: false
    },
    secretMasked: {
      type: String,
      required: [true, 'secretMasked is required'],
      trim: true
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true
    }
  },
  {
    timestamps: true,
    versionKey: false
  }
);

webhookConfigurationSchema.index({ webhookId: 1 }, { unique: true });
webhookConfigurationSchema.index({ url: 1 }, { unique: true });
webhookConfigurationSchema.index({ isActive: 1, subscribedEvents: 1 });
webhookConfigurationSchema.index({ createdAt: -1 });

const WebhookConfiguration = mongoose.model('WebhookConfiguration', webhookConfigurationSchema);

module.exports = {
  WebhookConfiguration,
  SUPPORTED_WEBHOOK_EVENTS,
  isValidHttpUrl
};
