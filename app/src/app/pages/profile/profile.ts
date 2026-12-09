import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Badge } from '../../models/badge';
import { AccessLog } from '../../models/scanner';
import { ServerRoom } from '../../models/server-room';
import { User } from '../../models/user';
import { Api } from '../../services/api';
import { Auth } from '../../services/auth';
import { Realtime } from '../../services/realtime';

interface ProfileResponse {
  user: User;
  badge?: Badge | null;
  rooms?: ServerRoom[];
}

@Component({
  selector: 'app-profile',
  imports: [DatePipe],
  templateUrl: './profile.html',
  styleUrl: './profile.css'
})
export class Profile {
  private readonly api = inject(Api);
  readonly auth = inject(Auth);
  readonly realtime = inject(Realtime);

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
