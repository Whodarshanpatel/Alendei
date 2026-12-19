import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ApiErrorBody,
  ApiFieldError,
  CustomerListResponse,
  CustomerPayload,
  CustomerQueryParams,
  CustomerResponse,
  DashboardStatsResponse
} from '../models/customer.model';

@Injectable({
  providedIn: 'root'
})
export class CustomerService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl;

  getDashboardStats(): Observable<DashboardStatsResponse> {
    return this.http.get<DashboardStatsResponse>(`${this.apiBaseUrl}/dashboard/stats`);
  }

  getCustomers(query: CustomerQueryParams = {}): Observable<CustomerListResponse> {
    const params = this.buildQueryParams(query, true);
    return this.http.get<CustomerListResponse>(`${this.apiBaseUrl}/customers`, { params });
  }

  exportCustomers(query: CustomerQueryParams = {}): Observable<HttpResponse<Blob>> {
    const params = this.buildQueryParams(query, false);
    return this.http.get(`${this.apiBaseUrl}/customers/export`, {
      params,
      observe: 'response',
      responseType: 'blob'
    });
  }

  downloadExcelResponse(response: HttpResponse<Blob>): string {
    const blob = response.body;
    if (!blob) {
      throw new Error('Empty Excel file received from server.');
    }

    const disposition = response.headers.get('Content-Disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = match?.[1] || `customers_${dateStamp}.xlsx`;

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    return filename;
  }

  private buildQueryParams(query: CustomerQueryParams, includePagination: boolean): HttpParams {
    let params = new HttpParams();

    if (includePagination && query.page) {
      params = params.set('page', String(query.page));
    }
    if (includePagination && query.limit) {
      params = params.set('limit', String(query.limit));
    }
    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    if (query.status) {
      params = params.set('status', query.status);
    }
    if (query.company?.trim()) {
      params = params.set('company', query.company.trim());
    }
    if (query.sortBy) {
      params = params.set('sortBy', query.sortBy);
    }
    if (query.sortOrder) {
      params = params.set('sortOrder', query.sortOrder);
    }

    return params;
  }

  getCustomerById(id: string): Observable<CustomerResponse> {
    return this.http.get<CustomerResponse>(
      `${this.apiBaseUrl}/customers/${encodeURIComponent(id)}`
    );
  }

  createCustomer(payload: CustomerPayload): Observable<CustomerResponse> {
    return this.http.post<CustomerResponse>(`${this.apiBaseUrl}/customers`, payload);
  }

  updateCustomer(id: string, payload: Partial<CustomerPayload>): Observable<CustomerResponse> {
    return this.http.put<CustomerResponse>(
      `${this.apiBaseUrl}/customers/${encodeURIComponent(id)}`,
      payload
    );
  }

  deleteCustomer(id: string): Observable<CustomerResponse> {
    return this.http.delete<CustomerResponse>(
      `${this.apiBaseUrl}/customers/${encodeURIComponent(id)}`
    );
  }

  extractErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0) {
        return `Unable to reach the CRM backend server at ${this.apiBaseUrl}.`;
      }
      const body = err.error as ApiErrorBody | null;
      if (body?.message) {
        return body.message;
      }
      return `Request failed with status ${err.status}`;
    }
    return fallback;
  }

  async extractBlobErrorMessage(
    err: unknown,
    fallback = 'Failed to export customer records.'
  ): Promise<string> {
    if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
      try {
        const text = await err.error.text();
        const parsed = JSON.parse(text) as ApiErrorBody;
        if (parsed?.message) {
          return parsed.message;
        }
      } catch {
        // Fall through to standard HTTP error handling
      }
    }
    return this.extractErrorMessage(err, fallback);
  }

  extractFieldErrors(err: unknown): ApiFieldError[] {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as ApiErrorBody | null;
      if (Array.isArray(body?.errors)) {
        return body.errors;
      }
    }
    return [];
  }
}
