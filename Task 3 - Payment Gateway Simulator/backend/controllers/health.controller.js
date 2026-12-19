const env = require('../config/env');
const { getDatabaseHealth } = require('../config/db');

/**
 * Reports service readiness and live MongoDB connectivity.
 */
const getHealth = async (req, res, next) => {
  try {
    const dbHealth = await getDatabaseHealth();
    const isHealthy = dbHealth.status === 'connected' && dbHealth.pingOk;

    res.status(isHealthy ? 200 : 503).json({
      success: isHealthy,
      data: {
        service: 'payment-gateway-simulator-backend',
        status: isHealthy ? 'ok' : 'degraded',
        environment: env.nodeEnv,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        database: dbHealth
      }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getHealth
};
