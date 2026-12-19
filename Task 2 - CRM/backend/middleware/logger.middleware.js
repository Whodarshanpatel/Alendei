const morgan = require('morgan');
const env = require('../config/env');

/**
 * Returns HTTP request logging middleware configured for the active environment.
 */
const apiLogger = morgan(env.nodeEnv === 'production' ? 'combined' : 'dev');

module.exports = apiLogger;
