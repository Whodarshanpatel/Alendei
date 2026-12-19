import { Routes } from '@angular/router';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { CustomerListComponent } from './features/customers/customer-list/customer-list.component';
import { CustomerFormComponent } from './features/customers/customer-form/customer-form.component';
import { CustomerDetailComponent } from './features/customers/customer-detail/customer-detail.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'dashboard', component: DashboardComponent, title: 'Dashboard | PulseCRM' },
  { path: 'customers', component: CustomerListComponent, title: 'Customers | PulseCRM' },
  { path: 'customers/new', component: CustomerFormComponent, title: 'Add Customer | PulseCRM' },
  { path: 'customers/:id', component: CustomerDetailComponent, title: 'Customer Details | PulseCRM' },
  { path: 'customers/:id/edit', component: CustomerFormComponent, title: 'Edit Customer | PulseCRM' },
  { path: '**', redirectTo: 'dashboard' }
];
