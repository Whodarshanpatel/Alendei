import { Component, inject } from '@angular/core';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  template: `
    <div class="toast-stack" aria-live="polite">
      @for (toast of notificationService.toasts(); track toast.id) {
        <div class="toast" [class]="'toast toast-' + toast.type" role="alert">
          <div class="toast-body">
            <strong class="toast-title">{{ toast.title }}</strong>
            <span class="toast-msg">{{ toast.message }}</span>
          </div>
          <button
            type="button"
            class="toast-close"
            aria-label="Close notification"
            (click)="notificationService.dismiss(toast.id)"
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
        top: 1rem;
        right: 1rem;
        z-index: 1100;
        display: flex;
        flex-direction: column;
        gap: 0.625rem;
        width: min(380px, calc(100vw - 2rem));
      }

      .toast {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 0.75rem;
        padding: 0.85rem 1rem;
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-left-width: 4px;
        box-shadow: var(--shadow-md);
      }

      .toast-success {
        border-left-color: var(--success);
      }

      .toast-error {
        border-left-color: var(--danger);
      }

      .toast-info {
        border-left-color: var(--primary);
      }

      .toast-body {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
      }

      .toast-title {
        font-size: 0.825rem;
        font-weight: 600;
        color: var(--text-primary);
      }

      .toast-msg {
        font-size: 0.825rem;
        color: var(--text-secondary);
      }

      .toast-close {
        background: transparent;
        border: none;
        font-size: 1.2rem;
        line-height: 1;
        color: var(--text-muted);
        cursor: pointer;
        padding: 0 0.2rem;
      }

      .toast-close:hover {
        color: var(--text-primary);
      }
    `
  ]
})
export class ToastContainerComponent {
  readonly notificationService = inject(NotificationService);
}
