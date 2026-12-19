import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/dashboard.model';
import {
  ListWebhookLogsQuery,
  WebhookDeliveryLog,
  WebhookLogListResponse
} from '../models/webhook-log.model';

@Injectable({
  providedIn: 'root'
})
export class WebhookLogService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/webhook-logs`;

  listLogs(query: ListWebhookLogsQuery = {}): Observable<WebhookLogListResponse> {
    const params = this.buildParams(query);
    return this.http.get<WebhookLogListResponse>(this.baseUrl, { params });
  }

  getLogById(id: string): Observable<WebhookDeliveryLog> {
    return this.http
      .get<ApiResponse<WebhookDeliveryLog>>(`${this.baseUrl}/${encodeURIComponent(id)}`)
      .pipe(map((res) => res.data));
  }

  getLogsByEvent(
    eventId: string,
    query: ListWebhookLogsQuery = {}
  ): Observable<WebhookLogListResponse> {
    const params = this.buildParams(query);
    return this.http.get<WebhookLogListResponse>(
      `${this.baseUrl}/event/${encodeURIComponent(eventId)}`,
      { params }
    );
  }

  retryLog(id: string): Observable<WebhookDeliveryLog> {
    return this.http
      .post<ApiResponse<WebhookDeliveryLog>>(
        `${this.baseUrl}/${encodeURIComponent(id)}/retry`,
        {}
      )
      .pipe(map((res) => res.data));
  }

  private buildParams(query: ListWebhookLogsQuery): HttpParams {
    let params = new HttpParams();

    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    if (query.eventId?.trim()) {
      params = params.set('eventId', query.eventId.trim());
    }
    if (query.deliveryStatus) {
      params = params.set('deliveryStatus', query.deliveryStatus);
    }
    if (query.eventType) {
      params = params.set('eventType', query.eventType);
    }
    if (query.webhookId?.trim()) {
      params = params.set('webhookId', query.webhookId.trim());
    }
    if (query.sortBy) {
      params = params.set('sortBy', query.sortBy);
    }
    if (query.sortOrder) {
      params = params.set('sortOrder', query.sortOrder);
    }
    if (query.page) {
      params = params.set('page', String(query.page));
    }
    if (query.limit) {
      params = params.set('limit', String(query.limit));
    }

    return params;
  }
}
