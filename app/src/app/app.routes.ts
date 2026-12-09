import { Routes } from '@angular/router';
import { Shell } from './components/shell/shell';
import { authGuard } from './guards/auth-guard';
import { roleGuard } from './guards/role-guard';
import { Badgeowners } from './pages/badgeowners/badgeowners';
import { Clients } from './pages/clients/clients';
import { Dashboard } from './pages/dashboard/dashboard';
import { Infrastructure } from './pages/infrastructure/infrastructure';
import { Login } from './pages/login/login';
import { Profile } from './pages/profile/profile';
import { Scanner } from './pages/scanner/scanner';

export const routes: Routes = [
  { path: 'login', component: Login },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      {
        path: 'dashboard',
        component: Dashboard,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security', 'client'])]
      },
      {
        path: 'badgeowners',
        component: Badgeowners,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security', 'client'])]
      },
      {
        path: 'clients',
        component: Clients,
        canActivate: [roleGuard(['superadmin', 'noc_admin'])]
      },
      {
        path: 'infrastructure',
        component: Infrastructure,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security', 'client'])]
      },
      {
        path: 'scanner',
        component: Scanner,
        canActivate: [roleGuard(['superadmin', 'noc_admin', 'security'])]
      },
      {
        path: 'profile',
        component: Profile
      },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' }
    ]
  },
  { path: '**', redirectTo: 'login' }
];
