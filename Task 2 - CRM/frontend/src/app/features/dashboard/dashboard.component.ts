import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CustomerService } from '../../core/services/customer.service';
import { NotificationService } from '../../core/services/notification.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { DashboardStats } from '../../core/models/customer.model';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, RouterLink, LoadingSpinnerComponent, StatusBadgeComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent implements OnInit {
  private readonly customerService = inject(CustomerService);
  private readonly notificationService = inject(NotificationService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.refreshStatsSilently();
    });
  }

  readonly loading = signal<boolean>(true);
  readonly exporting = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly stats = signal<DashboardStats | null>(null);

  readonly activePercentage = computed(() => {
    const s = this.stats();
    if (!s || s.summary.totalCustomers === 0) {
      return 0;
    }
    return Math.round((s.summary.activeCustomers / s.summary.totalCustomers) * 100);
  });

  readonly inactivePercentage = computed(() => {
    const s = this.stats();
    if (!s || s.summary.totalCustomers === 0) {
      return 0;
    }
    return 100 - this.activePercentage();
  });

  // Circumference for r=52 circle is ~326.73
  readonly donutStrokeDasharray = computed(() => {
    const circumference = 2 * Math.PI * 52;
    const activeLen = (this.activePercentage() / 100) * circumference;
    return `${activeLen.toFixed(1)} ${circumference.toFixed(1)}`;
  });

  readonly maxSourceCount = computed(() => {
    const items = this.stats()?.charts.sourceDistribution ?? [];
    return Math.max(1, ...items.map((item) => item.count));
  });

  readonly maxCompanyCount = computed(() => {
    const items = this.stats()?.charts.topCompanies ?? [];
    return Math.max(1, ...items.map((item) => item.count));
  });

  ngOnInit(): void {
    this.loadStats();
  }

  loadStats(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.customerService.getDashboardStats().subscribe({
      next: (res) => {
        this.stats.set(res.data);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(
          this.customerService.extractErrorMessage(err, 'Failed to load dashboard statistics.')
        );
        this.loading.set(false);
      }
    });
  }

  private refreshStatsSilently(): void {
    this.customerService.getDashboardStats().subscribe({
      next: (res) => {
        this.stats.set(res.data);
      }
    });
  }

  exportAllToExcel(): void {
    if (this.exporting()) {
      return;
    }

    this.exporting.set(true);
    this.customerService.exportCustomers().subscribe({
      next: (response) => {
        try {
          const filename = this.customerService.downloadExcelResponse(response);
          this.notificationService.success(`Downloaded ${filename}.`, 'Excel Export Ready');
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

  getBarWidth(count: number, max: number): number {
    if (max <= 0) {
      return 0;
    }
    return Math.max(6, Math.round((count / max) * 100));
  }
}
