import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/dashboard.model';
import {
  CreateWebhookRequest,
  ListWebhooksQuery,
  UpdateWebhookRequest,
  WebhookConfiguration,
  WebhookPaginatedResponse
} from '../models/webhook.model';

@Injectable({
  providedIn: 'root'
})
export class WebhookService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/webhooks`;

  listWebhooks(query: ListWebhooksQuery = {}): Observable<WebhookPaginatedResponse> {
    let params = new HttpParams();

    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    if (query.isActive === 'true' || query.isActive === 'false') {
      params = params.set('isActive', query.isActive);
    }
    if (query.event) {
      params = params.set('event', query.event);
    }
    if (query.page) {
      params = params.set('page', String(query.page));
    }
    if (query.limit) {
      params = params.set('limit', String(query.limit));
    }

    return this.http.get<WebhookPaginatedResponse>(this.baseUrl, { params });
  }

  getWebhookById(id: string): Observable<WebhookConfiguration> {
    return this.http
      .get<ApiResponse<WebhookConfiguration>>(`${this.baseUrl}/${encodeURIComponent(id)}`)
      .pipe(map((res) => res.data));
  }

  createWebhook(payload: CreateWebhookRequest): Observable<WebhookConfiguration> {
    return this.http
      .post<ApiResponse<WebhookConfiguration>>(this.baseUrl, payload)
      .pipe(map((res) => res.data));
  }

  updateWebhook(id: string, payload: UpdateWebhookRequest): Observable<WebhookConfiguration> {
    return this.http
      .put<ApiResponse<WebhookConfiguration>>(`${this.baseUrl}/${encodeURIComponent(id)}`, payload)
      .pipe(map((res) => res.data));
  }

  deleteWebhook(id: string): Observable<WebhookConfiguration> {
    return this.http
      .delete<ApiResponse<WebhookConfiguration>>(`${this.baseUrl}/${encodeURIComponent(id)}`)
      .pipe(map((res) => res.data));
  }
}
