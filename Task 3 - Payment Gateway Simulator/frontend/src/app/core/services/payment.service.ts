import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/dashboard.model';
import {
  CreatePaymentRequest,
  CrmCustomerSummary,
  ListPaymentsQuery,
  PaginatedResponse,
  Payment,
  RefundPaymentRequest,
  SimulatePaymentRequest
} from '../models/payment.model';

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/payments`;

  listPayments(query: ListPaymentsQuery = {}): Observable<PaginatedResponse<Payment>> {
    let params = new HttpParams();

    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }
    if (query.status) {
      params = params.set('status', query.status);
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

    return this.http.get<PaginatedResponse<Payment>>(this.baseUrl, { params });
  }

  getPaymentById(id: string): Observable<Payment> {
    return this.http
      .get<ApiResponse<Payment>>(`${this.baseUrl}/${encodeURIComponent(id)}`)
      .pipe(map((res) => res.data));
  }

  createPayment(payload: CreatePaymentRequest): Observable<Payment> {
    return this.http
      .post<ApiResponse<Payment>>(this.baseUrl, payload)
      .pipe(map((res) => res.data));
  }

  simulatePayment(id: string, payload: SimulatePaymentRequest): Observable<Payment> {
    return this.http
      .post<ApiResponse<Payment>>(`${this.baseUrl}/${encodeURIComponent(id)}/simulate`, payload)
      .pipe(map((res) => res.data));
  }

  refundPayment(id: string, payload: RefundPaymentRequest = {}): Observable<Payment> {
    return this.http
      .post<ApiResponse<Payment>>(`${this.baseUrl}/${encodeURIComponent(id)}/refund`, payload)
      .pipe(map((res) => res.data));
  }

  listCrmCustomers(): Observable<CrmCustomerSummary[]> {
    const params = new HttpParams()
      .set('limit', '100')
      .set('sortBy', 'fullName')
      .set('sortOrder', 'asc');
    return this.http
      .get<ApiResponse<CrmCustomerSummary[]>>(`${environment.crmApiBaseUrl}/customers`, { params })
      .pipe(map((res) => res.data || []));
  }

  verifyCrmCustomer(customerId: string): Observable<CrmCustomerSummary> {
    return this.http
      .get<ApiResponse<CrmCustomerSummary>>(
        `${environment.crmApiBaseUrl}/customers/${encodeURIComponent(customerId.trim())}`
      )
      .pipe(map((res) => res.data));
  }
}
