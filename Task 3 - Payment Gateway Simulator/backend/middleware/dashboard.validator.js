const { AppError } = require('./error.middleware');

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;

const parseDateParam = (rawValue, isEndOfDay) => {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return null;
  }
  const trimmed = rawValue.trim();

  if (ISO_DATE_ONLY_REGEX.test(trimmed)) {
    const suffix = isEndOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
    const parsed = new Date(`${trimmed}${suffix}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const validateRecentTransactionsQuery = (req, res, next) => {
  if (req.query.limit !== undefined) {
    const parsedLimit = Number.parseInt(req.query.limit, 10);
    if (Number.isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      return next(
        new AppError('Invalid query parameters', 400, [
          { field: 'limit', message: 'limit must be an integer between 1 and 50' }
        ])
      );
    }
  }
  return next();
};

const validateAnalyticsQuery = (req, res, next) => {
  const errors = [];
  const { startDate: rawStart, endDate: rawEnd, days: rawDays } = req.query;

  let startDate = null;
  let endDate = null;

  if (rawDays !== undefined) {
    const parsedDays = Number.parseInt(rawDays, 10);
    if (Number.isNaN(parsedDays) || parsedDays < 1 || parsedDays > MAX_RANGE_DAYS) {
      errors.push({
        field: 'days',
        message: `days must be an integer between 1 and ${MAX_RANGE_DAYS}`
      });
    }
  }

  if (rawStart !== undefined) {
    startDate = parseDateParam(rawStart, false);
    if (!startDate) {
      errors.push({
        field: 'startDate',
        message: 'startDate must be a valid ISO date (e.g. YYYY-MM-DD)'
      });
    }
  }

  if (rawEnd !== undefined) {
    endDate = parseDateParam(rawEnd, true);
    if (!endDate) {
      errors.push({
        field: 'endDate',
        message: 'endDate must be a valid ISO date (e.g. YYYY-MM-DD)'
      });
    }
  }

  if (errors.length === 0) {
    const now = new Date();
    const defaultDays = rawDays !== undefined ? Number.parseInt(rawDays, 10) : 30;

    if (!endDate) {
      endDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
      );
    }
    if (!startDate) {
      const startBase = new Date(endDate);
      startBase.setUTCDate(startBase.getUTCDate() - (defaultDays - 1));
      startDate = new Date(
        Date.UTC(
          startBase.getUTCFullYear(),
          startBase.getUTCMonth(),
          startBase.getUTCDate(),
          0,
          0,
          0,
          0
        )
      );
    }

    if (startDate > endDate) {
      errors.push({
        field: 'startDate',
        message: 'startDate must be earlier than or equal to endDate'
      });
    } else {
      const diffDays = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays > MAX_RANGE_DAYS) {
        errors.push({
          field: 'dateRange',
          message: `Date range cannot exceed ${MAX_RANGE_DAYS} days`
        });
      }
    }
  }

  if (errors.length > 0) {
    return next(new AppError('Invalid analytics date range parameters', 400, errors));
  }

  req.analyticsRange = { startDate, endDate };
  return next();
};

module.exports = {
  validateRecentTransactionsQuery,
  validateAnalyticsQuery
};
