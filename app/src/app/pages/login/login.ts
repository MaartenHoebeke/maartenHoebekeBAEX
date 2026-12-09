import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../../services/auth';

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
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login implements OnInit {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  readonly credentials = signal({ email: '', password: '' });
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly demoAccounts = DEMO_ACCOUNTS;

  async ngOnInit(): Promise<void> {
    await this.auth.initSession();
    if (this.auth.isAuthenticated()) {
      await this.router.navigateByUrl(this.auth.getDefaultRouteForRole(this.auth.role()));
    }
  }

  patchCredentials(patch: Partial<{ email: string; password: string }>): void {
    this.credentials.update((c) => ({ ...c, ...patch }));
  }

  fillDemo(account: DemoAccount): void {
    this.credentials.set({ email: account.email, password: account.password });
    this.error.set(null);
  }

  async submit(): Promise<void> {
    this.error.set(null);
    this.loading.set(true);

    try {
      const { email, password } = this.credentials();
      const user = await this.auth.login(email, password);
      await this.router.navigateByUrl(this.auth.getDefaultRouteForRole(user.role));
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Inloggen mislukt.');
    } finally {
      this.loading.set(false);
    }
  }
}
