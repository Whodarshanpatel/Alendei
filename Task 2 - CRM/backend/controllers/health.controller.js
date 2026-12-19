const env = require('../config/env');
const { getDatabaseStatus } = require('../config/db');

/**
 * Reports backend service status and live MongoDB connectivity.
 */
const getHealthStatus = async (req, res, next) => {
  try {
    const dbStatus = await getDatabaseStatus();
    const isHealthy = dbStatus.stateCode === 1 && dbStatus.pingOk;

    res.status(isHealthy ? 200 : 503).json({
      success: isHealthy,
      status: isHealthy ? 'healthy' : 'degraded',
      service: 'crm-backend',
      environment: env.nodeEnv,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbStatus
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getHealthStatus
};
