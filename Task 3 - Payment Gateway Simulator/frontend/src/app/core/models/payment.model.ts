import { PaymentStatus } from './dashboard.model';

export type PaymentMethod = 'UPI' | 'Card' | 'NetBanking' | 'Wallet' | 'Simulated';

export interface TransactionAttempt {
  attemptNumber: number;
  paymentId: string;
  orderId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  transactionReference: string | null;
  failureReason: string | null;
  paymentMethod: PaymentMethod | string;
  notes: string | null;
  timestamp: string;
}

export interface Payment {
  _id: string;
  paymentId: string;
  orderId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  currency: string;
  description: string;
  status: PaymentStatus;
  transactionReference: string | null;
  paymentMethod: PaymentMethod | string;
  failureReason: string | null;
  refundReason: string | null;
  simulatedAt: string | null;
  refundedAt: string | null;
  transactionHistory: TransactionAttempt[];
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: PaginationMeta;
}

export interface CrmCustomerSummary {
  _id: string;
  customerId: string;
  fullName: string;
  email: string;
  companyName: string;
  status: 'Active' | 'Inactive';
}

export interface CreatePaymentRequest {
  customerId: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  currency?: 'INR';
  paymentMethod?: PaymentMethod;
  description?: string;
  metadata?: Record<string, string>;
}

export interface SimulatePaymentRequest {
  outcome: 'success' | 'failed' | 'pending';
  paymentMethod?: PaymentMethod;
  failureReason?: string;
  notes?: string;
}

export interface RefundPaymentRequest {
  reason?: string;
}

export interface ListPaymentsQuery {
  search?: string;
  status?: PaymentStatus | '';
  sortBy?: 'createdAt' | 'amount' | 'status';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
