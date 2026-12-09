import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AccessLog, Badge, ServerRoom, User } from '../../core/models/domain.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RealtimeService } from '../../core/services/realtime.service';

interface ProfileResponse {
  user: User;
  badge?: Badge | null;
  rooms?: ServerRoom[];
}

@Component({
  selector: 'app-profile',
  imports: [DatePipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css'
})
export class ProfileComponent {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly realtime = inject(RealtimeService);

  readonly firstName = signal('');
  readonly lastName = signal('');
  readonly email = signal('');
  readonly phone = signal('');
  readonly password = signal('');

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly personalLogs = signal<AccessLog[]>([]);

  readonly isBadgeOwner = computed(() => this.auth.role() === 'badgeowner');

  constructor() {
    // Keep form fields seeded from currentUser
    effect(() => {
      const user = this.auth.currentUser();
      if (user) {
        untracked(() => {
          this.firstName.set(user.firstName);
          this.lastName.set(user.lastName);
          this.email.set(user.email);
          this.phone.set(user.phone || '');
        });
      }
    });

    // Load personal scan history for badgeowners and refresh on live WebSocket ticks
    effect(() => {
      this.realtime.eventTick();
      const role = this.auth.role();
      if (role === 'badgeowner') {
        untracked(() => {
          void this.loadPersonalLogs();
        });
      }
    });
  }

  async loadPersonalLogs(): Promise<void> {
    try {
      const logs = await this.api.get<AccessLog[]>('/scanner/logs?limit=15');
      this.personalLogs.set(logs);
    } catch {
      // Ignore transient errors
    }
  }

  async saveProfile(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.success.set(null);
    this.saving.set(true);

    try {
      const payload: Record<string, unknown> = {
        firstName: this.firstName(),
        lastName: this.lastName(),
        email: this.email(),
        phone: this.phone()
      };
      if (this.password().trim()) {
        payload['password'] = this.password().trim();
      }

      const updated = await this.api.put<ProfileResponse>('/profile', payload);
      this.auth.applyAuthPayload(updated);
      this.password.set('');
      this.success.set('Persoonlijke gegevens bijgewerkt.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      this.saving.set(false);
    }
  }
}
