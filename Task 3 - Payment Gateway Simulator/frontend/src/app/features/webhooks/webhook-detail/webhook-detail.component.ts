import { CommonModule, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  SELECTABLE_WEBHOOK_EVENTS,
  WebhookConfiguration,
  WebhookEventType
} from '../../../core/models/webhook.model';
import { ToastService } from '../../../core/services/toast.service';
import { WebhookService } from '../../../core/services/webhook.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

const httpUrlValidator = (control: AbstractControl): ValidationErrors | null => {
  const raw = typeof control.value === 'string' ? control.value.trim() : '';
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    const valid = (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
    return valid ? null : { invalidHttpUrl: true };
  } catch {
    return { invalidHttpUrl: true };
  }
};

@Component({
  selector: 'app-webhook-detail',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    DatePipe,
    StatusBadgeComponent,
    LoadingSpinnerComponent,
    EmptyStateComponent,
    ConfirmDialogComponent
  ],
  templateUrl: './webhook-detail.component.html',
  styleUrl: './webhook-detail.component.scss'
})
export class WebhookDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly webhookService = inject(WebhookService);
  private readonly toastService = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly webhook = signal<WebhookConfiguration | null>(null);

  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly toggling = signal(false);
  readonly deleteDialogOpen = signal(false);
  readonly deleting = signal(false);

  readonly editError = signal<string | null>(null);
  readonly editErrorDetails = signal<Array<{ field?: string; message: string }>>([]);
  readonly selectedEvents = signal<WebhookEventType[]>([]);
  readonly eventsTouched = signal(false);

  readonly eventOptions = SELECTABLE_WEBHOOK_EVENTS;

  readonly editForm: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    description: ['', [Validators.maxLength(500)]],
    url: ['', [Validators.required, httpUrlValidator, Validators.maxLength(500)]]
  });

  private currentId = '';

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id') || '';
      this.currentId = id;
      if (id) {
        this.loadWebhook(id);
      }
    });
  }

  loadWebhook(id = this.currentId): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.webhookService.getWebhookById(id).subscribe({
      next: (data) => {
        this.webhook.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        const msg = err?.error?.error?.message || err?.message;
        this.errorMessage.set(msg || 'Unable to load webhook configuration.');
        this.loading.set(false);
      }
    });
  }

  startEdit(): void {
    const wh = this.webhook();
    if (!wh) {
      return;
    }
    this.editError.set(null);
    this.editErrorDetails.set([]);
    this.eventsTouched.set(false);
    this.editForm.reset({
      name: wh.name,
      description: wh.description || '',
      url: wh.url
    });
    this.selectedEvents.set([...wh.subscribedEvents]);
    this.editing.set(true);
  }

  cancelEdit(): void {
    if (!this.saving()) {
      this.editing.set(false);
      this.editError.set(null);
      this.editErrorDetails.set([]);
    }
  }

  isEventSelected(event: WebhookEventType): boolean {
    return this.selectedEvents().includes(event);
  }

  onToggleEvent(event: WebhookEventType): void {
    this.eventsTouched.set(true);
    this.selectedEvents.update((current) =>
      current.includes(event) ? current.filter((item) => item !== event) : [...current, event]
    );
  }

  hasFieldError(fieldName: string): boolean {
    const control = this.editForm.get(fieldName);
    return Boolean(control && control.invalid && (control.touched || control.dirty));
  }

  getFieldError(fieldName: string): string {
    const control = this.editForm.get(fieldName);
    if (!control || !control.errors) {
      return '';
    }
    if (control.errors['required']) {
      return 'This field is required.';
    }
    if (control.errors['invalidHttpUrl']) {
      return 'Enter a valid HTTP or HTTPS destination URL.';
    }
    if (control.errors['minlength']) {
      return `Minimum length is ${control.errors['minlength'].requiredLength} characters.`;
    }
    if (control.errors['maxlength']) {
      return `Maximum length is ${control.errors['maxlength'].requiredLength} characters.`;
    }
    return 'Invalid value.';
  }

  saveEdit(): void {
    const wh = this.webhook();
    if (!wh) {
      return;
    }

    this.editError.set(null);
    this.editErrorDetails.set([]);
    this.eventsTouched.set(true);

    if (this.editForm.invalid || this.selectedEvents().length === 0) {
      this.editForm.markAllAsTouched();
      return;
    }

    const raw = this.editForm.value;
    this.saving.set(true);

    this.webhookService
      .updateWebhook(wh.webhookId, {
        name: String(raw.name).trim(),
        description: raw.description ? String(raw.description).trim() : '',
        url: String(raw.url).trim(),
        subscribedEvents: this.selectedEvents()
      })
      .subscribe({
        next: (updated) => {
          this.webhook.set(updated);
          this.saving.set(false);
          this.editing.set(false);
          this.toastService.success(
            'Webhook Updated',
            `Configuration ${updated.webhookId} saved successfully.`
          );
        },
        error: (err) => {
          this.saving.set(false);
          const apiErr = err?.error?.error;
          const message = apiErr?.message || err?.message || 'Unable to update webhook.';
          this.editError.set(message);
          this.editErrorDetails.set(Array.isArray(apiErr?.details) ? apiErr.details : []);
          this.toastService.error('Update Failed', message);
        }
      });
  }

  toggleActive(): void {
    const wh = this.webhook();
    if (!wh || this.toggling()) {
      return;
    }
    const nextActive = !wh.isActive;
    this.toggling.set(true);

    this.webhookService.updateWebhook(wh.webhookId, { isActive: nextActive }).subscribe({
      next: (updated) => {
        this.webhook.set(updated);
        this.toggling.set(false);
        this.toastService.success(
          nextActive ? 'Webhook Enabled' : 'Webhook Disabled',
          `${updated.webhookId} is now ${nextActive ? 'Active' : 'Inactive'}.`
        );
      },
      error: (err) => {
        this.toggling.set(false);
        const msg = err?.error?.error?.message || err?.message || 'Failed to update status.';
        this.toastService.error('Status Update Failed', msg);
      }
    });
  }

  openDeleteDialog(): void {
    this.deleteDialogOpen.set(true);
  }

  closeDeleteDialog(): void {
    if (!this.deleting()) {
      this.deleteDialogOpen.set(false);
    }
  }

  confirmDelete(): void {
    const wh = this.webhook();
    if (!wh) {
      return;
    }
    this.deleting.set(true);

    this.webhookService.deleteWebhook(wh.webhookId).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteDialogOpen.set(false);
        this.toastService.success(
          'Webhook Deleted',
          `Configuration ${wh.webhookId} has been deleted.`
        );
        this.router.navigate(['/webhooks']);
      },
      error: (err) => {
        this.deleting.set(false);
        this.deleteDialogOpen.set(false);
        const msg = err?.error?.error?.message || err?.message || 'Unable to delete webhook.';
        this.toastService.error('Delete Failed', msg);
      }
    });
  }
}
