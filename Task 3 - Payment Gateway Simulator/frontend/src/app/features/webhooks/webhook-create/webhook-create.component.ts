import { CommonModule } from '@angular/common';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  SELECTABLE_WEBHOOK_EVENTS,
  WebhookConfiguration,
  WebhookEventType
} from '../../../core/models/webhook.model';
import { ToastService } from '../../../core/services/toast.service';
import { WebhookService } from '../../../core/services/webhook.service';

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
  selector: 'app-webhook-create',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './webhook-create.component.html',
  styleUrl: './webhook-create.component.scss'
})
export class WebhookCreateComponent implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly webhookService = inject(WebhookService);
  private readonly toastService = inject(ToastService);

  readonly eventOptions = SELECTABLE_WEBHOOK_EVENTS;
  readonly submitting = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly serverErrorDetails = signal<Array<{ field?: string; message: string }>>([]);
  readonly createdWebhook = signal<WebhookConfiguration | null>(null);
  readonly selectedEvents = signal<WebhookEventType[]>(['payment.success']);
  readonly eventsTouched = signal(false);
  readonly secretCopied = signal(false);
  readonly secretVisible = signal(false);

  readonly form: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    description: ['', [Validators.maxLength(500)]],
    url: ['', [Validators.required, httpUrlValidator, Validators.maxLength(500)]],
    isActive: [true]
  });

  ngOnDestroy(): void {
    // Clear in-memory secret when navigating away; never persist in browser storage.
    this.createdWebhook.set(null);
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
    const control = this.form.get(fieldName);
    return Boolean(control && control.invalid && (control.touched || control.dirty));
  }

  getFieldError(fieldName: string): string {
    const control = this.form.get(fieldName);
    if (!control || !control.errors) {
      return '';
    }
    if (control.errors['required']) {
      return 'This field is required.';
    }
    if (control.errors['invalidHttpUrl']) {
      return 'Enter a valid HTTP or HTTPS destination URL (e.g. https://example.com/webhooks).';
    }
    if (control.errors['minlength']) {
      return `Minimum length is ${control.errors['minlength'].requiredLength} characters.`;
    }
    if (control.errors['maxlength']) {
      return `Maximum length is ${control.errors['maxlength'].requiredLength} characters.`;
    }
    return 'Invalid value.';
  }

  onSubmit(): void {
    this.serverError.set(null);
    this.serverErrorDetails.set([]);
    this.eventsTouched.set(true);

    if (this.form.invalid || this.selectedEvents().length === 0) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.value;
    this.submitting.set(true);

    this.webhookService
      .createWebhook({
        name: String(raw.name).trim(),
        description: raw.description ? String(raw.description).trim() : '',
        url: String(raw.url).trim(),
        subscribedEvents: this.selectedEvents(),
        isActive: Boolean(raw.isActive)
      })
      .subscribe({
        next: (created) => {
          this.submitting.set(false);
          this.createdWebhook.set(created);
          this.secretCopied.set(false);
          this.secretVisible.set(false);
          this.toastService.success(
            'Webhook Registered',
            `Webhook ${created.webhookId} created successfully.`
          );
        },
        error: (err) => {
          this.submitting.set(false);
          const apiErr = err?.error?.error;
          const message = apiErr?.message || err?.message || 'Unable to register webhook.';
          this.serverError.set(message);
          this.serverErrorDetails.set(Array.isArray(apiErr?.details) ? apiErr.details : []);
          this.toastService.error('Registration Failed', message);
        }
      });
  }

  async copySecret(): Promise<void> {
    const secret = this.createdWebhook()?.signingSecret;
    if (!secret) {
      return;
    }
    try {
      await navigator.clipboard.writeText(secret);
      this.secretCopied.set(true);
      this.toastService.success('Secret Copied', 'Signing secret copied to your clipboard.');
    } catch {
      this.secretVisible.set(true);
      this.toastService.error(
        'Clipboard Unavailable',
        'Please reveal and copy the signing secret manually.'
      );
    }
  }

  toggleSecretVisibility(): void {
    this.secretVisible.update((v) => !v);
  }
}
