const express = require('express');
const healthRoutes = require('./health.routes');
const customerRoutes = require('./customer.routes');
const dashboardRoutes = require('./dashboard.routes');
const webhookRoutes = require('./webhook.routes');
const eventsRoutes = require('./events.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/customers', customerRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/webhooks', webhookRoutes);
router.use('/events', eventsRoutes);

module.exports = router;
