export type CustomerStatus = 'Active' | 'Inactive';

export interface PaymentSummary {
  lastPaymentStatus: 'none' | 'success' | 'failed' | 'refunded';
  lastPaymentAmount: number;
  lastPaymentAt: string | null;
  lastTransactionId: string;
  latestPaymentId?: string;
  latestOrderId?: string;
  latestCurrency?: string;
  latestEventId?: string;
  latestFailureReason?: string;
  latestRefundReason?: string;
  totalPaid: number;
}

export interface Customer {
  _id: string;
  customerId: string;
  fullName: string;
  email: string;
  phone: string;
  companyName: string;
  jobTitle: string;
  address: string;
  city: string;
  state: string;
  country: string;
  status: CustomerStatus;
  source: string;
  notes: string;
  paymentSummary?: PaymentSummary;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerPayload {
  fullName: string;
  email: string;
  phone: string;
  companyName: string;
  jobTitle?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  status: CustomerStatus;
  source?: string;
  notes?: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface CustomerListResponse {
  success: boolean;
  data: Customer[];
  pagination: PaginationMeta;
  filters: {
    companies: string[];
  };
}

export interface CustomerResponse {
  success: boolean;
  message?: string;
  data: Customer;
}

export interface CustomerQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: '' | CustomerStatus;
  company?: string;
  sortBy?: 'createdAt' | 'updatedAt' | 'fullName' | 'email' | 'companyName' | 'status' | 'customerId';
  sortOrder?: 'asc' | 'desc';
}

export interface ChartDatum {
  label: string;
  count: number;
}

export interface DashboardStats {
  summary: {
    totalCustomers: number;
    activeCustomers: number;
    inactiveCustomers: number;
    activeRate: number;
  };
  recentlyAddedCustomers: Array<{
    _id: string;
    customerId: string;
    fullName: string;
    email: string;
    companyName: string;
    status: CustomerStatus;
    source: string;
    createdAt: string;
  }>;
  charts: {
    statusDistribution: ChartDatum[];
    sourceDistribution: ChartDatum[];
    topCompanies: ChartDatum[];
  };
}

export interface DashboardStatsResponse {
  success: boolean;
  data: DashboardStats;
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  success?: boolean;
  message?: string;
  errors?: ApiFieldError[];
}
