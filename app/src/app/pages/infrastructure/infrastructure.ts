import { Component, WritableSignal, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Company } from '../../models/company';
import { Datacenter } from '../../models/datacenter';
import { SecurityLevel } from '../../models/server-room';
import { User, UserRole } from '../../models/user';
import { Api } from '../../services/api';
import { Auth } from '../../services/auth';
import { Realtime } from '../../services/realtime';

interface DcForm {
  code: string;
  name: string;
  location: string;
}

interface HallForm {
  datacenterId: string;
  name: string;
  floor: string;
}

interface RoomForm {
  hallId: string;
  companyId: string;
  name: string;
  rackCount: number;
  securityLevel: SecurityLevel;
}

interface CompanyForm {
  name: string;
  vatNumber: string;
  contactEmail: string;
}

interface StaffForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  role: UserRole;
}

@Component({
  selector: 'app-infrastructure',
  imports: [FormsModule],
  templateUrl: './infrastructure.html',
  styleUrl: './infrastructure.css'
})
export class Infrastructure {
  private readonly api = inject(Api);
  readonly auth = inject(Auth);
  readonly realtime = inject(Realtime);

  readonly isSuperadmin = computed(() => this.auth.role() === 'superadmin');
  readonly activeTab = signal<'infra' | 'companies' | 'staff'>('infra');

  readonly infrastructure = signal<Datacenter[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly users = signal<User[]>([]);
  readonly loading = signal<boolean>(true);
  readonly pageError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);

  readonly dcForm = signal<DcForm>({ code: '', name: '', location: '' });
  readonly hallForm = signal<HallForm>({ datacenterId: '', name: '', floor: '' });
  readonly roomForm = signal<RoomForm>({
    hallId: '',
    companyId: '',
    name: '',
    rackCount: 12,
    securityLevel: 'standard'
  });
  readonly companyForm = signal<CompanyForm>({ name: '', vatNumber: '', contactEmail: '' });
  readonly staffForm = signal<StaffForm>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    role: 'security'
  });

  readonly allHalls = computed(() =>
    this.infrastructure().flatMap((dc) =>
      (dc.halls ?? []).map((hall) => ({
        ...hall,
        datacenterCode: dc.code
      }))
    )
  );

  constructor() {
    this.realtime.watch(['infrastructure', 'companies', 'users'], () => {
      void this.loadData();
    });
  }

  patch<T extends object>(target: WritableSignal<T>, changes: Partial<T>): void {
    target.update((state) => ({ ...state, ...changes }));
  }

  async loadData(): Promise<void> {
    this.pageError.set(null);
    try {
      const [infra, companies, users] = await Promise.all([
        this.api.get<Datacenter[]>('/infrastructure'),
        this.api.get<Company[]>('/companies'),
        this.isSuperadmin() ? this.api.get<User[]>('/users') : Promise.resolve([] as User[])
      ]);

      this.infrastructure.set(infra);
      this.companies.set(companies);
      this.users.set(users);

      if (!this.hallForm().datacenterId && infra.length > 0) {
        this.patch(this.hallForm, { datacenterId: infra[0].id });
      }
      const halls = infra.flatMap((d) => d.halls ?? []);
      if (!this.roomForm().hallId && halls.length > 0) {
        this.patch(this.roomForm, { hallId: halls[0].id });
      }
      if (!this.roomForm().companyId && companies.length > 0) {
        this.patch(this.roomForm, { companyId: companies[0].id });
      }
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Laden van infrastructuur mislukt.');
    } finally {
      this.loading.set(false);
    }
  }

  async createDatacenter(): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.post('/datacenters', this.dcForm());
      this.dcForm.set({ code: '', name: '', location: '' });
      this.actionSuccess.set('Datacenter toegevoegd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Datacenter aanmaken mislukt.');
    }
  }

  async deleteDatacenter(id: string): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.delete(`/datacenters/${id}`);
      this.actionSuccess.set('Datacenter verwijderd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  }

  async createHall(): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.post('/halls', this.hallForm());
      this.patch(this.hallForm, { name: '', floor: '' });
      this.actionSuccess.set('Zaal toegevoegd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Zaal aanmaken mislukt.');
    }
  }

  async deleteHall(id: string): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.delete(`/halls/${id}`);
      this.actionSuccess.set('Zaal verwijderd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  }

  async createRoom(): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.post('/rooms', this.roomForm());
      this.patch(this.roomForm, { name: '' });
      this.actionSuccess.set('Serverruimte toegevoegd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Serverruimte aanmaken mislukt.');
    }
  }

  async deleteRoom(id: string): Promise<void> {
    this.clearAlerts();
    if (!window.confirm('Serverruimte en gekoppelde badgetoegang verwijderen?')) return;
    try {
      await this.api.delete(`/rooms/${id}`);
      this.actionSuccess.set('Serverruimte verwijderd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Verwijderen mislukt.');
    }
  }

  async createCompany(): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.post('/companies', this.companyForm());
      this.companyForm.set({ name: '', vatNumber: '', contactEmail: '' });
      this.actionSuccess.set('Company toegevoegd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Company aanmaken mislukt.');
    }
  }

  async deleteCompany(id: string): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.delete(`/companies/${id}`);
      this.actionSuccess.set('Company verwijderd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Company verwijderen mislukt.');
    }
  }

  async createStaff(): Promise<void> {
    this.clearAlerts();
    try {
      await this.api.post('/users', this.staffForm());
      this.staffForm.set({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        password: '',
        role: 'security'
      });
      this.actionSuccess.set('Systeemgebruiker aangemaakt.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Gebruiker aanmaken mislukt.');
    }
  }

  async deleteUser(user: User): Promise<void> {
    this.clearAlerts();
    if (!window.confirm(`Gebruiker "${user.email}" verwijderen?`)) return;
    try {
      await this.api.delete(`/users/${user.id}`);
      this.actionSuccess.set('Gebruiker verwijderd.');
      await this.loadData();
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Gebruiker verwijderen mislukt.');
    }
  }

  private clearAlerts(): void {
    this.pageError.set(null);
    this.actionSuccess.set(null);
  }
}
