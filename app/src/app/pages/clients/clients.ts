import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Company } from '../../models/company';
import { User } from '../../models/user';
import { Api } from '../../services/api';
import { Realtime } from '../../services/realtime';

interface ClientForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  companyId: string;
}

const EMPTY_FORM: ClientForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  password: '',
  companyId: ''
};

@Component({
  selector: 'app-clients',
  imports: [DatePipe, FormsModule],
  templateUrl: './clients.html'
})
export class Clients {
  private readonly api = inject(Api);
  readonly realtime = inject(Realtime);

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
  readonly form = signal<ClientForm>(EMPTY_FORM);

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
    this.realtime.watch(['clients', 'companies'], () => {
      void this.loadData();
    });
  }

  patchForm(patch: Partial<ClientForm>): void {
    this.form.update((f) => ({ ...f, ...patch }));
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
    this.form.set({ ...EMPTY_FORM, companyId: this.companies()[0]?.id ?? '' });
    this.modalOpen.set(true);
  }

  openEditModal(client: User): void {
    this.editingId.set(client.id);
    this.modalError.set(null);
    this.form.set({
      firstName: client.firstName,
      lastName: client.lastName,
      email: client.email,
      phone: client.phone || '',
      password: '',
      companyId: client.companyId ?? ''
    });
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
    this.modalError.set(null);
  }

  async saveClient(): Promise<void> {
    this.modalError.set(null);
    this.saving.set(true);

    try {
      const { firstName, lastName, email, phone, password, companyId } = this.form();
      const payload: Record<string, unknown> = { firstName, lastName, email, phone, companyId };
      if (password.trim()) {
        payload['password'] = password.trim();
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
