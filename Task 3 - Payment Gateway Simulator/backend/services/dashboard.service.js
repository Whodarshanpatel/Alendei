const { Payment } = require('../models/Payment');
const { WebhookConfiguration } = require('../models/WebhookConfiguration');
const { WebhookEvent } = require('../models/WebhookEvent');
const { WebhookDeliveryLog } = require('../models/WebhookDeliveryLog');

const roundTwoDecimals = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * Computes real-time payment statistics directly from MongoDB.
 */
const getPaymentStats = async () => {
  const [aggregated] = await Payment.aggregate([
    {
      $group: {
        _id: null,
        totalPayments: { $sum: 1 },
        createdPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Created'] }, 1, 0] }
        },
        pendingPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] }
        },
        successfulPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Success'] }, 1, 0] }
        },
        failedPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Failed'] }, 1, 0] }
        },
        refundedPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Refunded'] }, 1, 0] }
        },
        totalSuccessfulValue: {
          $sum: { $cond: [{ $eq: ['$status', 'Success'] }, '$amount', 0] }
        },
        totalRefundedValue: {
          $sum: { $cond: [{ $eq: ['$status', 'Refunded'] }, '$amount', 0] }
        }
      }
    }
  ]);

  const totalPayments = aggregated?.totalPayments || 0;
  const successfulPayments = aggregated?.successfulPayments || 0;
  const successRatePercentage =
    totalPayments > 0 ? roundTwoDecimals((successfulPayments / totalPayments) * 100) : 0;

  return {
    totalPayments,
    createdPayments: aggregated?.createdPayments || 0,
    pendingPayments: aggregated?.pendingPayments || 0,
    successfulPayments,
    failedPayments: aggregated?.failedPayments || 0,
    refundedPayments: aggregated?.refundedPayments || 0,
    totalSuccessfulValue: roundTwoDecimals(aggregated?.totalSuccessfulValue || 0),
    totalRefundedValue: roundTwoDecimals(aggregated?.totalRefundedValue || 0),
    currency: 'INR',
    successRatePercentage
  };
};

/**
 * Returns the latest N (default 10) transactions sorted newest first.
 */
const getRecentTransactions = async (limit = 10) => {
  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 10));

  const payments = await Payment.find({})
    .select(
      'paymentId orderId customerId customerName amount currency status transactionReference paymentMethod simulatedAt refundedAt createdAt updatedAt'
    )
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();

  return payments.map((p) => ({
    paymentId: p.paymentId,
    orderId: p.orderId,
    customerId: p.customerId,
    customerName: p.customerName,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    transactionReference: p.transactionReference || null,
    paymentMethod: p.paymentMethod || 'Simulated',
    timestamp: p.simulatedAt || p.refundedAt || p.createdAt,
    createdAt: p.createdAt
  }));
};

/**
 * Computes real-time webhook configuration, event, and delivery statistics from MongoDB.
 */
const getWebhookStats = async () => {
  const [configAgg, totalWebhookEvents, deliveryAgg] = await Promise.all([
    WebhookConfiguration.aggregate([
      {
        $group: {
          _id: null,
          totalWebhooks: { $sum: 1 },
          activeWebhooks: {
            $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] }
          }
        }
      }
    ]),
    WebhookEvent.countDocuments(),
    WebhookDeliveryLog.aggregate([
      {
        $group: {
          _id: null,
          totalDeliveryAttempts: { $sum: 1 },
          successfulDeliveries: {
            $sum: { $cond: [{ $eq: ['$deliveryStatus', 'Success'] }, 1, 0] }
          },
          failedDeliveries: {
            $sum: { $cond: [{ $eq: ['$deliveryStatus', 'Failed'] }, 1, 0] }
          },
          retryingDeliveries: {
            $sum: { $cond: [{ $eq: ['$deliveryStatus', 'Retrying'] }, 1, 0] }
          }
        }
      }
    ])
  ]);

  const configStats = configAgg[0] || {};
  const deliveryStats = deliveryAgg[0] || {};

  const totalWebhooks = configStats.totalWebhooks || 0;
  const activeWebhooks = configStats.activeWebhooks || 0;
  const totalDeliveryAttempts = deliveryStats.totalDeliveryAttempts || 0;
  const successfulDeliveries = deliveryStats.successfulDeliveries || 0;

  const webhookDeliverySuccessRate =
    totalDeliveryAttempts > 0
      ? roundTwoDecimals((successfulDeliveries / totalDeliveryAttempts) * 100)
      : 0;

  return {
    totalWebhooks,
    activeWebhooks,
    inactiveWebhooks: Math.max(0, totalWebhooks - activeWebhooks),
    totalWebhookEvents,
    successfulDeliveries,
    failedDeliveries: deliveryStats.failedDeliveries || 0,
    retryingDeliveries: deliveryStats.retryingDeliveries || 0,
    totalDeliveryAttempts,
    webhookDeliverySuccessRate
  };
};

/**
 * Aggregates daily payment counts and successful transaction values across a date range.
 */
const getTransactionAnalytics = async ({ startDate, endDate }) => {
  const dailyRows = await Payment.aggregate([
    {
      $match: {
        createdAt: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m-%d',
            date: '$createdAt',
            timezone: 'UTC'
          }
        },
        totalPayments: { $sum: 1 },
        successfulPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Success'] }, 1, 0] }
        },
        failedPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Failed'] }, 1, 0] }
        },
        pendingPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] }
        },
        refundedPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Refunded'] }, 1, 0] }
        },
        createdPayments: {
          $sum: { $cond: [{ $eq: ['$status', 'Created'] }, 1, 0] }
        },
        successfulTransactionValue: {
          $sum: { $cond: [{ $eq: ['$status', 'Success'] }, '$amount', 0] }
        }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  const daily = dailyRows.map((row) => ({
    date: row._id,
    totalPayments: row.totalPayments,
    successfulPayments: row.successfulPayments,
    failedPayments: row.failedPayments,
    pendingPayments: row.pendingPayments,
    refundedPayments: row.refundedPayments,
    createdPayments: row.createdPayments,
    successfulTransactionValue: roundTwoDecimals(row.successfulTransactionValue)
  }));

  const summary = daily.reduce(
    (acc, day) => {
      acc.totalPayments += day.totalPayments;
      acc.successfulPayments += day.successfulPayments;
      acc.failedPayments += day.failedPayments;
      acc.successfulTransactionValue = roundTwoDecimals(
        acc.successfulTransactionValue + day.successfulTransactionValue
      );
      return acc;
    },
    {
      totalPayments: 0,
      successfulPayments: 0,
      failedPayments: 0,
      successfulTransactionValue: 0
    }
  );

  return {
    range: {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString()
    },
    currency: 'INR',
    summary,
    daily
  };
};

module.exports = {
  getPaymentStats,
  getRecentTransactions,
  getWebhookStats,
  getTransactionAnalytics
};
