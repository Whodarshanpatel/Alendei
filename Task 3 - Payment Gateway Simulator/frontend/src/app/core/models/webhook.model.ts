import { PaginationMeta } from './payment.model';

export type WebhookEventType =
  | 'payment.created'
  | 'payment.success'
  | 'payment.failed'
  | 'payment.refunded';

export const SELECTABLE_WEBHOOK_EVENTS: ReadonlyArray<{
  value: WebhookEventType;
  label: string;
  description: string;
}> = [
  {
    value: 'payment.success',
    label: 'payment.success',
    description: 'Triggered when a simulated payment succeeds.'
  },
  {
    value: 'payment.failed',
    label: 'payment.failed',
    description: 'Triggered when a simulated payment fails.'
  },
  {
    value: 'payment.refunded',
    label: 'payment.refunded',
    description: 'Triggered when a successful payment is refunded.'
  }
];

export interface WebhookConfiguration {
  _id: string;
  webhookId: string;
  name: string;
  description: string;
  url: string;
  subscribedEvents: WebhookEventType[];
  secretMasked: string;
  signingSecret?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWebhookRequest {
  name: string;
  description?: string;
  url: string;
  subscribedEvents: WebhookEventType[];
  isActive?: boolean;
}

export interface UpdateWebhookRequest {
  name?: string;
  description?: string;
  url?: string;
  subscribedEvents?: WebhookEventType[];
  isActive?: boolean;
}

export interface ListWebhooksQuery {
  search?: string;
  isActive?: '' | 'true' | 'false';
  event?: WebhookEventType | '';
  page?: number;
  limit?: number;
}

export type WebhookPaginatedResponse = {
  success: boolean;
  data: WebhookConfiguration[];
  pagination: PaginationMeta;
};
