import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserRole } from '../models/user';
import { Auth } from '../services/auth';

export function roleGuard(allowedRoles: UserRole[]): CanActivateFn {
  return async () => {
    const auth = inject(Auth);
    const router = inject(Router);

    await auth.initSession();
    const role = auth.role();
    if (!role) {
      return router.createUrlTree(['/login']);
    }
    if (allowedRoles.includes(role)) {
      return true;
    }
    return router.createUrlTree([auth.getDefaultRouteForRole(role)]);
  };
}
