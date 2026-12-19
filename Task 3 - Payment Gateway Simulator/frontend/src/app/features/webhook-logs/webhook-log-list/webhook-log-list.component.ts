import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaginationMeta } from '../../../core/models/payment.model';
import {
  DeliveryStatus,
  WebhookDeliveryLog
} from '../../../core/models/webhook-log.model';
import {
  SELECTABLE_WEBHOOK_EVENTS,
  WebhookConfiguration,
  WebhookEventType
} from '../../../core/models/webhook.model';
import { RealtimeService } from '../../../core/services/realtime.service';
import { ToastService } from '../../../core/services/toast.service';
import { WebhookLogService } from '../../../core/services/webhook-log.service';
import { WebhookService } from '../../../core/services/webhook.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-webhook-log-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    DatePipe,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ConfirmDialogComponent
  ],
  templateUrl: './webhook-log-list.component.html',
  styleUrl: './webhook-log-list.component.scss'
})
export class WebhookLogListComponent implements OnInit {
  private readonly webhookLogService = inject(WebhookLogService);
  private readonly webhookService = inject(WebhookService);
  private readonly toastService = inject(ToastService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe((evt) => {
      if (evt.scope === 'webhookLog') {
        this.refreshLogsSilently();
      } else if (evt.scope === 'webhook') {
        this.loadWebhookOptions();
      }
    });
  }

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly logs = signal<WebhookDeliveryLog[]>([]);
  readonly webhookOptions = signal<WebhookConfiguration[]>([]);
  readonly webhookNameMap = signal<Record<string, string>>({});
  readonly maxAttempts = signal(3);
  readonly pagination = signal<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1
  });

  readonly pendingRetryLog = signal<WebhookDeliveryLog | null>(null);
  readonly retrying = signal(false);

  eventSearch = '';
  selectedStatus: DeliveryStatus | '' = '';
  selectedEventType: WebhookEventType | '' = '';
  selectedWebhookId = '';
  sortOrder: 'desc' | 'asc' = 'desc';
  currentPage = 1;
  readonly pageSize = 10;

  readonly deliveryStatuses: DeliveryStatus[] = ['Success', 'Failed', 'Retrying'];
  readonly eventTypes: Array<{ value: WebhookEventType; label: string }> = [
    ...SELECTABLE_WEBHOOK_EVENTS,
    { value: 'payment.created', label: 'payment.created' }
  ];

  ngOnInit(): void {
    this.loadWebhookOptions();
    this.fetchLogs();
  }

  private loadWebhookOptions(): void {
    this.webhookService.listWebhooks({ limit: 100 }).subscribe({
      next: (res) => {
        this.webhookOptions.set(res.data);
        const map: Record<string, string> = {};
        for (const wh of res.data) {
          map[wh.webhookId] = wh.name;
        }
        this.webhookNameMap.set(map);
      },
      error: () => {
        // Non-critical for listing logs; webhook IDs still render cleanly.
      }
    });
  }

  fetchLogs(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.webhookLogService
      .listLogs({
        search: this.eventSearch,
        deliveryStatus: this.selectedStatus,
        eventType: this.selectedEventType,
        webhookId: this.selectedWebhookId,
        sortBy: 'deliveredAt',
        sortOrder: this.sortOrder,
        page: this.currentPage,
        limit: this.pageSize
      })
      .subscribe({
        next: (res) => {
          this.logs.set(res.data);
          this.pagination.set(res.pagination);
          if (res.meta?.maxAttempts) {
            this.maxAttempts.set(res.meta.maxAttempts);
          }
          this.loading.set(false);
        },
        error: (err) => {
          const msg = err?.error?.error?.message || err?.message;
          this.errorMessage.set(
            msg ? `Unable to load delivery logs: ${msg}` : 'Unable to connect to the backend API.'
          );
          this.loading.set(false);
        }
      });
  }

  private refreshLogsSilently(): void {
    this.webhookLogService
      .listLogs({
        search: this.eventSearch,
        deliveryStatus: this.selectedStatus,
        eventType: this.selectedEventType,
        webhookId: this.selectedWebhookId,
        sortBy: 'deliveredAt',
        sortOrder: this.sortOrder,
        page: this.currentPage,
        limit: this.pageSize
      })
      .subscribe({
        next: (res) => {
          this.logs.set(res.data);
          this.pagination.set(res.pagination);
          if (res.meta?.maxAttempts) {
            this.maxAttempts.set(res.meta.maxAttempts);
          }
        }
      });
  }

  onSearchSubmit(): void {
    this.currentPage = 1;
    this.fetchLogs();
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.fetchLogs();
  }

  onResetFilters(): void {
    this.eventSearch = '';
    this.selectedStatus = '';
    this.selectedEventType = '';
    this.selectedWebhookId = '';
    this.sortOrder = 'desc';
    this.currentPage = 1;
    this.fetchLogs();
  }

  hasActiveFilters(): boolean {
    return Boolean(
      this.eventSearch.trim() ||
        this.selectedStatus ||
        this.selectedEventType ||
        this.selectedWebhookId ||
        this.sortOrder !== 'desc'
    );
  }

  goToPage(page: number): void {
    const meta = this.pagination();
    if (page < 1 || page > meta.totalPages || page === this.currentPage) {
      return;
    }
    this.currentPage = page;
    this.fetchLogs();
  }

  getWebhookName(webhookId: string): string {
    return this.webhookNameMap()[webhookId] || '';
  }

  canRetry(log: WebhookDeliveryLog): boolean {
    return (
      log.deliveryStatus === 'Failed' &&
      !log.retriedByLogId &&
      log.attemptNumber < this.maxAttempts()
    );
  }

  getRetryDisabledReason(log: WebhookDeliveryLog): string {
    if (log.deliveryStatus === 'Success') {
      return 'Successful deliveries cannot be retried';
    }
    if (log.deliveryStatus === 'Retrying') {
      return 'Automatic retry is already queued';
    }
    if (log.retriedByLogId) {
      return `Already retried by ${log.retriedByLogId}`;
    }
    if (log.attemptNumber >= this.maxAttempts()) {
      return `Maximum attempt limit (${this.maxAttempts()}) reached`;
    }
    return 'Retry failed delivery';
  }

  openRetryDialog(log: WebhookDeliveryLog): void {
    if (!this.canRetry(log)) {
      return;
    }
    this.pendingRetryLog.set(log);
  }

  closeRetryDialog(): void {
    if (!this.retrying()) {
      this.pendingRetryLog.set(null);
    }
  }

  confirmRetry(): void {
    const target = this.pendingRetryLog();
    if (!target) {
      return;
    }

    this.retrying.set(true);

    this.webhookLogService.retryLog(target.logId).subscribe({
      next: (newLog) => {
        this.retrying.set(false);
        this.pendingRetryLog.set(null);

        if (newLog.deliveryStatus === 'Success') {
          this.toastService.success(
            'Retry Succeeded',
            `Attempt #${newLog.attemptNumber} for ${newLog.eventId} succeeded (HTTP ${newLog.httpStatus}).`
          );
        } else {
          this.toastService.error(
            'Retry Attempt Failed',
            `Attempt #${newLog.attemptNumber} failed: ${newLog.errorDetails || 'Delivery unsuccessful'}`
          );
        }

        this.fetchLogs();
      },
      error: (err) => {
        this.retrying.set(false);
        this.pendingRetryLog.set(null);
        const msg = err?.error?.error?.message || err?.message || 'Retry request failed.';
        this.toastService.error('Retry Rejected', msg);
        this.fetchLogs();
      }
    });
  }
}
