const env = require('../config/env');

class AppError extends Error {
  /**
   * @param {string} message
   * @param {number} statusCode
   * @param {unknown} [details]
   */
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const notFoundHandler = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message =
    err.isOperational || env.nodeEnv !== 'production'
      ? err.message || 'Internal server error'
      : 'An unexpected server error occurred.';
  let details = err.details || null;

  if (err.type === 'entity.too.large' || err.status === 413) {
    statusCode = 413;
    message = 'Request payload exceeds the maximum allowed size.';
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON request body';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    details = Object.values(err.errors || {}).map((item) => ({
      field: item.path,
      message: item.message
    }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'Duplicate resource conflict';
    details = err.keyValue || null;
  } else if (
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoTimeoutError'
  ) {
    statusCode = 503;
    message = 'Database service is temporarily unavailable. Please try again later.';
    details = null;
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error('[Error]', err);
  }

  const payload = {
    success: false,
    error: {
      message,
      ...(details ? { details } : {})
    }
  };

  if (env.nodeEnv === 'development' && statusCode >= 500) {
    payload.error.stack = err.stack;
  }

  res.status(statusCode).json(payload);
};

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler
};
