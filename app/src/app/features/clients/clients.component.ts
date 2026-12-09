import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Company, User } from '../../core/models/domain.models';
import { ApiService } from '../../core/services/api.service';
import { RealtimeService } from '../../core/services/realtime.service';

@Component({
  selector: 'app-clients',
  imports: [DatePipe],
  templateUrl: './clients.component.html',
  styleUrl: './clients.component.css'
})
export class ClientsComponent {
  private readonly api = inject(ApiService);
  readonly realtime = inject(RealtimeService);

  readonly clients = signal<User[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly loading = signal<boolean>(true);
  readonly pageError = signal<string | null>(null);

  readonly searchQuery = signal<string>('');
  readonly companyFilter = signal<string>('');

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

  readonly filteredClients = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const company = this.companyFilter();
    return this.clients().filter((client) => {
      if (company && client.companyId !== company) return false;
      if (q) {
        const hay = `${client.firstName} ${client.lastName} ${client.email} ${client.companyName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  readonly companyCounts = computed(() =>
    this.companies().map((company) => ({
      company,
      count: this.clients().filter((c) => c.companyId === company.id).length
    }))
  );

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
      const [clients, companies] = await Promise.all([
        this.api.get<User[]>('/clients'),
        this.api.get<Company[]>('/companies')
      ]);
      this.clients.set(clients);
      this.companies.set(companies);
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Laden van clients mislukt.');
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
    this.formCompanyId.set(this.companies()[0]?.id ?? '');
    this.modalOpen.set(true);
  }

  openEditModal(client: User): void {
    this.editingId.set(client.id);
    this.modalError.set(null);
    this.formFirstName.set(client.firstName);
    this.formLastName.set(client.lastName);
    this.formEmail.set(client.email);
    this.formPhone.set(client.phone || '');
    this.formPassword.set('');
    this.formCompanyId.set(client.companyId ?? '');
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
    this.modalError.set(null);
  }

  async saveClient(event: Event): Promise<void> {
    event.preventDefault();
    this.modalError.set(null);
    this.saving.set(true);

    try {
      const payload: Record<string, unknown> = {
        firstName: this.formFirstName(),
        lastName: this.formLastName(),
        email: this.formEmail(),
        phone: this.formPhone(),
        companyId: this.formCompanyId()
      };
      if (this.formPassword().trim()) {
        payload['password'] = this.formPassword().trim();
      }

      const editing = this.editingId();
      if (editing) {
        await this.api.put(`/clients/${editing}`, payload);
      } else {
        if (!payload['password']) {
          throw new Error('Wachtwoord (min. 6 tekens) is verplicht.');
        }
        await this.api.post('/clients', payload);
      }

      this.closeModal();
      await this.loadData();
    } catch (err) {
      this.modalError.set(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      this.saving.set(false);
    }
  }

  async deleteClient(client: User): Promise<void> {
    if (!window.confirm(`Client "${client.firstName} ${client.lastName}" verwijderen?`)) {
      return;
    }
    try {
      await this.api.delete(`/clients/${client.id}`);
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  }
}
