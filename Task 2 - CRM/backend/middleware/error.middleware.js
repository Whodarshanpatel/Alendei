/**
 * Operational application error with HTTP status code and optional field details.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Handles unmatched API routes with a structured 404 error.
 */
const notFoundHandler = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

/**
 * Normalizes Mongoose, MongoDB, JSON parsing, and operational errors into safe JSON responses.
 */
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.isOperational ? err.message : 'An unexpected server error occurred.';
  let details = err.details || null;

  // Mongoose invalid ObjectId
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path} format`;
  }

  // Mongoose schema validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    details = Object.values(err.errors).map((issue) => ({
      field: issue.path,
      message: issue.message
    }));
  }

  // MongoDB duplicate key error (e.g., duplicate customer email)
  if (err.code === 11000) {
    statusCode = 409;
    const duplicateFields = Object.keys(err.keyPattern || err.keyValue || {});
    const fieldLabel = duplicateFields.join(', ') || 'record';
    message = `A record with this ${fieldLabel} already exists`;
    details = duplicateFields.map((field) => ({
      field,
      message: `${field} must be unique`
    }));
  }

  // MongoDB connectivity / timeout errors (never leak internal host/port details)
  if (
    err.name === 'MongoServerSelectionError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoTimeoutError'
  ) {
    statusCode = 503;
    message = 'Database service is temporarily unavailable. Please try again later.';
    details = null;
  }

  // Oversized request payload
  if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request payload exceeds the maximum allowed size.';
  }

  // Malformed JSON request payload
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    statusCode = 400;
    message = 'Invalid JSON payload';
  }

  if (statusCode >= 500) {
    console.error(`[Server Error] ${req.method} ${req.originalUrl}:`, err);
  }

  const payload = {
    success: false,
    message
  };

  if (details) {
    payload.errors = details;
  }

  res.status(statusCode).json(payload);
};

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler
};
