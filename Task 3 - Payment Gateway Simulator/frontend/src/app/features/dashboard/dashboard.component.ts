import { CommonModule, CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime, forkJoin } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  DailyAnalyticsPoint,
  DashboardAnalytics,
  DashboardPaymentStats,
  DashboardWebhookStats,
  RecentTransaction
} from '../../core/models/dashboard.model';
import { DashboardService } from '../../core/services/dashboard.service';
import { RealtimeService } from '../../core/services/realtime.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { KpiCardComponent } from '../../shared/components/kpi-card/kpi-card.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    KpiCardComponent,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly realtimeService = inject(RealtimeService);

  constructor() {
    this.realtimeService.events$
      .pipe(debounceTime(150), takeUntilDestroyed())
      .subscribe(() => {
        this.refreshDashboardSilently();
      });
  }

  readonly loading = signal(true);
  readonly analyticsLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly lastUpdated = signal<Date | null>(null);
  readonly selectedDays = signal<number>(7);

  readonly paymentStats = signal<DashboardPaymentStats | null>(null);
  readonly webhookStats = signal<DashboardWebhookStats | null>(null);
  readonly recentTransactions = signal<RecentTransaction[]>([]);
  readonly analytics = signal<DashboardAnalytics | null>(null);

  readonly maxDailyCount = computed(() => {
    const days = this.analytics()?.daily ?? [];
    const max = days.reduce(
      (acc, d) => Math.max(acc, d.successfulPayments, d.failedPayments, d.totalPayments),
      0
    );
    return max > 0 ? max : 1;
  });

  ngOnInit(): void {
    this.loadDashboard();
  }

  loadDashboard(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      stats: this.dashboardService.getPaymentStats(),
      recent: this.dashboardService.getRecentTransactions(10),
      webhooks: this.dashboardService.getWebhookStats(),
      analytics: this.dashboardService.getAnalytics(this.selectedDays())
    }).subscribe({
      next: ({ stats, recent, webhooks, analytics }) => {
        this.paymentStats.set(stats);
        this.recentTransactions.set(recent);
        this.webhookStats.set(webhooks);
        this.analytics.set(analytics);
        this.lastUpdated.set(new Date());
        this.loading.set(false);
      },
      error: (err) => {
        const apiMsg = err?.error?.error?.message || err?.message;
        this.errorMessage.set(
          apiMsg
            ? `Unable to load dashboard metrics: ${apiMsg}`
            : `Unable to reach the Payment Gateway backend API at ${environment.apiBaseUrl}.`
        );
        this.loading.set(false);
      }
    });
  }

  private refreshDashboardSilently(): void {
    forkJoin({
      stats: this.dashboardService.getPaymentStats(),
      recent: this.dashboardService.getRecentTransactions(10),
      webhooks: this.dashboardService.getWebhookStats(),
      analytics: this.dashboardService.getAnalytics(this.selectedDays())
    }).subscribe({
      next: ({ stats, recent, webhooks, analytics }) => {
        this.paymentStats.set(stats);
        this.recentTransactions.set(recent);
        this.webhookStats.set(webhooks);
        this.analytics.set(analytics);
        this.lastUpdated.set(new Date());
      }
    });
  }

  onChangeRange(days: number): void {
    if (this.selectedDays() === days || this.analyticsLoading()) {
      return;
    }
    this.selectedDays.set(days);
    this.analyticsLoading.set(true);

    this.dashboardService.getAnalytics(days).subscribe({
      next: (data) => {
        this.analytics.set(data);
        this.analyticsLoading.set(false);
      },
      error: (err) => {
        const apiMsg = err?.error?.error?.message || err?.message;
        this.errorMessage.set(`Unable to refresh analytics: ${apiMsg || 'API error'}`);
        this.analyticsLoading.set(false);
      }
    });
  }

  barHeightPercent(count: number): number {
    if (count <= 0) {
      return 0;
    }
    return Math.max(8, Math.round((count / this.maxDailyCount()) * 100));
  }

  trackByPaymentId(_index: number, item: RecentTransaction): string {
    return item.paymentId;
  }

  trackByDate(_index: number, item: DailyAnalyticsPoint): string {
    return item.date;
  }
}
