import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  title: string;
  message: string;
  tone: ToastTone;
}

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<ToastMessage[]>([]);

  show(title: string, message: string, tone: ToastTone = 'info', durationMs = 4500): void {
    const id = this.nextId++;
    this.toasts.update((list) => [...list, { id, title, message, tone }]);

    if (durationMs > 0) {
      setTimeout(() => this.dismiss(id), durationMs);
    }
  }

  success(title: string, message: string): void {
    this.show(title, message, 'success');
  }

  error(title: string, message: string): void {
    this.show(title, message, 'error', 6000);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((item) => item.id !== id));
  }
}
