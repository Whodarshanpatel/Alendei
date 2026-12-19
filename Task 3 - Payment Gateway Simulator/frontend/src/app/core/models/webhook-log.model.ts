import { PaginationMeta } from './payment.model';
import { WebhookEventType } from './webhook.model';

export type DeliveryStatus = 'Success' | 'Failed' | 'Retrying';

export interface WebhookDeliveryLog {
  _id: string;
  logId: string;
  eventRef: string;
  eventId: string;
  eventType: WebhookEventType;
  webhookRef: string;
  webhookId: string;
  destinationUrl: string;
  deliveryStatus: DeliveryStatus;
  httpStatus: number | null;
  responseMessage: string | null;
  attemptNumber: number;
  deliveredAt: string;
  durationMs: number;
  errorDetails: string | null;
  nextRetryAt: string | null;
  retriedFromLogId: string | null;
  retriedByLogId: string | null;
  createdAt: string;
  updatedAt: string;
  eventPayload?: Record<string, unknown> | null;
  webhookName?: string | null;
  webhookActive?: boolean | null;
  maxAttempts?: number;
}

export interface ListWebhookLogsQuery {
  search?: string;
  eventId?: string;
  deliveryStatus?: DeliveryStatus | '';
  eventType?: WebhookEventType | '';
  webhookId?: string;
  sortBy?: 'deliveredAt' | 'createdAt' | 'attemptNumber' | 'deliveryStatus';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface WebhookLogListResponse {
  success: boolean;
  data: WebhookDeliveryLog[];
  pagination: PaginationMeta;
  meta?: {
    maxAttempts?: number;
  };
}
