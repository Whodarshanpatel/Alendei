import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ApiResponse,
  DashboardAnalytics,
  DashboardPaymentStats,
  DashboardWebhookStats,
  HealthStatus,
  RecentTransaction
} from '../models/dashboard.model';

@Injectable({
  providedIn: 'root'
})
export class DashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  getHealth(): Observable<HealthStatus> {
    return this.http
      .get<ApiResponse<HealthStatus>>(`${this.baseUrl}/health`)
      .pipe(map((res) => res.data));
  }

  getPaymentStats(): Observable<DashboardPaymentStats> {
    return this.http
      .get<ApiResponse<DashboardPaymentStats>>(`${this.baseUrl}/dashboard/stats`)
      .pipe(map((res) => res.data));
  }

  getRecentTransactions(limit = 10): Observable<RecentTransaction[]> {
    const params = new HttpParams().set('limit', String(limit));
    return this.http
      .get<ApiResponse<RecentTransaction[]>>(`${this.baseUrl}/dashboard/recent-transactions`, {
        params
      })
      .pipe(map((res) => res.data));
  }

  getWebhookStats(): Observable<DashboardWebhookStats> {
    return this.http
      .get<ApiResponse<DashboardWebhookStats>>(`${this.baseUrl}/dashboard/webhook-stats`)
      .pipe(map((res) => res.data));
  }

  getAnalytics(days = 7): Observable<DashboardAnalytics> {
    const params = new HttpParams().set('days', String(days));
    return this.http
      .get<ApiResponse<DashboardAnalytics>>(`${this.baseUrl}/dashboard/analytics`, { params })
      .pipe(map((res) => res.data));
  }
}
