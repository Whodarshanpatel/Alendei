import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-stack" aria-live="polite" aria-atomic="true">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [ngClass]="'toast--' + toast.tone" role="alert">
          <div class="toast-body">
            <strong class="toast-title">{{ toast.title }}</strong>
            <p class="toast-message">{{ toast.message }}</p>
          </div>
          <button
            type="button"
            class="toast-close"
            aria-label="Dismiss notification"
            (click)="toastService.dismiss(toast.id)"
          >
            &times;
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toast-stack {
        position: fixed;
        top: 76px;
        right: 20px;
        z-index: 80;
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-width: 380px;
        width: calc(100vw - 32px);
      }

      .toast {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding: 13px 15px;
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        border: 1px solid var(--border-subtle);
        box-shadow: var(--shadow-md);
      }

      .toast--success {
        border-left: 4px solid var(--status-success);
      }

      .toast--error {
        border-left: 4px solid var(--status-failed);
      }

      .toast--info {
        border-left: 4px solid var(--brand-primary);
      }

      .toast-title {
        display: block;
        font-size: 13px;
        font-weight: 700;
        color: var(--text-primary);
      }

      .toast-message {
        margin: 3px 0 0;
        font-size: 12.5px;
        color: var(--text-secondary);
      }

      .toast-close {
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-size: 18px;
        line-height: 1;
        padding: 0 2px;
      }
    `
  ]
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
}
