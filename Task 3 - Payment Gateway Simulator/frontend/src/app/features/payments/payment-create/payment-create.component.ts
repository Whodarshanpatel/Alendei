import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import {
  FormArray,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CrmCustomerSummary, PaymentMethod } from '../../../core/models/payment.model';
import { PaymentService } from '../../../core/services/payment.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-payment-create',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './payment-create.component.html',
  styleUrl: './payment-create.component.scss'
})
export class PaymentCreateComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly paymentService = inject(PaymentService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);

  readonly submitting = signal(false);
  readonly serverError = signal<string | null>(null);
  readonly serverErrorDetails = signal<Array<{ field?: string; message: string }>>([]);

  readonly crmCustomers = signal<CrmCustomerSummary[]>([]);
  readonly crmLoading = signal(false);
  readonly crmLoadError = signal<string | null>(null);
  readonly selectedCrmId = signal<string>('');
  readonly customerVerification = signal<'idle' | 'checking' | 'verified' | 'not_found' | 'offline'>('idle');

  readonly paymentMethods: PaymentMethod[] = ['Simulated', 'UPI', 'Card', 'NetBanking', 'Wallet'];

  readonly form: FormGroup = this.fb.group({
    customerId: ['', [Validators.required, Validators.maxLength(64)]],
    customerName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    customerEmail: ['', [Validators.required, Validators.email, Validators.maxLength(160)]],
    amount: [null, [Validators.required, Validators.min(0.01)]],
    paymentMethod: ['Simulated'],
    description: ['', [Validators.maxLength(500)]],
    metadataPairs: this.fb.array([])
  });

  ngOnInit(): void {
    this.loadCrmCustomers();
  }

  loadCrmCustomers(): void {
    this.crmLoading.set(true);
    this.crmLoadError.set(null);

    this.paymentService.listCrmCustomers().subscribe({
      next: (customers) => {
        this.crmCustomers.set(customers);
        this.crmLoading.set(false);
      },
      error: () => {
        this.crmLoading.set(false);
        this.crmLoadError.set('CRM directory unreachable; you can still enter customer details manually.');
      }
    });
  }

  onSelectCrmCustomer(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const customerId = select.value;
    this.selectedCrmId.set(customerId);

    if (!customerId) {
      this.customerVerification.set('idle');
      return;
    }

    const match = this.crmCustomers().find((c) => c.customerId === customerId);
    if (match) {
      this.form.patchValue({
        customerId: match.customerId,
        customerName: match.fullName,
        customerEmail: match.email
      });
      this.form.get('customerId')?.markAsDirty();
      this.form.get('customerName')?.markAsDirty();
      this.form.get('customerEmail')?.markAsDirty();
      this.customerVerification.set('verified');
      this.serverError.set(null);
    }
  }

  onCustomerIdBlur(): void {
    const rawId = String(this.form.get('customerId')?.value || '').trim();
    if (!rawId) {
      this.selectedCrmId.set('');
      this.customerVerification.set('idle');
      return;
    }

    const localMatch = this.crmCustomers().find(
      (c) => c.customerId.toUpperCase() === rawId.toUpperCase()
    );
    if (localMatch) {
      this.selectedCrmId.set(localMatch.customerId);
      this.form.patchValue({
        customerId: localMatch.customerId,
        customerName: this.form.get('customerName')?.value || localMatch.fullName,
        customerEmail: this.form.get('customerEmail')?.value || localMatch.email
      });
      this.customerVerification.set('verified');
      return;
    }

    this.selectedCrmId.set('');
    this.customerVerification.set('checking');
    this.paymentService.verifyCrmCustomer(rawId).subscribe({
      next: (found) => {
        this.customerVerification.set('verified');
        this.form.patchValue({
          customerId: found.customerId,
          customerName: this.form.get('customerName')?.value || found.fullName,
          customerEmail: this.form.get('customerEmail')?.value || found.email
        });
      },
      error: (err) => {
        if (err?.status === 404 || err?.status === 400) {
          this.customerVerification.set('not_found');
        } else {
          this.customerVerification.set('offline');
        }
      }
    });
  }

  get metadataPairs(): FormArray<FormGroup> {
    return this.form.get('metadataPairs') as FormArray<FormGroup>;
  }

  addMetadataRow(): void {
    this.metadataPairs.push(
      this.fb.group({
        key: ['', [Validators.required, Validators.maxLength(64)]],
        value: ['', [Validators.required, Validators.maxLength(200)]]
      })
    );
  }

  removeMetadataRow(index: number): void {
    this.metadataPairs.removeAt(index);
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
    if (control.errors['email']) {
      return 'Enter a valid email address.';
    }
    if (control.errors['min']) {
      return 'Amount must be greater than 0.';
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

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.value;
    const metadata: Record<string, string> = {};
    for (const pair of raw.metadataPairs || []) {
      const k = String(pair.key || '').trim();
      const v = String(pair.value || '').trim();
      if (k) {
        metadata[k] = v;
      }
    }

    this.submitting.set(true);

    this.paymentService
      .createPayment({
        customerId: String(raw.customerId).trim(),
        customerName: String(raw.customerName).trim(),
        customerEmail: String(raw.customerEmail).trim(),
        amount: Number(raw.amount),
        currency: 'INR',
        paymentMethod: raw.paymentMethod || 'Simulated',
        description: raw.description ? String(raw.description).trim() : '',
        ...(Object.keys(metadata).length > 0 ? { metadata } : {})
      })
      .subscribe({
        next: (created) => {
          this.submitting.set(false);
          this.toastService.success(
            'Payment Created',
            `Payment ${created.paymentId} created in ${created.status} status.`
          );
          this.router.navigate(['/payments', created.paymentId]);
        },
        error: (err) => {
          this.submitting.set(false);
          const apiErr = err?.error?.error;
          const message = apiErr?.message || err?.message || 'Unable to create payment.';
          this.serverError.set(message);
          this.serverErrorDetails.set(Array.isArray(apiErr?.details) ? apiErr.details : []);
          this.toastService.error('Create Payment Failed', message);
        }
      });
  }
}
