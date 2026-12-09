import { Component, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  AccessLog,
  AuthorizedBadgesResponse,
  BadgeOwner,
  ScannerVerifyResult,
  ServerRoom
} from '../../core/models/domain.models';
import { ApiService } from '../../core/services/api.service';
import { RealtimeService } from '../../core/services/realtime.service';

@Component({
  selector: 'app-scanner',
  imports: [DatePipe],
  templateUrl: './scanner.component.html',
  styleUrl: './scanner.component.css'
})
export class ScannerComponent {
  private readonly api = inject(ApiService);
  readonly realtime = inject(RealtimeService);

  readonly rooms = signal<ServerRoom[]>([]);
  readonly badgeOwners = signal<BadgeOwner[]>([]);
  readonly logs = signal<AccessLog[]>([]);
  readonly authorizedFeed = signal<AuthorizedBadgesResponse | null>(null);

  readonly selectedRoomId = signal<string>('');
  readonly badgeCodeInput = signal<string>('');
  readonly scanning = signal<boolean>(false);
  readonly verifyResult = signal<ScannerVerifyResult | null>(null);
  readonly pageError = signal<string | null>(null);

  constructor() {
    effect(() => {
      this.realtime.eventTick();
      untracked(() => {
        void this.loadData();
      });
    });

    effect(() => {
      const roomId = this.selectedRoomId();
      this.realtime.eventTick();
      if (roomId) {
        untracked(() => {
          void this.loadRoomAuthorizedBadges(roomId);
        });
      }
    });
  }

  async loadData(): Promise<void> {
    this.pageError.set(null);
    try {
      const [rooms, owners, logs] = await Promise.all([
        this.api.get<ServerRoom[]>('/rooms'),
        this.api.get<BadgeOwner[]>('/badgeowners'),
        this.api.get<AccessLog[]>('/scanner/logs?limit=30')
      ]);

      this.rooms.set(rooms);
      this.badgeOwners.set(owners);
      this.logs.set(logs);

      if (!this.selectedRoomId() && rooms.length > 0) {
        this.selectedRoomId.set(rooms[0].id);
      }
      if (!this.badgeCodeInput() && owners.length > 0 && owners[0].badge) {
        this.badgeCodeInput.set(owners[0].badge.badgeCode);
      }
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Laden van scannerdata mislukt.');
    }
  }

  async loadRoomAuthorizedBadges(roomId: string): Promise<void> {
    try {
      const feed = await this.api.get<AuthorizedBadgesResponse>(
        `/scanner/rooms/${roomId}/authorized-badges`
      );
      this.authorizedFeed.set(feed);
    } catch {
      this.authorizedFeed.set(null);
    }
  }

  async simulateScan(event: Event): Promise<void> {
    event.preventDefault();
    this.pageError.set(null);
    this.scanning.set(true);

    try {
      const result = await this.api.post<ScannerVerifyResult>('/scanner/verify', {
        badgeCode: this.badgeCodeInput(),
        roomId: this.selectedRoomId()
      });
      this.verifyResult.set(result);
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Verificatie mislukt.');
    } finally {
      this.scanning.set(false);
    }
  }
}
