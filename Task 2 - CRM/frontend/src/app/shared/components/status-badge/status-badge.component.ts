import { Component, input } from '@angular/core';
import { CustomerStatus } from '../../../core/models/customer.model';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `
    <span class="badge" [class.badge-active]="status() === 'Active'" [class.badge-inactive]="status() === 'Inactive'">
      <span class="dot"></span>
      {{ status() }}
    </span>
  `,
  styles: [
    `
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 0.375rem;
        padding: 0.2rem 0.6rem;
        border-radius: 999px;
        font-size: 0.75rem;
        font-weight: 600;
        line-height: 1.3;
      }

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
      }

      .badge-active {
        background: var(--success-soft);
        color: #065f46;
        border: 1px solid var(--success-border);
      }

      .badge-active .dot {
        background: var(--success);
      }

      .badge-inactive {
        background: var(--bg-muted);
        color: var(--text-secondary);
        border: 1px solid var(--border-strong);
      }

      .badge-inactive .dot {
        background: var(--text-muted);
      }
    `
  ]
})
export class StatusBadgeComponent {
  readonly status = input.required<CustomerStatus>();
}
