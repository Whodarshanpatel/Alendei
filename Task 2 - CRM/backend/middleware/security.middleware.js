/**
 * Sets defensive HTTP security headers for API responses.
 */
const securityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
};

/**
 * Recursively removes keys starting with "$" or containing "." to prevent NoSQL operator injection.
 */
const sanitizeObject = (value) => {
  if (Array.isArray(value)) {
    return value.map(sanitizeObject);
  }

  if (value && typeof value === 'object') {
    const cleaned = {};
    for (const [key, nested] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      cleaned[key] = sanitizeObject(nested);
    }
    return cleaned;
  }

  return value;
};

/**
 * Express middleware sanitizing req.body, req.query, and req.params in place.
 */
const sanitizeInputs = (req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const sanitizedQuery = sanitizeObject(req.query);
    for (const key of Object.keys(req.query)) {
      if (!(key in sanitizedQuery)) {
        delete req.query[key];
      } else {
        req.query[key] = sanitizedQuery[key];
      }
    }
  }
  if (req.params && typeof req.params === 'object') {
    const sanitizedParams = sanitizeObject(req.params);
    for (const key of Object.keys(req.params)) {
      req.params[key] = sanitizedParams[key];
    }
  }
  next();
};

module.exports = {
  securityHeaders,
  sanitizeInputs
};
