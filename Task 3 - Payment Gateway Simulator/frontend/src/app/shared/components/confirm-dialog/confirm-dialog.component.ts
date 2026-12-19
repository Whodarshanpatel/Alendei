import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface ConfirmDialogResult {
  reason: string;
  selectedOption: string;
}

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (open) {
      <div class="dialog-backdrop" (click)="onCancel()">
        <div
          class="dialog-card"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title"
          (click)="$event.stopPropagation()"
        >
          <div class="dialog-header">
            <h3>{{ title }}</h3>
            <button type="button" class="close-x" aria-label="Close dialog" (click)="onCancel()">
              &times;
            </button>
          </div>

          <p class="dialog-message">{{ message }}</p>

          @if (selectOptions.length > 0) {
            <div class="dialog-field">
              <label for="dialog-select">{{ selectLabel }}</label>
              <select id="dialog-select" [(ngModel)]="selectedValue">
                @for (opt of selectOptions; track opt) {
                  <option [value]="opt">{{ opt }}</option>
                }
              </select>
            </div>
          }

          @if (showReasonInput) {
            <div class="dialog-field">
              <label for="dialog-reason">{{ reasonLabel }}</label>
              <input
                id="dialog-reason"
                type="text"
                [(ngModel)]="reasonValue"
                [placeholder]="reasonPlaceholder"
                maxlength="300"
              />
            </div>
          }

          <div class="dialog-actions">
            <button
              type="button"
              class="btn btn-secondary"
              [disabled]="busy"
              (click)="onCancel()"
            >
              {{ cancelLabel }}
            </button>
            <button
              type="button"
              class="btn"
              [ngClass]="'btn--' + tone"
              [disabled]="busy"
              (click)="onConfirm()"
            >
              {{ busy ? 'Processing...' : confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .dialog-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.55);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 90;
      }

      .dialog-card {
        width: 100%;
        max-width: 440px;
        background: var(--bg-surface);
        border: 1px solid var(--border-subtle);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-md);
        padding: 20px 22px;
      }

      .dialog-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 10px;
      }

      .dialog-header h3 {
        margin: 0;
        font-size: 16.5px;
        font-weight: 700;
        color: var(--text-primary);
      }

      .close-x {
        border: none;
        background: transparent;
        font-size: 20px;
        color: var(--text-muted);
        line-height: 1;
      }

      .dialog-message {
        margin: 0 0 16px;
        font-size: 13.5px;
        color: var(--text-secondary);
      }

      .dialog-field {
        margin-bottom: 14px;
      }

      .dialog-field label {
        display: block;
        margin-bottom: 6px;
        font-size: 12.5px;
        font-weight: 600;
        color: var(--text-secondary);
      }

      .dialog-field input,
      .dialog-field select {
        width: 100%;
        padding: 9px 12px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--border-strong);
        background: var(--bg-surface);
        color: var(--text-primary);
        font-size: 13.5px;
        font-family: inherit;
      }

      .dialog-actions {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 18px;
      }

      .btn {
        padding: 9px 16px;
        border-radius: var(--radius-sm);
        font-size: 13px;
        font-weight: 600;
        border: 1px solid transparent;
      }

      .btn:disabled {
        opacity: 0.65;
        cursor: not-allowed;
      }

      .btn-secondary {
        background: var(--bg-surface);
        border-color: var(--border-strong);
        color: var(--text-primary);
      }

      .btn--primary {
        background: var(--brand-primary);
        color: #ffffff;
      }

      .btn--success {
        background: var(--status-success);
        color: #ffffff;
      }

      .btn--danger {
        background: var(--status-failed);
        color: #ffffff;
      }
    `
  ]
})
export class ConfirmDialogComponent implements OnChanges {
  @Input() open = false;
  @Input() title = 'Confirm Action';
  @Input() message = 'Are you sure you want to continue?';
  @Input() confirmLabel = 'Confirm';
  @Input() cancelLabel = 'Cancel';
  @Input() tone: 'primary' | 'success' | 'danger' = 'primary';
  @Input() busy = false;

  @Input() showReasonInput = false;
  @Input() reasonLabel = 'Reason (optional)';
  @Input() reasonPlaceholder = '';
  @Input() defaultReason = '';

  @Input() selectLabel = 'Payment Method';
  @Input() selectOptions: string[] = [];
  @Input() defaultSelectedOption = '';

  @Output() confirmed = new EventEmitter<ConfirmDialogResult>();
  @Output() cancelled = new EventEmitter<void>();

  reasonValue = '';
  selectedValue = '';

  ngOnChanges(): void {
    if (this.open) {
      this.reasonValue = this.defaultReason;
      this.selectedValue = this.defaultSelectedOption || this.selectOptions[0] || '';
    }
  }

  onConfirm(): void {
    this.confirmed.emit({
      reason: this.reasonValue.trim(),
      selectedOption: this.selectedValue
    });
  }

  onCancel(): void {
    if (!this.busy) {
      this.cancelled.emit();
    }
  }
}
