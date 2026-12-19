import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaymentStatus } from '../../../core/models/dashboard.model';
import { PaginationMeta, Payment } from '../../../core/models/payment.model';
import { PaymentService } from '../../../core/services/payment.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-payment-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    CurrencyPipe,
    DatePipe,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent
  ],
  templateUrl: './payment-list.component.html',
  styleUrl: './payment-list.component.scss'
})
export class PaymentListComponent implements OnInit {
  private readonly paymentService = inject(PaymentService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe((evt) => {
      if (evt.scope === 'payment') {
        this.refreshPaymentsSilently();
      }
    });
  }

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly payments = signal<Payment[]>([]);
  readonly pagination = signal<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1
  });

  searchTerm = '';
  selectedStatus: PaymentStatus | '' = '';
  sortOption: 'createdAt:desc' | 'createdAt:asc' | 'amount:desc' | 'amount:asc' = 'createdAt:desc';
  currentPage = 1;
  readonly pageSize = 10;

  readonly statuses: PaymentStatus[] = ['Created', 'Pending', 'Success', 'Failed', 'Refunded'];

  ngOnInit(): void {
    this.fetchPayments();
  }

  fetchPayments(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    const [sortBy, sortOrder] = this.sortOption.split(':') as ['createdAt' | 'amount', 'asc' | 'desc'];

    this.paymentService
      .listPayments({
        search: this.searchTerm,
        status: this.selectedStatus,
        sortBy,
        sortOrder,
        page: this.currentPage,
        limit: this.pageSize
      })
      .subscribe({
        next: (res) => {
          this.payments.set(res.data);
          this.pagination.set(res.pagination);
          this.loading.set(false);
        },
        error: (err) => {
          const msg = err?.error?.error?.message || err?.message;
          this.errorMessage.set(
            msg ? `Failed to load payments: ${msg}` : 'Failed to connect to the backend API.'
          );
          this.loading.set(false);
        }
      });
  }

  private refreshPaymentsSilently(): void {
    const [sortBy, sortOrder] = this.sortOption.split(':') as ['createdAt' | 'amount', 'asc' | 'desc'];
    this.paymentService
      .listPayments({
        search: this.searchTerm,
        status: this.selectedStatus,
        sortBy,
        sortOrder,
        page: this.currentPage,
        limit: this.pageSize
      })
      .subscribe({
        next: (res) => {
          this.payments.set(res.data);
          this.pagination.set(res.pagination);
        }
      });
  }

  onSearchSubmit(): void {
    this.currentPage = 1;
    this.fetchPayments();
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.fetchPayments();
  }

  onResetFilters(): void {
    this.searchTerm = '';
    this.selectedStatus = '';
    this.sortOption = 'createdAt:desc';
    this.currentPage = 1;
    this.fetchPayments();
  }

  goToPage(page: number): void {
    const meta = this.pagination();
    if (page < 1 || page > meta.totalPages || page === this.currentPage) {
      return;
    }
    this.currentPage = page;
    this.fetchPayments();
  }

  hasActiveFilters(): boolean {
    return Boolean(this.searchTerm.trim() || this.selectedStatus || this.sortOption !== 'createdAt:desc');
  }
}
