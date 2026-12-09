import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AccessLog, BadgeOwner, Company, ServerRoom } from '../../core/models/domain.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RealtimeService } from '../../core/services/realtime.service';

@Component({
  selector: 'app-dashboard',
  imports: [DatePipe, RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly realtime = inject(RealtimeService);

  readonly badgeOwners = signal<BadgeOwner[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly rooms = signal<ServerRoom[]>([]);
  readonly recentLogs = signal<AccessLog[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  readonly totalBadges = computed(() => this.badgeOwners().length);
  readonly activeBadges = computed(
    () => this.badgeOwners().filter((b) => b.badge?.effectiveStatus === 'active').length
  );
  readonly temporaryBadges = computed(
    () => this.badgeOwners().filter((b) => b.badge?.badgeType === 'temporary').length
  );
  readonly blockedOrExpiredBadges = computed(
    () =>
      this.badgeOwners().filter((b) => {
        const st = b.badge?.effectiveStatus;
        return st === 'suspended' || st === 'revoked' || st === 'expired';
      }).length
  );
  readonly grantedScansCount = computed(
    () => this.recentLogs().filter((log) => log.granted).length
  );
  readonly deniedScansCount = computed(
    () => this.recentLogs().filter((log) => !log.granted).length
  );

  constructor() {
    // React to live WebSocket ticks without any hard page refresh.
    effect(() => {
      this.realtime.eventTick();
      untracked(() => {
        void this.loadDashboard();
      });
    });
  }

  async loadDashboard(): Promise<void> {
    this.error.set(null);
    try {
      const [badgeOwners, companies, rooms, logs] = await Promise.all([
        this.api.get<BadgeOwner[]>('/badgeowners'),
        this.api.get<Company[]>('/companies'),
        this.api.get<ServerRoom[]>('/rooms'),
        this.api.get<AccessLog[]>('/scanner/logs?limit=12')
      ]);

      this.badgeOwners.set(badgeOwners);
      this.companies.set(companies);
      this.rooms.set(rooms);
      this.recentLogs.set(logs);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Kon dashboardgegevens niet laden.');
    } finally {
      this.loading.set(false);
    }
  }
}
