import { Routes } from '@angular/router';
import { DashboardComponent } from './features/dashboard/dashboard.component';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  {
    path: 'dashboard',
    component: DashboardComponent,
    data: { title: 'Overview' }
  },
  {
    path: 'payments',
    loadComponent: () =>
      import('./features/payments/payment-list/payment-list.component').then(
        (m) => m.PaymentListComponent
      ),
    data: { title: 'Payments' }
  },
  {
    path: 'payments/create',
    loadComponent: () =>
      import('./features/payments/payment-create/payment-create.component').then(
        (m) => m.PaymentCreateComponent
      ),
    data: { title: 'Create Payment' }
  },
  {
    path: 'payments/:id',
    loadComponent: () =>
      import('./features/payments/payment-detail/payment-detail.component').then(
        (m) => m.PaymentDetailComponent
      ),
    data: { title: 'Payment Details' }
  },
  {
    path: 'webhooks',
    loadComponent: () =>
      import('./features/webhooks/webhook-list/webhook-list.component').then(
        (m) => m.WebhookListComponent
      ),
    data: { title: 'Webhook Configurations' }
  },
  {
    path: 'webhooks/create',
    loadComponent: () =>
      import('./features/webhooks/webhook-create/webhook-create.component').then(
        (m) => m.WebhookCreateComponent
      ),
    data: { title: 'Register Webhook' }
  },
  {
    path: 'webhooks/:id',
    loadComponent: () =>
      import('./features/webhooks/webhook-detail/webhook-detail.component').then(
        (m) => m.WebhookDetailComponent
      ),
    data: { title: 'Webhook Details' }
  },
  {
    path: 'webhook-logs',
    loadComponent: () =>
      import('./features/webhook-logs/webhook-log-list/webhook-log-list.component').then(
        (m) => m.WebhookLogListComponent
      ),
    data: { title: 'Webhook Delivery Logs' }
  },
  {
    path: 'webhook-logs/:id',
    loadComponent: () =>
      import('./features/webhook-logs/webhook-log-detail/webhook-log-detail.component').then(
        (m) => m.WebhookLogDetailComponent
      ),
    data: { title: 'Delivery Log Details' }
  },
  { path: '**', redirectTo: 'dashboard' }
];
