import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  template: `
    <div class="empty-state" [class.empty-state--error]="variant === 'error'">
      <div class="empty-icon">
        @if (variant === 'error') {
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        } @else {
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        }
      </div>
      <h4 class="empty-title">{{ title }}</h4>
      <p class="empty-description">{{ description }}</p>
      @if (actionLabel) {
        <button type="button" class="retry-btn" (click)="action.emit()">
          {{ actionLabel }}
        </button>
      }
    </div>
  `,
  styles: [
    `
      .empty-state {
        text-align: center;
        padding: 36px 20px;
        border: 1px dashed var(--border-strong);
        border-radius: var(--radius-md);
        background: var(--bg-surface-muted);
      }

      .empty-state--error {
        border-color: var(--status-failed-border);
        background: var(--status-failed-bg);
      }

      .empty-icon {
        width: 40px;
        height: 40px;
        margin: 0 auto 12px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--bg-surface);
        color: var(--text-muted);
        border: 1px solid var(--border-subtle);
      }

      .empty-state--error .empty-icon {
        color: var(--status-failed);
        border-color: var(--status-failed-border);
      }

      .empty-icon svg {
        width: 20px;
        height: 20px;
      }

      .empty-title {
        margin: 0 0 6px;
        font-size: 15px;
        font-weight: 600;
        color: var(--text-primary);
      }

      .empty-description {
        margin: 0 auto;
        max-width: 420px;
        font-size: 13px;
        color: var(--text-secondary);
      }

      .retry-btn {
        margin-top: 14px;
        padding: 8px 16px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--border-strong);
        background: var(--bg-surface);
        color: var(--text-primary);
        font-size: 13px;
        font-weight: 600;
      }

      .retry-btn:hover {
        background: var(--bg-app);
      }
    `
  ]
})
export class EmptyStateComponent {
  @Input({ required: true }) title!: string;
  @Input({ required: true }) description!: string;
  @Input() variant: 'empty' | 'error' = 'empty';
  @Input() actionLabel = '';
  @Output() action = new EventEmitter<void>();
}
