const express = require('express');
const dashboardController = require('../controllers/dashboard.controller');
const {
  validateRecentTransactionsQuery,
  validateAnalyticsQuery
} = require('../middleware/dashboard.validator');

const router = express.Router();

router.get('/stats', dashboardController.getStats);
router.get(
  '/recent-transactions',
  validateRecentTransactionsQuery,
  dashboardController.getRecentTransactions
);
router.get('/webhook-stats', dashboardController.getWebhookStats);
router.get('/analytics', validateAnalyticsQuery, dashboardController.getAnalytics);

module.exports = router;
