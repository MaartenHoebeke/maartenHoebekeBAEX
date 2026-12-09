import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { UserRole } from '../../models/domain.models';
import { AuthService } from '../../services/auth.service';
import { RealtimeService } from '../../services/realtime.service';

interface NavItem {
  label: string;
  route: string;
  roles: UserRole[];
  icon: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    route: '/dashboard',
    roles: ['superadmin', 'noc_admin', 'security', 'client'],
    icon: 'grid'
  },
  {
    label: 'Badgeowners',
    route: '/badgeowners',
    roles: ['superadmin', 'noc_admin', 'security', 'client'],
    icon: 'badge'
  },
  {
    label: 'Clients',
    route: '/clients',
    roles: ['superadmin', 'noc_admin'],
    icon: 'users'
  },
  {
    label: 'Infrastructuur',
    route: '/infrastructure',
    roles: ['superadmin', 'noc_admin', 'security', 'client'],
    icon: 'server'
  },
  {
    label: 'Entry Scanner',
    route: '/scanner',
    roles: ['superadmin', 'noc_admin', 'security'],
    icon: 'scan'
  },
  {
    label: 'Mijn Profiel & Badge',
    route: '/profile',
    roles: ['superadmin', 'noc_admin', 'security', 'client', 'badgeowner'],
    icon: 'user'
  }
];

const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Superadmin (God Mode)',
  noc_admin: 'NOC Admin',
  security: 'Security (Read-Only)',
  client: 'Client Beheerder',
  badgeowner: 'Badgeowner'
};

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.css'
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  readonly realtime = inject(RealtimeService);

  readonly mobileMenuOpen = signal(false);

  readonly visibleNavItems = computed(() => {
    const role = this.auth.role();
    if (!role) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(role));
  });

  readonly roleLabel = computed(() => {
    const role = this.auth.role();
    return role ? ROLE_LABELS[role] : '';
  });

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((v) => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  logout(): void {
    this.realtime.disconnect();
    this.auth.logout();
  }
}
