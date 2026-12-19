import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-placeholder-page',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <section class="placeholder-card">
      <div class="pill">Upcoming Module</div>
      <h2>{{ title }}</h2>
      <p>{{ description }}</p>
      <a routerLink="/dashboard" class="back-btn">Back to Dashboard Overview</a>
    </section>
  `,
  styles: [
    `
      .placeholder-card {
        background: var(--bg-surface);
        border: 1px solid var(--border-subtle);
        border-radius: var(--radius-md);
        padding: 36px 28px;
        max-width: 640px;
        box-shadow: var(--shadow-xs);
      }

      .pill {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 999px;
        background: var(--brand-primary-soft);
        color: var(--brand-primary);
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 12px;
      }

      h2 {
        margin: 0 0 8px;
        font-size: 20px;
        color: var(--text-primary);
      }

      p {
        margin: 0 0 20px;
        color: var(--text-secondary);
      }

      .back-btn {
        display: inline-flex;
        align-items: center;
        padding: 9px 16px;
        border-radius: var(--radius-sm);
        background: var(--brand-primary);
        color: #ffffff;
        font-size: 13px;
        font-weight: 600;
      }

      .back-btn:hover {
        background: var(--brand-primary-hover);
      }
    `
  ]
})
export class PlaceholderComponent {
  private readonly route = inject(ActivatedRoute);
  readonly title = (this.route.snapshot.data['title'] as string) || 'Module';
  readonly description =
    (this.route.snapshot.data['description'] as string) ||
    'This section will be implemented in an upcoming phase.';
}
