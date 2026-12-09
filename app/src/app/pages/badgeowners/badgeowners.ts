import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BadgeStatus, BadgeType } from '../../models/badge';
import { BadgeOwner } from '../../models/badge-owner';
import { Company } from '../../models/company';
import { ServerRoom } from '../../models/server-room';
import { Api } from '../../services/api';
import { Auth } from '../../services/auth';
import { Realtime } from '../../services/realtime';

interface BadgeOwnerForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  companyId: string;
  badgeType: BadgeType;
  status: BadgeStatus;
  validFrom: string;
  validUntil: string;
  notes: string;
  roomIds: string[];
}

interface BadgeOwnerFilters {
  search: string;
  status: string;
  type: string;
  company: string;
}

const EMPTY_FORM: BadgeOwnerForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  password: '',
  companyId: '',
  badgeType: 'permanent',
  status: 'active',
  validFrom: '',
  validUntil: '',
  notes: '',
  roomIds: []
};

@Component({
  selector: 'app-badgeowners',
  imports: [DatePipe, FormsModule],
  templateUrl: './badgeowners.html',
  styleUrl: './badgeowners.css'
})
export class Badgeowners {
  private readonly api = inject(Api);
  readonly auth = inject(Auth);
  readonly realtime = inject(Realtime);

  readonly badgeOwners = signal<BadgeOwner[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly allRooms = signal<ServerRoom[]>([]);
  readonly loading = signal<boolean>(true);
  readonly pageError = signal<string | null>(null);

  readonly filters = signal<BadgeOwnerFilters>({ search: '', status: '', type: '', company: '' });

  readonly canManage = computed(() => {
    const role = this.auth.role();
    return role === 'superadmin' || role === 'noc_admin' || role === 'client';
  });
  readonly isClient = computed(() => this.auth.role() === 'client');

  readonly inspectedOwner = signal<BadgeOwner | null>(null);

  readonly modalOpen = signal<boolean>(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal<boolean>(false);
  readonly modalError = signal<string | null>(null);
  readonly form = signal<BadgeOwnerForm>(EMPTY_FORM);

  readonly filteredBadgeOwners = computed(() => {
    const { search, status, type, company } = this.filters();
    const q = search.trim().toLowerCase();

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
    const cid = this.form().companyId;
    return cid ? this.allRooms().filter((r) => r.companyId === cid) : [];
  });

  constructor() {
    this.realtime.watch(['badgeowners', 'companies', 'infrastructure'], () => {
      void this.loadData();
    });
  }

  patchFilters(patch: Partial<BadgeOwnerFilters>): void {
    this.filters.update((f) => ({ ...f, ...patch }));
  }

  patchForm(patch: Partial<BadgeOwnerForm>): void {
    this.form.update((f) => ({ ...f, ...patch }));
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
    const defaultCompanyId = this.isClient()
      ? (this.auth.currentUser()?.companyId ?? '')
      : (this.companies()[0]?.id ?? '');

    this.form.set({
      ...EMPTY_FORM,
      companyId: defaultCompanyId,
      validFrom: this.toDatetimeLocal(new Date().toISOString()),
      validUntil: this.toDatetimeLocal(new Date(Date.now() + 14 * 86400000).toISOString())
    });
    this.modalOpen.set(true);
  }

  openEditModal(owner: BadgeOwner): void {
    this.editingId.set(owner.id);
    this.modalError.set(null);
    this.form.set({
      firstName: owner.firstName,
      lastName: owner.lastName,
      email: owner.email,
      phone: owner.phone || '',
      password: '',
      companyId: owner.companyId,
      badgeType: owner.badge?.badgeType ?? 'permanent',
      status: owner.badge?.status ?? 'active',
      validFrom: owner.badge?.validFrom ? this.toDatetimeLocal(owner.badge.validFrom) : '',
      validUntil: owner.badge?.validUntil ? this.toDatetimeLocal(owner.badge.validUntil) : '',
      notes: owner.badge?.notes ?? '',
      roomIds: [...owner.roomIds]
    });
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
    this.modalError.set(null);
  }

  onCompanyChange(companyId: string): void {
    this.patchForm({ companyId, roomIds: [] });
  }

  toggleRoomSelection(roomId: string): void {
    this.form.update((f) => ({
      ...f,
      roomIds: f.roomIds.includes(roomId)
        ? f.roomIds.filter((id) => id !== roomId)
        : [...f.roomIds, roomId]
    }));
  }

  async saveBadgeOwner(): Promise<void> {
    this.modalError.set(null);
    this.saving.set(true);

    try {
      const f = this.form();
      const payload: Record<string, unknown> = {
        firstName: f.firstName,
        lastName: f.lastName,
        email: f.email,
        phone: f.phone,
        companyId: f.companyId,
        badgeType: f.badgeType,
        status: f.status,
        notes: f.notes,
        roomIds: f.roomIds,
        validFrom: f.validFrom ? new Date(f.validFrom).toISOString() : undefined,
        validUntil:
          f.badgeType === 'temporary' && f.validUntil
            ? new Date(f.validUntil).toISOString()
            : null
      };

      if (f.password.trim()) {
        payload['password'] = f.password.trim();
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
