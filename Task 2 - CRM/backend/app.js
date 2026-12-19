const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const apiLogger = require('./middleware/logger.middleware');
const { securityHeaders, sanitizeInputs } = require('./middleware/security.middleware');
const { createRateLimiter } = require('./middleware/rateLimit.middleware');
const apiRoutes = require('./routes');
const { AppError, notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders);

// CORS configuration with explicit origin whitelist
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError('Origin not allowed by CORS policy', 403));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Webhook-Signature'],
    exposedHeaders: ['Content-Disposition']
  })
);

// Preserve rawBody buffer for future Payment Gateway webhook signature verification
app.use(
  express.json({
    limit: '100kb',
    verify: (req, res, buf) => {
      if (req.originalUrl.startsWith('/api/webhooks')) {
        req.rawBody = buf;
      }
    }
  })
);
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Strip MongoDB operator keys ($ / .) from incoming inputs
app.use(sanitizeInputs);

// API request logging
app.use(apiLogger);

// Apply API rate limiting (skip long-lived SSE stream)
const apiRateLimiter = createRateLimiter();
app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/events')) {
    return next();
  }
  return apiRateLimiter(req, res, next);
});

// Root endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'CRM API Server is running',
    healthEndpoint: '/api/health'
  });
});

// Mount API routes
app.use('/api', apiRoutes);

// 404 & centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
