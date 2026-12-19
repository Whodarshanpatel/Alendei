import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    @if (open()) {
      <div class="modal-backdrop" (click)="onBackdropClick()">
        <div
          class="modal-card"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title()"
          (click)="$event.stopPropagation()"
        >
          <div class="modal-header">
            <h3>{{ title() }}</h3>
          </div>
          <div class="modal-body">
            <p>{{ message() }}</p>
          </div>
          <div class="modal-footer">
            <button
              type="button"
              class="btn btn-secondary"
              [disabled]="busy()"
              (click)="cancelled.emit()"
            >
              {{ cancelText() }}
            </button>
            <button
              type="button"
              class="btn btn-danger"
              [disabled]="busy()"
              (click)="confirmed.emit()"
            >
              {{ busy() ? 'Deleting...' : confirmText() }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 1050;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        background: rgba(15, 23, 42, 0.5);
      }

      .modal-card {
        width: min(440px, 100%);
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-md);
        overflow: hidden;
      }

      .modal-header {
        padding: 1rem 1.25rem;
        border-bottom: 1px solid var(--border-color);
      }

      .modal-header h3 {
        margin: 0;
        font-size: 1rem;
        font-weight: 600;
        color: var(--text-primary);
      }

      .modal-body {
        padding: 1.15rem 1.25rem;
      }

      .modal-body p {
        margin: 0;
        color: var(--text-secondary);
        font-size: 0.9rem;
        line-height: 1.55;
      }

      .modal-footer {
        display: flex;
        justify-content: flex-end;
        gap: 0.625rem;
        padding: 0.9rem 1.25rem;
        background: var(--bg-app);
        border-top: 1px solid var(--border-color);
      }
    `
  ]
})
export class ConfirmDialogComponent {
  readonly open = input.required<boolean>();
  readonly title = input<string>('Confirm Action');
  readonly message = input<string>('Are you sure you want to continue?');
  readonly confirmText = input<string>('Delete');
  readonly cancelText = input<string>('Cancel');
  readonly busy = input<boolean>(false);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  protected onBackdropClick(): void {
    if (!this.busy()) {
      this.cancelled.emit();
    }
  }
}
