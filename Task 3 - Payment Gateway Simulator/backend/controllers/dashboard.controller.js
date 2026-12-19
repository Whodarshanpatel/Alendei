const dashboardService = require('../services/dashboard.service');

const getStats = async (req, res, next) => {
  try {
    const stats = await dashboardService.getPaymentStats();
    res.status(200).json({
      success: true,
      data: stats
    });
  } catch (err) {
    next(err);
  }
};

const getRecentTransactions = async (req, res, next) => {
  try {
    const transactions = await dashboardService.getRecentTransactions(req.query.limit);
    res.status(200).json({
      success: true,
      data: transactions
    });
  } catch (err) {
    next(err);
  }
};

const getWebhookStats = async (req, res, next) => {
  try {
    const webhookStats = await dashboardService.getWebhookStats();
    res.status(200).json({
      success: true,
      data: webhookStats
    });
  } catch (err) {
    next(err);
  }
};

const getAnalytics = async (req, res, next) => {
  try {
    const analytics = await dashboardService.getTransactionAnalytics(req.analyticsRange);
    res.status(200).json({
      success: true,
      data: analytics
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getStats,
  getRecentTransactions,
  getWebhookStats,
  getAnalytics
};
