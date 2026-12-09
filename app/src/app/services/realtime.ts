import { Injectable, effect, inject, signal } from '@angular/core';
import { RealtimeEvent } from '../models/realtime-event';
import { Auth } from './auth';

/**
 * Native WebSocket service using Angular Signals (zero RxJS).
 * Connects via relative /ws path (proxied through src/proxy.conf.json),
 * reconnects with exponential backoff, and increments `eventTick`
 * so active views silently re-fetch without hard refresh.
 */
@Injectable({ providedIn: 'root' })
export class Realtime {
  private readonly auth = inject(Auth);

  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelayMs = 1000;
  private manualDisconnect = false;

  readonly connected = signal<boolean>(false);
  readonly lastEvent = signal<RealtimeEvent | null>(null);
  readonly eventTick = signal<number>(0);
  readonly toastMessage = signal<string | null>(null);

  constructor() {
    effect(() => {
      const authenticated = this.auth.isAuthenticated();
      if (authenticated) {
        this.manualDisconnect = false;
        this.connect();
      } else {
        this.disconnect();
      }
    });
  }

  private connect(): void {
    const token = this.auth.getToken();
    if (!token) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.clearReconnectTimer();
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    this.socket = ws;

    ws.onopen = () => {
      this.connected.set(true);
      this.reconnectDelayMs = 1000;
    };

    ws.onmessage = (msgEvent) => {
      try {
        const parsed = JSON.parse(String(msgEvent.data)) as RealtimeEvent;
        this.lastEvent.set(parsed);

        if (parsed.topic !== 'system') {
          this.eventTick.update((tick) => tick + 1);
          this.showToast(this.formatToast(parsed));

          const me = this.auth.currentUser();
          if (
            me &&
            (parsed.meta?.['userId'] === me.id ||
              (me.role === 'badgeowner' && parsed.topic === 'infrastructure'))
          ) {
            void this.auth.refreshMe();
          }
        }
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onclose = (closeEvent) => {
      this.connected.set(false);
      this.socket = null;
      if (!this.manualDisconnect && this.auth.isAuthenticated() && closeEvent.code !== 4001) {
        this.scheduleReconnect();
      }
    };

    ws.onerror = () => {
      this.connected.set(false);
    };
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(this.reconnectDelayMs * 2, 10000);
    this.reconnectTimer = setTimeout(() => {
      if (this.auth.isAuthenticated()) {
        this.connect();
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private showToast(text: string): void {
    this.toastMessage.set(text);
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
    }, 3200);
  }

  private formatToast(event: RealtimeEvent): string {
    const labels: Record<string, string> = {
      badgeowners: 'Badgeowners live bijgewerkt',
      clients: 'Clients live bijgewerkt',
      companies: 'Companies live bijgewerkt',
      infrastructure: 'Infrastructuur live bijgewerkt',
      users: 'Gebruikers live bijgewerkt',
      scans: 'Nieuwe badge-scan geregistreerd'
    };
    return labels[event.topic] ?? 'Live update ontvangen';
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.connected.set(false);
  }
}
