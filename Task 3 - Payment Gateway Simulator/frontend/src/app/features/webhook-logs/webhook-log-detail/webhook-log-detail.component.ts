import { CommonModule, DatePipe, JsonPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { WebhookDeliveryLog } from '../../../core/models/webhook-log.model';
import { RealtimeService } from '../../../core/services/realtime.service';
import { ToastService } from '../../../core/services/toast.service';
import { WebhookLogService } from '../../../core/services/webhook-log.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-webhook-log-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    DatePipe,
    JsonPipe,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ConfirmDialogComponent
  ],
  templateUrl: './webhook-log-detail.component.html',
  styleUrl: './webhook-log-detail.component.scss'
})
export class WebhookLogDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly webhookLogService = inject(WebhookLogService);
  private readonly toastService = inject(ToastService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe((evt) => {
      const current = this.log();
      if (evt.scope === 'webhookLog' && current && (!evt.eventId || evt.eventId === current.eventId)) {
        this.webhookLogService.getLogById(current.logId).subscribe({
          next: (data) => {
            this.log.set(data);
            this.loadAttemptHistory(data.eventId);
          }
        });
      }
    });
  }

  readonly loading = signal(true);
  readonly historyLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly log = signal<WebhookDeliveryLog | null>(null);
  readonly eventAttempts = signal<WebhookDeliveryLog[]>([]);

  readonly retryDialogOpen = signal(false);
  readonly retrying = signal(false);
  readonly retryFeedback = signal<{ tone: 'success' | 'error'; message: string } | null>(null);

  readonly maxAttempts = computed(() => this.log()?.maxAttempts || 3);

  readonly webhookAttemptsForCurrent = computed(() => {
    const current = this.log();
    if (!current) {
      return [];
    }
    return this.eventAttempts().filter((item) => item.webhookId === current.webhookId);
  });

  readonly retryEligibility = computed<{ allowed: boolean; reason: string }>(() => {
    const current = this.log();
    if (!current) {
      return { allowed: false, reason: '' };
    }
    if (current.deliveryStatus === 'Success') {
      return { allowed: false, reason: 'Successful deliveries cannot be retried.' };
    }
    if (current.deliveryStatus === 'Retrying') {
      return { allowed: false, reason: 'An automatic retry is currently queued.' };
    }

    const attempts = this.webhookAttemptsForCurrent();
    const hasSucceeded = attempts.some((a) => a.deliveryStatus === 'Success');
    if (hasSucceeded) {
      return {
        allowed: false,
        reason: 'This event has already been delivered successfully to this webhook.'
      };
    }

    const hasRetrying = attempts.some((a) => a.deliveryStatus === 'Retrying');
    if (hasRetrying) {
      return { allowed: false, reason: 'An automatic retry is already pending.' };
    }

    const maxAttemptMade = attempts.reduce(
      (max, a) => Math.max(max, a.attemptNumber),
      current.attemptNumber
    );

    if (current.retriedByLogId || current.attemptNumber < maxAttemptMade) {
      return {
        allowed: false,
        reason: `This attempt was already retried. Open attempt #${maxAttemptMade} to inspect or retry.`
      };
    }

    if (maxAttemptMade >= this.maxAttempts()) {
      return {
        allowed: false,
        reason: `Maximum attempt limit (${this.maxAttempts()}) has been reached.`
      };
    }

    return { allowed: true, reason: '' };
  });

  private currentLogId = '';

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id') || '';
      this.currentLogId = id;
      if (id) {
        this.loadDetails(id);
      }
    });
  }

  loadDetails(id = this.currentLogId): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.webhookLogService.getLogById(id).subscribe({
      next: (data) => {
        this.log.set(data);
        this.loading.set(false);
        this.loadAttemptHistory(data.eventId);
      },
      error: (err) => {
        const msg = err?.error?.error?.message || err?.message;
        this.errorMessage.set(msg || 'Unable to load delivery log details.');
        this.loading.set(false);
      }
    });
  }

  private loadAttemptHistory(eventId: string): void {
    this.historyLoading.set(true);
    this.webhookLogService
      .getLogsByEvent(eventId, {
        sortBy: 'attemptNumber',
        sortOrder: 'asc',
        limit: 50
      })
      .subscribe({
        next: (res) => {
          this.eventAttempts.set(res.data);
          this.historyLoading.set(false);
        },
        error: () => {
          this.historyLoading.set(false);
        }
      });
  }

  openRetryDialog(): void {
    if (!this.retryEligibility().allowed) {
      return;
    }
    this.retryFeedback.set(null);
    this.retryDialogOpen.set(true);
  }

  closeRetryDialog(): void {
    if (!this.retrying()) {
      this.retryDialogOpen.set(false);
    }
  }

  confirmRetry(): void {
    const current = this.log();
    if (!current) {
      return;
    }

    this.retrying.set(true);

    this.webhookLogService.retryLog(current.logId).subscribe({
      next: (newLog) => {
        this.retrying.set(false);
        this.retryDialogOpen.set(false);

        if (newLog.deliveryStatus === 'Success') {
          const msg = `Retry attempt #${newLog.attemptNumber} succeeded (HTTP ${newLog.httpStatus}).`;
          this.retryFeedback.set({ tone: 'success', message: msg });
          this.toastService.success('Delivery Retry Succeeded', msg);
        } else {
          const msg = `Retry attempt #${newLog.attemptNumber} failed: ${newLog.errorDetails || 'Delivery unsuccessful'}`;
          this.retryFeedback.set({ tone: 'error', message: msg });
          this.toastService.error('Delivery Retry Failed', msg);
        }

        // Navigate to the newly created attempt log so the user sees its updated status and history.
        this.router.navigate(['/webhook-logs', newLog.logId]);
      },
      error: (err) => {
        this.retrying.set(false);
        this.retryDialogOpen.set(false);
        const msg = err?.error?.error?.message || err?.message || 'Unable to retry delivery.';
        this.retryFeedback.set({ tone: 'error', message: msg });
        this.toastService.error('Retry Rejected', msg);
        this.loadDetails(current.logId);
      }
    });
  }
}
