const { getDashboardAnalytics, getPendingFollowUps } = require('../services/analytics.service');

async function dashboard(_req, res, next) {
  try {
    const data = await getDashboardAnalytics();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function followUps(_req, res, next) {
  try {
    const data = await getPendingFollowUps();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

module.exports = { dashboard, followUps };
