import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="badge" [ngClass]="'badge--' + status.toLowerCase()">
      <span class="dot"></span>
      {{ status }}
    </span>
  `,
  styles: [
    `
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        border: 1px solid transparent;
        white-space: nowrap;
      }

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
      }

      .badge--success,
      .badge--active {
        color: var(--status-success);
        background: var(--status-success-bg);
        border-color: var(--status-success-border);
      }

      .badge--inactive {
        color: var(--text-muted);
        background: #f1f5f9;
        border-color: var(--border-strong);
      }

      .badge--failed {
        color: var(--status-failed);
        background: var(--status-failed-bg);
        border-color: var(--status-failed-border);
      }

      .badge--pending,
      .badge--retrying {
        color: var(--status-pending);
        background: var(--status-pending-bg);
        border-color: var(--status-pending-border);
      }

      .badge--refunded {
        color: var(--status-refunded);
        background: var(--status-refunded-bg);
        border-color: var(--status-refunded-border);
      }

      .badge--created {
        color: var(--status-created);
        background: var(--status-created-bg);
        border-color: var(--status-created-border);
      }
    `
  ]
})
export class StatusBadgeComponent {
  @Input({ required: true }) status!: string;
}
