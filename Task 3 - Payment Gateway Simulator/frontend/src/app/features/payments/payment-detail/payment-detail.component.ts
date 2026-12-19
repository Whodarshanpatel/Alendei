import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Payment, PaymentMethod, TransactionAttempt } from '../../../core/models/payment.model';
import { PaymentService } from '../../../core/services/payment.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  ConfirmDialogComponent,
  ConfirmDialogResult
} from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

type PendingActionType = 'simulate_success' | 'simulate_failed' | 'refund' | null;

@Component({
  selector: 'app-payment-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    CurrencyPipe,
    DatePipe,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ConfirmDialogComponent
  ],
  templateUrl: './payment-detail.component.html',
  styleUrl: './payment-detail.component.scss'
})
export class PaymentDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly paymentService = inject(PaymentService);
  private readonly toastService = inject(ToastService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe((evt) => {
      const current = this.payment();
      if (evt.scope === 'payment' && current && (!evt.id || evt.id === current.paymentId)) {
        this.paymentService.getPaymentById(current.paymentId).subscribe({
          next: (data) => this.payment.set(data)
        });
      }
    });
  }

  readonly loading = signal(true);
  readonly actionBusy = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);
  readonly payment = signal<Payment | null>(null);
  readonly pendingAction = signal<PendingActionType>(null);

  readonly paymentMethods: PaymentMethod[] = ['UPI', 'Card', 'NetBanking', 'Wallet', 'Simulated'];

  readonly canSimulate = computed(() => {
    const status = this.payment()?.status;
    return status === 'Created' || status === 'Pending';
  });

  readonly canRefund = computed(() => this.payment()?.status === 'Success');

  readonly sortedHistory = computed<TransactionAttempt[]>(() => {
    const history = this.payment()?.transactionHistory ?? [];
    return [...history].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  });

  readonly metadataEntries = computed<Array<{ key: string; value: string }>>(() => {
    const meta = this.payment()?.metadata;
    if (!meta || typeof meta !== 'object') {
      return [];
    }
    return Object.entries(meta).map(([key, value]) => ({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value)
    }));
  });

  private currentId = '';

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id') || '';
      this.currentId = id;
      if (id) {
        this.loadPayment(id);
      }
    });
  }

  loadPayment(id = this.currentId): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.paymentService.getPaymentById(id).subscribe({
      next: (data) => {
        this.payment.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        const msg = err?.error?.error?.message || err?.message;
        this.errorMessage.set(msg || 'Unable to load payment details.');
        this.loading.set(false);
      }
    });
  }

  openActionDialog(action: Exclude<PendingActionType, null>): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    this.pendingAction.set(action);
  }

  closeActionDialog(): void {
    if (!this.actionBusy()) {
      this.pendingAction.set(null);
    }
  }

  dialogTitle(): string {
    switch (this.pendingAction()) {
      case 'simulate_success':
        return 'Simulate Successful Payment';
      case 'simulate_failed':
        return 'Simulate Failed Payment';
      case 'refund':
        return 'Refund Successful Payment';
      default:
        return 'Confirm Action';
    }
  }

  dialogMessage(): string {
    const p = this.payment();
    if (!p) {
      return '';
    }
    switch (this.pendingAction()) {
      case 'simulate_success':
        return `Confirm simulating a successful payment of ${p.currency} ${p.amount} for ${p.paymentId}. This will generate a transaction reference and trigger subscribed payment.success webhooks.`;
      case 'simulate_failed':
        return `Confirm simulating a failed payment for ${p.paymentId}. This will mark the payment as Failed and trigger subscribed payment.failed webhooks.`;
      case 'refund':
        return `Confirm refunding ${p.currency} ${p.amount} for ${p.paymentId}. This action cannot be undone and will trigger subscribed payment.refunded webhooks.`;
      default:
        return '';
    }
  }

  dialogConfirmLabel(): string {
    switch (this.pendingAction()) {
      case 'simulate_success':
        return 'Confirm Success';
      case 'simulate_failed':
        return 'Confirm Failure';
      case 'refund':
        return 'Confirm Refund';
      default:
        return 'Confirm';
    }
  }

  dialogTone(): 'primary' | 'success' | 'danger' {
    switch (this.pendingAction()) {
      case 'simulate_success':
        return 'success';
      case 'simulate_failed':
      case 'refund':
        return 'danger';
      default:
        return 'primary';
    }
  }

  onConfirmAction(result: ConfirmDialogResult): void {
    const current = this.payment();
    const action = this.pendingAction();
    if (!current || !action) {
      return;
    }

    this.actionBusy.set(true);
    this.actionError.set(null);
    this.actionSuccess.set(null);

    if (action === 'simulate_success' || action === 'simulate_failed') {
      const outcome = action === 'simulate_success' ? 'success' : 'failed';
      this.paymentService
        .simulatePayment(current.paymentId, {
          outcome,
          paymentMethod: (result.selectedOption as PaymentMethod) || 'Simulated',
          ...(outcome === 'failed' && result.reason ? { failureReason: result.reason } : {})
        })
        .subscribe({
          next: (updated) => {
            this.payment.set(updated);
            this.actionBusy.set(false);
            this.pendingAction.set(null);
            const msg = `Payment ${updated.paymentId} updated to ${updated.status}.`;
            this.actionSuccess.set(msg);
            this.toastService.success('Simulation Complete', msg);
          },
          error: (err) => {
            this.actionBusy.set(false);
            this.pendingAction.set(null);
            const msg = err?.error?.error?.message || err?.message || 'Simulation failed.';
            this.actionError.set(msg);
            this.toastService.error('Simulation Rejected', msg);
          }
        });
      return;
    }

    if (action === 'refund') {
      this.paymentService
        .refundPayment(current.paymentId, {
          ...(result.reason ? { reason: result.reason } : {})
        })
        .subscribe({
          next: (updated) => {
            this.payment.set(updated);
            this.actionBusy.set(false);
            this.pendingAction.set(null);
            const msg = `Payment ${updated.paymentId} has been refunded.`;
            this.actionSuccess.set(msg);
            this.toastService.success('Refund Processed', msg);
          },
          error: (err) => {
            this.actionBusy.set(false);
            this.pendingAction.set(null);
            const msg = err?.error?.error?.message || err?.message || 'Refund failed.';
            this.actionError.set(msg);
            this.toastService.error('Refund Rejected', msg);
          }
        });
    }
  }
}
