import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { Order, OrderDetails, OrderItem } from './order.model';
import { OrderService } from './order.service';

interface OrderForm {
  customerName: string;
  customerEmail: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

const emptyForm = (): OrderForm => ({
  customerName: '',
  customerEmail: '',
  productName: '',
  quantity: 1,
  unitPrice: 0
});

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html'
})
export class AppComponent implements OnInit {
  private readonly orderService = inject(OrderService);
  private additionalItems: OrderItem[] = [];

  orders: Order[] = [];
  form: OrderForm = emptyForm();
  editingOrderId: string | null = null;
  loading = false;
  saving = false;
  errorMessage = '';
  successMessage = '';

  ngOnInit(): void {
    this.loadOrders();
  }

  loadOrders(): void {
    this.loading = true;
    this.errorMessage = '';
    this.orderService.getOrders().subscribe({
      next: (orders) => {
        this.orders = orders;
        this.loading = false;
      },
      error: (error: HttpErrorResponse) => {
        this.errorMessage = this.getErrorMessage(error);
        this.loading = false;
      }
    });
  }

  saveOrder(form: NgForm): void {
    if (form.invalid || this.saving) {
      return;
    }

    const details: OrderDetails = {
      customerName: this.form.customerName.trim(),
      customerEmail: this.form.customerEmail.trim(),
      items: [
        {
          productName: this.form.productName.trim(),
          quantity: Number(this.form.quantity),
          unitPrice: Number(this.form.unitPrice)
        },
        ...this.additionalItems
      ]
    };

    this.saving = true;
    this.errorMessage = '';
    this.successMessage = '';
    const request = this.editingOrderId
      ? this.orderService.updateOrder(this.editingOrderId, details)
      : this.orderService.createOrder(details);

    request.subscribe({
      next: () => {
        this.successMessage = this.editingOrderId
          ? 'Order updated.'
          : 'Order created.';
        this.cancelEdit(form);
        this.loadOrders();
        this.saving = false;
      },
      error: (error: HttpErrorResponse) => {
        this.errorMessage = this.getErrorMessage(error);
        this.saving = false;
      }
    });
  }

  editOrder(order: Order): void {
    const firstItem = order.items[0];
    this.additionalItems = order.items.slice(1);
    this.editingOrderId = order._id;
    this.form = {
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      productName: firstItem.productName,
      quantity: firstItem.quantity,
      unitPrice: firstItem.unitPrice
    };
    this.successMessage = '';
    this.errorMessage = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  deleteOrder(order: Order): void {
    if (!window.confirm(`Delete the order for ${order.customerName}?`)) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';
    this.orderService.deleteOrder(order._id).subscribe({
      next: () => {
        this.successMessage = 'Order deleted.';
        this.loadOrders();
      },
      error: (error: HttpErrorResponse) => {
        this.errorMessage = this.getErrorMessage(error);
      }
    });
  }

  cancelEdit(form?: NgForm): void {
    this.editingOrderId = null;
    this.additionalItems = [];
    this.form = emptyForm();
    form?.resetForm(this.form);
  }

  private getErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return 'Cannot reach the API. Check that the backend and MongoDB are running.';
    }
    return error.error?.message ?? 'The request could not be completed.';
  }
}
