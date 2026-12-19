const express = require('express');
const healthRoutes = require('./health.routes');
const paymentRoutes = require('./payment.routes');
const webhookRoutes = require('./webhook.routes');
const webhookLogRoutes = require('./webhookLog.routes');
const dashboardRoutes = require('./dashboard.routes');
const eventsRoutes = require('./events.routes');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({
    success: true,
    data: {
      name: 'Payment Gateway Simulator & Webhook Management API',
      version: '1.0.0',
      phase: 7,
      endpoints: {
        health: '/api/health',
        dashboard: '/api/dashboard',
        payments: '/api/payments',
        transactions: '/api/payments/transactions',
        webhooks: '/api/webhooks',
        webhookEvents: '/api/webhooks/events',
        webhookLogs: '/api/webhook-logs'
      }
    }
  });
});

router.use('/health', healthRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/payments', paymentRoutes);
router.use('/webhooks', webhookRoutes);
router.use('/webhook-logs', webhookLogRoutes);
router.use('/events', eventsRoutes);

module.exports = router;
