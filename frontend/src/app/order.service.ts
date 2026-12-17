import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Order, OrderDetails } from './order.model';

@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly http = inject(HttpClient);
  private readonly ordersUrl = '/api/orders';

  getOrders(): Observable<Order[]> {
    return this.http.get<Order[]>(this.ordersUrl);
  }

  createOrder(details: OrderDetails): Observable<Order> {
    return this.http.post<Order>(this.ordersUrl, details);
  }

  updateOrder(id: string, details: OrderDetails): Observable<Order> {
    return this.http.put<Order>(`${this.ordersUrl}/${id}`, details);
  }

  deleteOrder(id: string): Observable<void> {
    return this.http.delete<void>(`${this.ordersUrl}/${id}`);
  }
}
