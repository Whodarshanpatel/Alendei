import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CustomerPayload, CustomerStatus } from '../../../core/models/customer.model';
import { CustomerService } from '../../../core/services/customer.service';
import { NotificationService } from '../../../core/services/notification.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';

const DEFAULT_SOURCES = [
  'Website',
  'Referral',
  'LinkedIn',
  'Cold Outreach',
  'Partner',
  'Trade Show',
  'Other'
];

@Component({
  selector: 'app-customer-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, LoadingSpinnerComponent],
  templateUrl: './customer-form.component.html',
  styleUrl: './customer-form.component.scss'
})
export class CustomerFormComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly customerService = inject(CustomerService);
  private readonly notificationService = inject(NotificationService);

  readonly customerIdParam = signal<string | null>(null);
  readonly customerCode = signal<string | null>(null);
  readonly isEditMode = computed(() => this.customerIdParam() !== null);

  readonly loadingRecord = signal<boolean>(false);
  readonly submitting = signal<boolean>(false);
  readonly formError = signal<string | null>(null);
  readonly serverFieldErrors = signal<Record<string, string>>({});
  readonly sourceOptions = signal<string[]>(DEFAULT_SOURCES);

  readonly form = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(160)]],
    phone: [
      '',
      [
        Validators.required,
        Validators.minLength(7),
        Validators.maxLength(25),
        Validators.pattern(/^[+\d\s().-]+$/)
      ]
    ],
    companyName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    jobTitle: ['', [Validators.maxLength(100)]],
    address: ['', [Validators.maxLength(250)]],
    city: ['', [Validators.maxLength(100)]],
    state: ['', [Validators.maxLength(100)]],
    country: ['', [Validators.maxLength(100)]],
    status: ['Active' as CustomerStatus, [Validators.required]],
    source: ['Website', [Validators.maxLength(80)]],
    notes: ['', [Validators.maxLength(2000)]]
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.customerIdParam.set(id);
      this.loadCustomer(id);
    }
  }

  private loadCustomer(id: string): void {
    this.loadingRecord.set(true);
    this.formError.set(null);

    this.customerService.getCustomerById(id).subscribe({
      next: (res) => {
        const c = res.data;
        this.customerCode.set(c.customerId);

        if (c.source && !this.sourceOptions().includes(c.source)) {
          this.sourceOptions.update((opts) => [c.source, ...opts]);
        }

        this.form.patchValue({
          fullName: c.fullName,
          email: c.email,
          phone: c.phone,
          companyName: c.companyName,
          jobTitle: c.jobTitle ?? '',
          address: c.address ?? '',
          city: c.city ?? '',
          state: c.state ?? '',
          country: c.country ?? '',
          status: c.status,
          source: c.source || 'Website',
          notes: c.notes ?? ''
        });
        this.loadingRecord.set(false);
      },
      error: (err) => {
        this.formError.set(
          this.customerService.extractErrorMessage(err, 'Unable to load customer details.')
        );
        this.loadingRecord.set(false);
      }
    });
  }

  onSubmit(): void {
    this.formError.set(null);
    this.serverFieldErrors.set({});

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const payload: CustomerPayload = {
      fullName: raw.fullName.trim(),
      email: raw.email.trim().toLowerCase(),
      phone: raw.phone.trim(),
      companyName: raw.companyName.trim(),
      jobTitle: raw.jobTitle.trim(),
      address: raw.address.trim(),
      city: raw.city.trim(),
      state: raw.state.trim(),
      country: raw.country.trim(),
      status: raw.status,
      source: raw.source.trim() || 'Website',
      notes: raw.notes.trim()
    };

    this.submitting.set(true);

    const request$ = this.isEditMode()
      ? this.customerService.updateCustomer(this.customerIdParam()!, payload)
      : this.customerService.createCustomer(payload);

    request$.subscribe({
      next: (res) => {
        this.submitting.set(false);
        const actionLabel = this.isEditMode() ? 'updated' : 'created';
        this.notificationService.success(
          `Customer ${res.data.fullName} (${res.data.customerId}) was ${actionLabel}.`,
          this.isEditMode() ? 'Customer Updated' : 'Customer Created'
        );
        this.router.navigate(['/customers', res.data._id]);
      },
      error: (err) => {
        this.submitting.set(false);
        const message = this.customerService.extractErrorMessage(
          err,
          'Could not save customer record.'
        );
        this.formError.set(message);

        const fieldMap: Record<string, string> = {};
        for (const item of this.customerService.extractFieldErrors(err)) {
          if (item.field) {
            fieldMap[item.field] = item.message;
          }
        }
        this.serverFieldErrors.set(fieldMap);
      }
    });
  }

  hasError(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    const hasServerErr = Boolean(this.serverFieldErrors()[field]);
    return hasServerErr || (control.invalid && (control.dirty || control.touched));
  }

  getFieldError(field: keyof typeof this.form.controls, label: string): string | null {
    const serverMsg = this.serverFieldErrors()[field];
    if (serverMsg) {
      return serverMsg;
    }

    const control = this.form.controls[field];
    if (!control.invalid || (!control.dirty && !control.touched)) {
      return null;
    }

    if (control.hasError('required')) {
      return `${label} is required.`;
    }
    if (control.hasError('email')) {
      return 'Please enter a valid email address.';
    }
    if (control.hasError('minlength')) {
      const reqLen = control.getError('minlength')?.requiredLength;
      return `${label} must be at least ${reqLen} characters.`;
    }
    if (control.hasError('maxlength')) {
      const maxLen = control.getError('maxlength')?.requiredLength;
      return `${label} cannot exceed ${maxLen} characters.`;
    }
    if (control.hasError('pattern')) {
      return `${label} may only contain digits, spaces, +, -, (, ), and periods.`;
    }
    return `Invalid ${label.toLowerCase()}.`;
  }

  clearServerFieldError(field: string): void {
    if (this.serverFieldErrors()[field]) {
      this.serverFieldErrors.update((current) => {
        const copy = { ...current };
        delete copy[field];
        return copy;
      });
    }
  }
}
