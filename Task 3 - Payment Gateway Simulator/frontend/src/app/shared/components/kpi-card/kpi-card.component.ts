import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

export type KpiTone = 'indigo' | 'emerald' | 'rose' | 'amber' | 'violet' | 'slate';

@Component({
  selector: 'app-kpi-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <article class="kpi-card" [attr.data-tone]="tone">
      <div class="kpi-header">
        <span class="kpi-label">{{ label }}</span>
        <span class="kpi-icon" [attr.aria-hidden]="true">
          @switch (icon) {
            @case ('payments') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <path d="M2 10h20" />
              </svg>
            }
            @case ('success') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            }
            @case ('failed') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            }
            @case ('pending') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            }
            @case ('refund') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="1 4 1 10 7 10" />
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
              </svg>
            }
            @case ('value') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M6 3h12" />
                <path d="M6 8h12" />
                <path d="m6 13 8.5 8" />
                <path d="M6 13h3a4 4 0 0 0 0-8" />
              </svg>
            }
            @case ('webhook') {
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2" />
                <path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06" />
                <path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8" />
              </svg>
            }
          }
        </span>
      </div>
      <div class="kpi-value">{{ value }}</div>
      @if (subtitle) {
        <div class="kpi-subtitle">{{ subtitle }}</div>
      }
    </article>
  `,
  styles: [
    `
      .kpi-card {
        background: var(--bg-surface);
        border: 1px solid var(--border-subtle);
        border-radius: var(--radius-md);
        padding: 18px 20px;
        box-shadow: var(--shadow-xs);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }

      .kpi-card:hover {
        transform: translateY(-1px);
        box-shadow: var(--shadow-sm);
      }

      .kpi-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 10px;
      }

      .kpi-label {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--text-muted);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }

      .kpi-icon {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .kpi-icon svg {
        width: 18px;
        height: 18px;
      }

      [data-tone='indigo'] .kpi-icon {
        background: var(--brand-primary-soft);
        color: var(--brand-primary);
      }
      [data-tone='emerald'] .kpi-icon {
        background: var(--status-success-bg);
        color: var(--status-success);
      }
      [data-tone='rose'] .kpi-icon {
        background: var(--status-failed-bg);
        color: var(--status-failed);
      }
      [data-tone='amber'] .kpi-icon {
        background: var(--status-pending-bg);
        color: var(--status-pending);
      }
      [data-tone='violet'] .kpi-icon {
        background: var(--status-refunded-bg);
        color: var(--status-refunded);
      }
      [data-tone='slate'] .kpi-icon {
        background: #f1f5f9;
        color: #334155;
      }

      .kpi-value {
        font-size: 26px;
        font-weight: 700;
        color: var(--text-primary);
        letter-spacing: -0.02em;
        line-height: 1.2;
      }

      .kpi-subtitle {
        margin-top: 6px;
        font-size: 12.5px;
        color: var(--text-secondary);
      }
    `
  ]
})
export class KpiCardComponent {
  @Input({ required: true }) label!: string;
  @Input({ required: true }) value!: string | number;
  @Input() subtitle = '';
  @Input() icon: 'payments' | 'success' | 'failed' | 'pending' | 'refund' | 'value' | 'webhook' =
    'payments';
  @Input() tone: KpiTone = 'indigo';
}
