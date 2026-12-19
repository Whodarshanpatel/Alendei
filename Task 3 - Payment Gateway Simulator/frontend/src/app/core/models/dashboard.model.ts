export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface DashboardPaymentStats {
  totalPayments: number;
  createdPayments: number;
  pendingPayments: number;
  successfulPayments: number;
  failedPayments: number;
  refundedPayments: number;
  totalSuccessfulValue: number;
  totalRefundedValue: number;
  currency: string;
  successRatePercentage: number;
}

export type PaymentStatus = 'Created' | 'Pending' | 'Success' | 'Failed' | 'Refunded';

export interface RecentTransaction {
  paymentId: string;
  orderId: string;
  customerId: string;
  customerName: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  transactionReference: string | null;
  paymentMethod: string;
  timestamp: string;
  createdAt: string;
}

export interface DashboardWebhookStats {
  totalWebhooks: number;
  activeWebhooks: number;
  inactiveWebhooks: number;
  totalWebhookEvents: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  retryingDeliveries: number;
  totalDeliveryAttempts: number;
  webhookDeliverySuccessRate: number;
}

export interface DailyAnalyticsPoint {
  date: string;
  totalPayments: number;
  successfulPayments: number;
  failedPayments: number;
  pendingPayments: number;
  refundedPayments: number;
  createdPayments: number;
  successfulTransactionValue: number;
}

export interface DashboardAnalytics {
  range: {
    startDate: string;
    endDate: string;
  };
  currency: string;
  summary: {
    totalPayments: number;
    successfulPayments: number;
    failedPayments: number;
    successfulTransactionValue: number;
  };
  daily: DailyAnalyticsPoint[];
}

export interface HealthStatus {
  service: string;
  status: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: {
    status: string;
    pingOk: boolean;
    database: string;
  };
}
