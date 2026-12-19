import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { DashboardService } from './core/services/dashboard.service';
import { RealtimeService } from './core/services/realtime.service';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';

interface NavItem {
  label: string;
  route: string;
  icon: 'overview' | 'payments' | 'create' | 'webhooks' | 'logs';
  exact: boolean;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, ToastContainerComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit {
  private readonly router = inject(Router);
  private readonly dashboardService = inject(DashboardService);
  readonly realtimeService = inject(RealtimeService);

  readonly sidebarOpen = signal(false);
  readonly currentTitle = signal('Overview');
  readonly apiConnected = signal<boolean | null>(null);

  readonly navItems: NavItem[] = [
    { label: 'Overview', route: '/dashboard', icon: 'overview', exact: true },
    { label: 'Payments', route: '/payments', icon: 'payments', exact: true },
    { label: 'Create Payment', route: '/payments/create', icon: 'create', exact: true },
    { label: 'Webhook Configurations', route: '/webhooks', icon: 'webhooks', exact: true },
    { label: 'Webhook Delivery Logs', route: '/webhook-logs', icon: 'logs', exact: true }
  ];

  ngOnInit(): void {
    this.syncTitleFromUrl(this.router.url);

    this.router.events
      .pipe(filter((evt): evt is NavigationEnd => evt instanceof NavigationEnd))
      .subscribe((evt) => {
        this.syncTitleFromUrl(evt.urlAfterRedirects);
        this.sidebarOpen.set(false);
      });

    this.checkBackendHealth();
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((open) => !open);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }

  private checkBackendHealth(): void {
    this.dashboardService.getHealth().subscribe({
      next: (health) => {
        this.apiConnected.set(health.status === 'ok' && health.database?.pingOk === true);
      },
      error: () => {
        this.apiConnected.set(false);
      }
    });
  }

  private syncTitleFromUrl(url: string): void {
    const cleanUrl = url.split('?')[0];
    const match = this.navItems.find((item) => cleanUrl === item.route);
    if (match) {
      this.currentTitle.set(match.label);
    } else if (cleanUrl.startsWith('/payments/create')) {
      this.currentTitle.set('Create Payment');
    } else if (cleanUrl.startsWith('/payments/')) {
      this.currentTitle.set('Payment Details');
    } else if (cleanUrl.startsWith('/webhooks/create')) {
      this.currentTitle.set('Register Webhook');
    } else if (cleanUrl.startsWith('/webhooks/')) {
      this.currentTitle.set('Webhook Details');
    } else if (cleanUrl.startsWith('/webhook-logs/')) {
      this.currentTitle.set('Delivery Log Details');
    } else {
      this.currentTitle.set('Overview');
    }
  }
}
