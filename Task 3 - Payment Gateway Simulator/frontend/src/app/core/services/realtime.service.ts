import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface RealtimeUpdateEvent {
  scope: 'payment' | 'webhook' | 'webhookLog';
  action: string;
  id?: string;
  eventId?: string;
  webhookId?: string;
  timestamp: string;
}

@Injectable({
  providedIn: 'root'
})
export class RealtimeService implements OnDestroy {
  private readonly ngZone = inject(NgZone);
  private eventSource: EventSource | null = null;
  private readonly updatesSubject = new Subject<RealtimeUpdateEvent>();

  readonly connected = signal(false);
  readonly events$: Observable<RealtimeUpdateEvent> = this.updatesSubject.asObservable();

  constructor() {
    this.connect();
  }

  private connect(): void {
    if (typeof EventSource === 'undefined' || this.eventSource) {
      return;
    }

    const source = new EventSource(`${environment.apiBaseUrl}/events/stream`);
    this.eventSource = source;

    source.addEventListener('connected', () => {
      this.ngZone.run(() => this.connected.set(true));
    });

    source.addEventListener('paysim.updated', (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as RealtimeUpdateEvent;
        this.ngZone.run(() => {
          this.connected.set(true);
          this.updatesSubject.next(parsed);
        });
      } catch {
        // Ignore malformed SSE payload
      }
    });

    source.onerror = () => {
      this.ngZone.run(() => this.connected.set(false));
    };
  }

  ngOnDestroy(): void {
    this.eventSource?.close();
    this.eventSource = null;
    this.updatesSubject.complete();
  }
}
