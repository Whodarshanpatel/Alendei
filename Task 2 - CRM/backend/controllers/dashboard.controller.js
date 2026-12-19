const customerService = require('../services/customer.service');

/**
 * GET /api/dashboard/stats - Returns aggregate CRM metrics and chart breakdowns.
 */
const getDashboardStats = async (req, res, next) => {
  try {
    const stats = await customerService.getDashboardStats();
    res.status(200).json({
      success: true,
      data: stats
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDashboardStats
};
