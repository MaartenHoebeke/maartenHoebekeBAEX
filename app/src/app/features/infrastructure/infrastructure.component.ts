import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  Company,
  Datacenter,
  SecurityLevel,
  User,
  UserRole
} from '../../core/models/domain.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RealtimeService } from '../../core/services/realtime.service';

@Component({
  selector: 'app-infrastructure',
  templateUrl: './infrastructure.component.html',
  styleUrl: './infrastructure.component.css'
})
export class InfrastructureComponent {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly realtime = inject(RealtimeService);

  readonly isSuperadmin = computed(() => this.auth.role() === 'superadmin');
  readonly activeTab = signal<'infra' | 'companies' | 'staff'>('infra');

  readonly infrastructure = signal<Datacenter[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly users = signal<User[]>([]);
  readonly loading = signal<boolean>(true);
  readonly pageError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);

  // Superadmin quick-add forms
  readonly dcCode = signal('');
  readonly dcName = signal('');
  readonly dcLocation = signal('');

  readonly hallDatacenterId = signal('');
  readonly hallName = signal('');
  readonly hallFloor = signal('');

  readonly roomHallId = signal('');
  readonly roomCompanyId = signal('');
  readonly roomName = signal('');
  readonly roomRackCount = signal(12);
  readonly roomSecurityLevel = signal<SecurityLevel>('standard');

  readonly compName = signal('');
  readonly compVat = signal('');
  readonly compEmail = signal('');

  readonly staffFirstName = signal('');
  readonly staffLastName = signal('');
  readonly staffEmail = signal('');
  readonly staffPhone = signal('');
  readonly staffPassword = signal('');
  readonly staffRole = signal<UserRole>('security');

  readonly allHalls = computed(() =>
    this.infrastructure().flatMap((dc) =>
      (dc.halls ?? []).map((hall) => ({
        ...hall,
        datacenterCode: dc.code
      }))
    )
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
      const requests: [Promise<Datacenter[]>, Promise<Company[]>, Promise<User[]> | null] = [
        this.api.get<Datacenter[]>('/infrastructure'),
        this.api.get<Company[]>('/companies'),
        this.isSuperadmin() ? this.api.get<User[]>('/users') : null
      ];

      const [infra, companies, users] = await Promise.all([
        requests[0],
        requests[1],
        requests[2] ?? Promise.resolve([] as User[])
      ]);

      this.infrastructure.set(infra);
      this.companies.set(companies);
      this.users.set(users);

      if (!this.hallDatacenterId() && infra.length > 0) {
        this.hallDatacenterId.set(infra[0].id);
      }
      const halls = infra.flatMap((d) => d.halls ?? []);
      if (!this.roomHallId() && halls.length > 0) {
        this.roomHallId.set(halls[0].id);
      }
      if (!this.roomCompanyId() && companies.length > 0) {
        this.roomCompanyId.set(companies[0].id);
      }
    } catch (err) {
      this.pageError.set(err instanceof Error ? err.message : 'Laden van infrastructuur mislukt.');
    } finally {
      this.loading.set(false);
    }
  }

  async createDatacenter(event: Event): Promise<void> {
    event.preventDefault();
    this.clearAlerts();
    try {
      await this.api.post('/datacenters', {
        code: this.dcCode(),
        name: this.dcName(),
        location: this.dcLocation()
      });
      this.dcCode.set('');
      this.dcName.set('');
      this.dcLocation.set('');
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

  async createHall(event: Event): Promise<void> {
    event.preventDefault();
    this.clearAlerts();
    try {
      await this.api.post('/halls', {
        datacenterId: this.hallDatacenterId(),
        name: this.hallName(),
        floor: this.hallFloor()
      });
      this.hallName.set('');
      this.hallFloor.set('');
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

  async createRoom(event: Event): Promise<void> {
    event.preventDefault();
    this.clearAlerts();
    try {
      await this.api.post('/rooms', {
        hallId: this.roomHallId(),
        companyId: this.roomCompanyId(),
        name: this.roomName(),
        rackCount: this.roomRackCount(),
        securityLevel: this.roomSecurityLevel()
      });
      this.roomName.set('');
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

  async createCompany(event: Event): Promise<void> {
    event.preventDefault();
    this.clearAlerts();
    try {
      await this.api.post('/companies', {
        name: this.compName(),
        vatNumber: this.compVat(),
        contactEmail: this.compEmail()
      });
      this.compName.set('');
      this.compVat.set('');
      this.compEmail.set('');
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

  async createStaff(event: Event): Promise<void> {
    event.preventDefault();
    this.clearAlerts();
    try {
      await this.api.post('/users', {
        firstName: this.staffFirstName(),
        lastName: this.staffLastName(),
        email: this.staffEmail(),
        phone: this.staffPhone(),
        password: this.staffPassword(),
        role: this.staffRole()
      });
      this.staffFirstName.set('');
      this.staffLastName.set('');
      this.staffEmail.set('');
      this.staffPhone.set('');
      this.staffPassword.set('');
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
