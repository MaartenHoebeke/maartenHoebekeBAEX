import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  BadgeOwner,
  BadgeStatus,
  BadgeType,
  Company,
  ServerRoom
} from '../../core/models/domain.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RealtimeService } from '../../core/services/realtime.service';

@Component({
  selector: 'app-badgeowners',
  imports: [DatePipe],
  templateUrl: './badgeowners.component.html',
  styleUrl: './badgeowners.component.css'
})
export class BadgeownersComponent {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly realtime = inject(RealtimeService);

  readonly badgeOwners = signal<BadgeOwner[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly allRooms = signal<ServerRoom[]>([]);
  readonly loading = signal<boolean>(true);
  readonly pageError = signal<string | null>(null);

  // Filter signals
  readonly searchQuery = signal<string>('');
  readonly statusFilter = signal<string>('');
  readonly typeFilter = signal<string>('');
  readonly companyFilter = signal<string>('');

  // Permissions
  readonly canManage = computed(() => {
    const role = this.auth.role();
    return role === 'superadmin' || role === 'noc_admin' || role === 'client';
  });
  readonly isClient = computed(() => this.auth.role() === 'client');

  // Detail inspection drawer/modal (especially useful for Security read-only)
  readonly inspectedOwner = signal<BadgeOwner | null>(null);

  // Create / Edit modal state
  readonly modalOpen = signal<boolean>(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal<boolean>(false);
  readonly modalError = signal<string | null>(null);

  readonly formFirstName = signal<string>('');
  readonly formLastName = signal<string>('');
  readonly formEmail = signal<string>('');
  readonly formPhone = signal<string>('');
  readonly formPassword = signal<string>('');
  readonly formCompanyId = signal<string>('');
  readonly formBadgeType = signal<BadgeType>('permanent');
  readonly formStatus = signal<BadgeStatus>('active');
  readonly formValidFrom = signal<string>('');
  readonly formValidUntil = signal<string>('');
  readonly formNotes = signal<string>('');
  readonly formRoomIds = signal<string[]>([]);

  readonly filteredBadgeOwners = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();
    const type = this.typeFilter();
    const company = this.companyFilter();

    return this.badgeOwners().filter((owner) => {
      if (company && owner.companyId !== company) return false;
      if (status && owner.badge?.effectiveStatus !== status) return false;
      if (type && owner.badge?.badgeType !== type) return false;
      if (q) {
        const hay = [
          owner.fullName,
          owner.email,
          owner.badge?.badgeCode ?? '',
          owner.companyName ?? ''
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  // Rooms scoped strictly to the selected company in the create/edit modal
  readonly availableCompanyRooms = computed(() => {
    const cid = this.formCompanyId();
    if (!cid) return [];
    return this.allRooms().filter((r) => r.companyId === cid);
  });

  constructor() {
    effect(() => {
      this.realtime.eventTick();
      untracked(() => {
        void this.loadData();
      });
    });
  }

  async loadData(): Promise<void> {
    this.pageError.set(null);
    try {
      const [owners, companies, rooms] = await Promise.all([
        this.api.get<BadgeOwner[]>('/badgeowners'),
        this.api.get<Company[]>('/companies'),
        this.api.get<ServerRoom[]>('/rooms')
      ]);
      this.badgeOwners.set(owners);
      this.companies.set(companies);
      this.allRooms.set(rooms);

      // Keep inspection modal fresh on live updates
      const currentInspected = this.inspectedOwner();
      if (currentInspected) {
        const refreshed = owners.find((o) => o.id === currentInspected.id) ?? null;
        this.inspectedOwner.set(refreshed);
      }
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Laden van badgeowners mislukt.');
    } finally {
      this.loading.set(false);
    }
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.modalError.set(null);
    this.formFirstName.set('');
    this.formLastName.set('');
    this.formEmail.set('');
    this.formPhone.set('');
    this.formPassword.set('');

    const defaultCompanyId = this.isClient()
      ? (this.auth.currentUser()?.companyId ?? '')
      : (this.companies()[0]?.id ?? '');
    this.formCompanyId.set(defaultCompanyId);

    this.formBadgeType.set('permanent');
    this.formStatus.set('active');
    const nowLocal = this.toDatetimeLocal(new Date().toISOString());
    const twoWeeksLater = this.toDatetimeLocal(
      new Date(Date.now() + 14 * 86400000).toISOString()
    );
    this.formValidFrom.set(nowLocal);
    this.formValidUntil.set(twoWeeksLater);
    this.formNotes.set('');
    this.formRoomIds.set([]);
    this.modalOpen.set(true);
  }

  openEditModal(owner: BadgeOwner): void {
    this.editingId.set(owner.id);
    this.modalError.set(null);
    this.formFirstName.set(owner.firstName);
    this.formLastName.set(owner.lastName);
    this.formEmail.set(owner.email);
    this.formPhone.set(owner.phone || '');
    this.formPassword.set('');
    this.formCompanyId.set(owner.companyId);
    this.formBadgeType.set(owner.badge?.badgeType ?? 'permanent');
    this.formStatus.set(owner.badge?.status ?? 'active');
    this.formValidFrom.set(
      owner.badge?.validFrom ? this.toDatetimeLocal(owner.badge.validFrom) : ''
    );
    this.formValidUntil.set(
      owner.badge?.validUntil ? this.toDatetimeLocal(owner.badge.validUntil) : ''
    );
    this.formNotes.set(owner.badge?.notes ?? '');
    this.formRoomIds.set([...owner.roomIds]);
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
    this.modalError.set(null);
  }

  onCompanyChange(companyId: string): void {
    this.formCompanyId.set(companyId);
    // Reset selected rooms when company changes to prevent cross-tenant assignment
    this.formRoomIds.set([]);
  }

  toggleRoomSelection(roomId: string): void {
    this.formRoomIds.update((ids) =>
      ids.includes(roomId) ? ids.filter((id) => id !== roomId) : [...ids, roomId]
    );
  }

  async saveBadgeOwner(event: Event): Promise<void> {
    event.preventDefault();
    this.modalError.set(null);
    this.saving.set(true);

    try {
      const payload: Record<string, unknown> = {
        firstName: this.formFirstName(),
        lastName: this.formLastName(),
        email: this.formEmail(),
        phone: this.formPhone(),
        companyId: this.formCompanyId(),
        badgeType: this.formBadgeType(),
        status: this.formStatus(),
        notes: this.formNotes(),
        roomIds: this.formRoomIds(),
        validFrom: this.formValidFrom() ? new Date(this.formValidFrom()).toISOString() : undefined,
        validUntil:
          this.formBadgeType() === 'temporary' && this.formValidUntil()
            ? new Date(this.formValidUntil()).toISOString()
            : null
      };

      if (this.formPassword().trim()) {
        payload['password'] = this.formPassword().trim();
      }

      const editing = this.editingId();
      if (editing) {
        await this.api.put(`/badgeowners/${editing}`, payload);
      } else {
        if (!payload['password']) {
          throw new Error('Wachtwoord (min. 6 tekens) is verplicht bij aanmaak.');
        }
        await this.api.post('/badgeowners', payload);
      }

      this.closeModal();
      await this.loadData();
    } catch (err) {
      this.modalError.set(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      this.saving.set(false);
    }
  }

  async toggleQuickStatus(owner: BadgeOwner): Promise<void> {
    if (!owner.badge) return;
    const nextStatus: BadgeStatus = owner.badge.status === 'active' ? 'suspended' : 'active';
    try {
      await this.api.patch(`/badgeowners/${owner.id}/status`, { status: nextStatus });
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Status wijzigen mislukt.');
    }
  }

  async deleteBadgeOwner(owner: BadgeOwner): Promise<void> {
    if (!window.confirm(`Badgeowner "${owner.fullName}" en bijhorende badge verwijderen?`)) {
      return;
    }
    try {
      await this.api.delete(`/badgeowners/${owner.id}`);
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  }

  formatStatusLabel(status: string | undefined): string {
    const map: Record<string, string> = {
      active: 'Actief',
      suspended: 'Geschorst',
      revoked: 'Ingetrokken',
      expired: 'Verlopen',
      not_yet_valid: 'Nog niet geldig'
    };
    return status ? (map[status] ?? status) : 'Onbekend';
  }

  private toDatetimeLocal(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}
