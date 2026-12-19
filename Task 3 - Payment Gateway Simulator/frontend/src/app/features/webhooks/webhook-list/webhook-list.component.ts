import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaginationMeta } from '../../../core/models/payment.model';
import {
  SELECTABLE_WEBHOOK_EVENTS,
  WebhookConfiguration,
  WebhookEventType
} from '../../../core/models/webhook.model';
import { RealtimeService } from '../../../core/services/realtime.service';
import { ToastService } from '../../../core/services/toast.service';
import { WebhookService } from '../../../core/services/webhook.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-webhook-list',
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
  templateUrl: './webhook-list.component.html',
  styleUrl: './webhook-list.component.scss'
})
export class WebhookListComponent implements OnInit {
  private readonly webhookService = inject(WebhookService);
  private readonly toastService = inject(ToastService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe((evt) => {
      if (evt.scope === 'webhook') {
        this.refreshWebhooksSilently();
      }
    });
  }

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly webhooks = signal<WebhookConfiguration[]>([]);
  readonly pagination = signal<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1
  });

  readonly togglingId = signal<string | null>(null);
  readonly pendingDelete = signal<WebhookConfiguration | null>(null);
  readonly deleting = signal(false);

  searchTerm = '';
  selectedActive: '' | 'true' | 'false' = '';
  selectedEvent: WebhookEventType | '' = '';
  currentPage = 1;
  readonly pageSize = 10;

  readonly eventOptions = SELECTABLE_WEBHOOK_EVENTS;

  ngOnInit(): void {
    this.fetchWebhooks();
  }

  fetchWebhooks(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.webhookService
      .listWebhooks({
        search: this.searchTerm,
        isActive: this.selectedActive,
        event: this.selectedEvent,
        page: this.currentPage,
        limit: this.pageSize
      })
      .subscribe({
        next: (res) => {
          this.webhooks.set(res.data);
          this.pagination.set(res.pagination);
          this.loading.set(false);
        },
        error: (err) => {
          const msg = err?.error?.error?.message || err?.message;
          this.errorMessage.set(
            msg ? `Unable to load webhooks: ${msg}` : 'Unable to connect to the backend API.'
          );
          this.loading.set(false);
        }
      });
  }

  private refreshWebhooksSilently(): void {
    this.webhookService
      .listWebhooks({
        search: this.searchTerm,
        isActive: this.selectedActive,
        event: this.selectedEvent,
        page: this.currentPage,
        limit: this.pageSize
      })
      .subscribe({
        next: (res) => {
          this.webhooks.set(res.data);
          this.pagination.set(res.pagination);
        }
      });
  }

  onSearchSubmit(): void {
    this.currentPage = 1;
    this.fetchWebhooks();
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.fetchWebhooks();
  }

  onResetFilters(): void {
    this.searchTerm = '';
    this.selectedActive = '';
    this.selectedEvent = '';
    this.currentPage = 1;
    this.fetchWebhooks();
  }

  hasActiveFilters(): boolean {
    return Boolean(this.searchTerm.trim() || this.selectedActive || this.selectedEvent);
  }

  goToPage(page: number): void {
    const meta = this.pagination();
    if (page < 1 || page > meta.totalPages || page === this.currentPage) {
      return;
    }
    this.currentPage = page;
    this.fetchWebhooks();
  }

  onToggleStatus(webhook: WebhookConfiguration): void {
    if (this.togglingId()) {
      return;
    }
    const nextActive = !webhook.isActive;
    this.togglingId.set(webhook.webhookId);

    this.webhookService.updateWebhook(webhook.webhookId, { isActive: nextActive }).subscribe({
      next: (updated) => {
        this.webhooks.update((items) =>
          items.map((item) => (item.webhookId === updated.webhookId ? updated : item))
        );
        this.togglingId.set(null);
        this.toastService.success(
          nextActive ? 'Webhook Enabled' : 'Webhook Disabled',
          `${updated.name} (${updated.webhookId}) is now ${nextActive ? 'Active' : 'Inactive'}.`
        );
      },
      error: (err) => {
        this.togglingId.set(null);
        const msg = err?.error?.error?.message || err?.message || 'Unable to update webhook status.';
        this.toastService.error('Status Update Failed', msg);
      }
    });
  }

  openDeleteDialog(webhook: WebhookConfiguration): void {
    this.pendingDelete.set(webhook);
  }

  closeDeleteDialog(): void {
    if (!this.deleting()) {
      this.pendingDelete.set(null);
    }
  }

  confirmDelete(): void {
    const target = this.pendingDelete();
    if (!target) {
      return;
    }
    this.deleting.set(true);

    this.webhookService.deleteWebhook(target.webhookId).subscribe({
      next: () => {
        this.deleting.set(false);
        this.pendingDelete.set(null);
        this.toastService.success(
          'Webhook Deleted',
          `Configuration ${target.webhookId} was removed.`
        );
        if (this.webhooks().length === 1 && this.currentPage > 1) {
          this.currentPage -= 1;
        }
        this.fetchWebhooks();
      },
      error: (err) => {
        this.deleting.set(false);
        this.pendingDelete.set(null);
        const msg = err?.error?.error?.message || err?.message || 'Failed to delete webhook.';
        this.toastService.error('Delete Failed', msg);
      }
    });
  }
}
