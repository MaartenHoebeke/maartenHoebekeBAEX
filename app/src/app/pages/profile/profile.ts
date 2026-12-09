import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Badge } from '../../models/badge';
import { AccessLog } from '../../models/scanner';
import { ServerRoom } from '../../models/server-room';
import { User } from '../../models/user';
import { Api } from '../../services/api';
import { Auth } from '../../services/auth';
import { Realtime } from '../../services/realtime';

interface ProfileForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
}

interface ProfileResponse {
  user: User;
  badge?: Badge | null;
  rooms?: ServerRoom[];
}

@Component({
  selector: 'app-profile',
  imports: [DatePipe, FormsModule],
  templateUrl: './profile.html',
  styleUrl: './profile.css'
})
export class Profile {
  private readonly api = inject(Api);
  readonly auth = inject(Auth);
  readonly realtime = inject(Realtime);

  readonly form = signal<ProfileForm>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: ''
  });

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
          this.form.set({
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            phone: user.phone || '',
            password: ''
          });
        });
      }
    });

    this.realtime.watch(['scans', 'badgeowners'], () => {
      if (this.auth.role() === 'badgeowner') {
        void this.loadPersonalLogs();
      }
    });
  }

  patchForm(patch: Partial<ProfileForm>): void {
    this.form.update((f) => ({ ...f, ...patch }));
  }

  async loadPersonalLogs(): Promise<void> {
    try {
      const logs = await this.api.get<AccessLog[]>('/scanner/logs?limit=15');
      this.personalLogs.set(logs);
    } catch {
      // Ignore transient errors
    }
  }

  async saveProfile(): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    this.saving.set(true);

    try {
      const { firstName, lastName, email, phone, password } = this.form();
      const payload: Record<string, unknown> = { firstName, lastName, email, phone };
      if (password.trim()) {
        payload['password'] = password.trim();
      }

      const updated = await this.api.put<ProfileResponse>('/profile', payload);
      this.auth.applyAuthPayload(updated);
      this.patchForm({ password: '' });
      this.success.set('Persoonlijke gegevens bijgewerkt.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      this.saving.set(false);
    }
  }
}
