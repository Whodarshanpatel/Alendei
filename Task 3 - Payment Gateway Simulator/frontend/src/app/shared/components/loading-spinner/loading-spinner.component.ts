import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-loading-spinner',
  standalone: true,
  template: `
    <div class="loading-box" role="status" aria-live="polite">
      <div class="spinner"></div>
      <span class="loading-text">{{ message }}</span>
    </div>
  `,
  styles: [
    `
      .loading-box {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 40px 20px;
        color: var(--text-muted);
      }

      .spinner {
        width: 28px;
        height: 28px;
        border: 3px solid var(--border-subtle);
        border-top-color: var(--brand-primary);
        border-radius: 50%;
        animation: spin 0.8s linear infinite;
      }

      .loading-text {
        font-size: 13.5px;
        font-weight: 500;
      }

      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
    `
  ]
})
export class LoadingSpinnerComponent {
  @Input() message = 'Loading dashboard metrics...';
}
