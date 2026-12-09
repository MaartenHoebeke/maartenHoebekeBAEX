import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserRole } from '../models/domain.models';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.initSession();
  if (auth.isAuthenticated()) {
    return true;
  }
  return router.createUrlTree(['/login']);
};

export function roleGuard(allowedRoles: UserRole[]): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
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
