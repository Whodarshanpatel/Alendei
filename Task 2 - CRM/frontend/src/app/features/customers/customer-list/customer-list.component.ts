import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Customer,
  CustomerQueryParams,
  CustomerStatus,
  PaginationMeta
} from '../../../core/models/customer.model';
import { CustomerService } from '../../../core/services/customer.service';
import { NotificationService } from '../../../core/services/notification.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

type SortField = NonNullable<CustomerQueryParams['sortBy']>;

@Component({
  selector: 'app-customer-list',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    ConfirmDialogComponent
  ],
  templateUrl: './customer-list.component.html',
  styleUrl: './customer-list.component.scss'
})
export class CustomerListComponent implements OnInit {
  private readonly customerService = inject(CustomerService);
  private readonly notificationService = inject(NotificationService);
  private readonly realtimeService = inject(RealtimeService);
  private readonly searchInput$ = new Subject<string>();

  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly customers = signal<Customer[]>([]);
  readonly companies = signal<string[]>([]);
  readonly pagination = signal<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false
  });

  // Query state
  readonly searchInput = signal<string>('');
  readonly search = signal<string>('');
  readonly statusFilter = signal<'' | CustomerStatus>('');
  readonly companyFilter = signal<string>('');
  readonly sortBy = signal<SortField>('createdAt');
  readonly sortOrder = signal<'asc' | 'desc'>('desc');
  readonly page = signal<number>(1);
  readonly limit = signal<number>(10);

  // Delete & export state
  readonly deleteTarget = signal<Customer | null>(null);
  readonly deleting = signal<boolean>(false);
  readonly exporting = signal<boolean>(false);

  readonly hasActiveFilters = computed(
    () => Boolean(this.searchInput().trim() || this.statusFilter() || this.companyFilter())
  );

  readonly rangeSummary = computed(() => {
    const p = this.pagination();
    if (p.total === 0) {
      return '0 of 0';
    }
    const start = (p.page - 1) * p.limit + 1;
    const end = Math.min(p.page * p.limit, p.total);
    return `${start}–${end} of ${p.total}`;
  });

  readonly pageNumbers = computed(() => {
    const totalPages = this.pagination().totalPages;
    const current = this.pagination().page;
    const maxVisible = 5;
    const half = Math.floor(maxVisible / 2);
    let start = Math.max(1, current - half);
    const end = Math.min(totalPages, start + maxVisible - 1);
    start = Math.max(1, end - maxVisible + 1);

    const pages: number[] = [];
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  });

  constructor() {
    this.searchInput$
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe((term) => {
        if (term === this.search()) {
          return;
        }
        this.search.set(term);
        this.page.set(1);
        this.fetchCustomers();
      });

    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.refreshCustomersSilently();
    });
  }

  ngOnInit(): void {
    this.fetchCustomers();
  }

  private refreshCustomersSilently(): void {
    this.customerService
      .getCustomers({
        page: this.page(),
        limit: this.limit(),
        search: this.search(),
        status: this.statusFilter(),
        company: this.companyFilter(),
        sortBy: this.sortBy(),
        sortOrder: this.sortOrder()
      })
      .subscribe({
        next: (res) => {
          this.customers.set(res.data);
          this.pagination.set(res.pagination);
          this.companies.set(res.filters?.companies ?? []);
        }
      });
  }

  fetchCustomers(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.customerService
      .getCustomers({
        page: this.page(),
        limit: this.limit(),
        search: this.search(),
        status: this.statusFilter(),
        company: this.companyFilter(),
        sortBy: this.sortBy(),
        sortOrder: this.sortOrder()
      })
      .subscribe({
        next: (res) => {
          this.customers.set(res.data);
          this.pagination.set(res.pagination);
          this.companies.set(res.filters?.companies ?? []);
          this.loading.set(false);
        },
        error: (err) => {
          const msg = this.customerService.extractErrorMessage(
            err,
            'Failed to load customer records.'
          );
          this.errorMessage.set(msg);
          this.loading.set(false);
        }
      });
  }

  onSearchChange(value: string): void {
    this.searchInput.set(value);
    this.searchInput$.next(value);
  }

  onStatusChange(value: string): void {
    this.statusFilter.set(value === 'Active' || value === 'Inactive' ? value : '');
    this.page.set(1);
    this.fetchCustomers();
  }

  onCompanyChange(value: string): void {
    this.companyFilter.set(value);
    this.page.set(1);
    this.fetchCustomers();
  }

  onLimitChange(value: string | number): void {
    this.limit.set(Number(value) || 10);
    this.page.set(1);
    this.fetchCustomers();
  }

  clearFilters(): void {
    this.searchInput.set('');
    this.search.set('');
    this.statusFilter.set('');
    this.companyFilter.set('');
    this.page.set(1);
    this.fetchCustomers();
  }

  toggleSort(field: SortField): void {
    if (this.sortBy() === field) {
      this.sortOrder.update((order) => (order === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortBy.set(field);
      this.sortOrder.set(field === 'createdAt' ? 'desc' : 'asc');
    }
    this.page.set(1);
    this.fetchCustomers();
  }

  getSortIndicator(field: SortField): string {
    if (this.sortBy() !== field) {
      return '↕';
    }
    return this.sortOrder() === 'asc' ? '↑' : '↓';
  }

  goToPage(targetPage: number): void {
    if (targetPage < 1 || targetPage > this.pagination().totalPages || targetPage === this.page()) {
      return;
    }
    this.page.set(targetPage);
    this.fetchCustomers();
  }

  exportToExcel(): void {
    if (this.exporting()) {
      return;
    }

    this.exporting.set(true);
    this.customerService
      .exportCustomers({
        search: this.search(),
        status: this.statusFilter(),
        company: this.companyFilter(),
        sortBy: this.sortBy(),
        sortOrder: this.sortOrder()
      })
      .subscribe({
        next: (response) => {
          try {
            const filename = this.customerService.downloadExcelResponse(response);
            this.notificationService.success(
              `Downloaded ${filename}${this.hasActiveFilters() ? ' (filtered records)' : ''}.`,
              'Excel Export Ready'
            );
          } catch (downloadErr) {
            this.notificationService.error(
              downloadErr instanceof Error ? downloadErr.message : 'Failed to save Excel file.'
            );
          } finally {
            this.exporting.set(false);
          }
        },
        error: async (err) => {
          const message = await this.customerService.extractBlobErrorMessage(
            err,
            'Failed to export customers to Excel.'
          );
          this.notificationService.error(message, 'Export Failed');
          this.exporting.set(false);
        }
      });
  }

  promptDelete(customer: Customer): void {
    this.deleteTarget.set(customer);
  }

  cancelDelete(): void {
    this.deleteTarget.set(null);
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) {
      return;
    }

    this.deleting.set(true);
    this.customerService.deleteCustomer(target._id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteTarget.set(null);
        this.notificationService.success(
          `${target.fullName} (${target.customerId}) was removed.`,
          'Customer Deleted'
        );

        // Step back one page if we deleted the final row on a secondary page
        if (this.customers().length === 1 && this.page() > 1) {
          this.page.update((p) => p - 1);
        }
        this.fetchCustomers();
      },
      error: (err) => {
        this.deleting.set(false);
        this.notificationService.error(
          this.customerService.extractErrorMessage(err, 'Failed to delete customer.')
        );
      }
    });
  }
}
