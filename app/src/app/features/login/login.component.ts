import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

interface DemoAccount {
  label: string;
  role: string;
  email: string;
  password: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  { label: 'Superadmin', role: 'God mode', email: 'superadmin@datacenter.be', password: 'SuperAdmin123!' },
  { label: 'NOC Admin', role: 'Clients & Badges', email: 'noc@datacenter.be', password: 'NocAdmin123!' },
  { label: 'Security', role: 'Read-only & Scanner', email: 'security@datacenter.be', password: 'Security123!' },
  { label: 'Client (CloudNova)', role: 'Badgeowners', email: 'client@cloudnova.be', password: 'Client123!' },
  { label: 'Badgeowner (Jan)', role: 'Eigen profiel', email: 'jan.peeters@cloudnova.be', password: 'Badge123!' }
];

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly email = signal('');
  readonly password = signal('');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly demoAccounts = DEMO_ACCOUNTS;

  async ngOnInit(): Promise<void> {
    await this.auth.initSession();
    if (this.auth.isAuthenticated()) {
      await this.router.navigateByUrl(this.auth.getDefaultRouteForRole(this.auth.role()));
    }
  }

  fillDemo(account: DemoAccount): void {
    this.email.set(account.email);
    this.password.set(account.password);
    this.error.set(null);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.loading.set(true);

    try {
      const user = await this.auth.login(this.email(), this.password());
      await this.router.navigateByUrl(this.auth.getDefaultRouteForRole(user.role));
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Inloggen mislukt.');
    } finally {
      this.loading.set(false);
    }
  }
}
