import { Component, OnInit, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Customer } from '../../../core/models/customer.model';
import { CustomerService } from '../../../core/services/customer.service';
import { NotificationService } from '../../../core/services/notification.service';
import { RealtimeService } from '../../../core/services/realtime.service';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-customer-detail',
  standalone: true,
  imports: [
    CurrencyPipe,
    DatePipe,
    RouterLink,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    ConfirmDialogComponent
  ],
  templateUrl: './customer-detail.component.html',
  styleUrl: './customer-detail.component.scss'
})
export class CustomerDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly customerService = inject(CustomerService);
  private readonly notificationService = inject(NotificationService);
  private readonly realtimeService = inject(RealtimeService);

  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly customer = signal<Customer | null>(null);

  readonly showDeleteDialog = signal<boolean>(false);
  readonly deleting = signal<boolean>(false);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe((evt) => {
      const current = this.customer();
      if (!current) {
        return;
      }
      if (!evt.customerId || evt.customerId === current.customerId) {
        this.customerService.getCustomerById(current._id).subscribe({
          next: (res) => {
            this.customer.set(res.data);
          }
        });
      }
    });
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadCustomer(id);
    } else {
      this.errorMessage.set('Missing customer ID.');
      this.loading.set(false);
    }
  }

  loadCustomer(id: string): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.customerService.getCustomerById(id).subscribe({
      next: (res) => {
        this.customer.set(res.data);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(
          this.customerService.extractErrorMessage(err, 'Customer record could not be loaded.')
        );
        this.loading.set(false);
      }
    });
  }

  formatLocation(c: Customer): string {
    const parts = [c.address, c.city, c.state, c.country].filter((part) => Boolean(part?.trim()));
    return parts.length > 0 ? parts.join(', ') : 'Not specified';
  }

  confirmDelete(): void {
    const c = this.customer();
    if (!c) {
      return;
    }

    this.deleting.set(true);
    this.customerService.deleteCustomer(c._id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.showDeleteDialog.set(false);
        this.notificationService.success(
          `${c.fullName} (${c.customerId}) was permanently deleted.`,
          'Customer Deleted'
        );
        this.router.navigate(['/customers']);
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
