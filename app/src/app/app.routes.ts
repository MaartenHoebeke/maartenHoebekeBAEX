import { Routes } from '@angular/router';
import { ShellComponent } from './core/components/shell/shell.component';
import { authGuard, roleGuard } from './core/guards/auth.guard';
import { BadgeownersComponent } from './features/badgeowners/badgeowners.component';
import { ClientsComponent } from './features/clients/clients.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { InfrastructureComponent } from './features/infrastructure/infrastructure.component';
import { LoginComponent } from './features/login/login.component';
import { ProfileComponent } from './features/profile/profile.component';
import { ScannerComponent } from './features/scanner/scanner.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: 'dashboard',
        component: DashboardComponent,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security', 'client'])]
      },
      {
        path: 'badgeowners',
        component: BadgeownersComponent,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security', 'client'])]
      },
      {
        path: 'clients',
        component: ClientsComponent,
        canActivate: [roleGuard(['superadmin', 'noc_admin'])]
      },
      {
        path: 'infrastructure',
        component: InfrastructureComponent,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security', 'client'])]
      },
      {
        path: 'scanner',
        component: ScannerComponent,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security'])]
      },
      {
        path: 'profile',
        component: ProfileComponent
      },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' }
    ]
  },
  { path: '**', redirectTo: 'login' }
];
