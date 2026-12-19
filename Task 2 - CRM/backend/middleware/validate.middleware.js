const { validationResult } = require('express-validator');
const { AppError } = require('./error.middleware');

/**
 * Collects express-validator errors and forwards a normalized 400 AppError.
 */
const handleValidation = (req, res, next) => {
  const result = validationResult(req);

  if (result.isEmpty()) {
    return next();
  }

  const details = result.array({ onlyFirstError: true }).map((err) => ({
    field: err.path || err.param,
    message: err.msg
  }));

  return next(new AppError('Validation failed', 400, details));
};

module.exports = handleValidation;
