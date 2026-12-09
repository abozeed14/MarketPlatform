import { InjectionToken, inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { UserRole } from '../data-access/models/identity.models';
import { AUTH_LOGIN_ROUTE, AuthService } from './auth.service';

/** Where a signed-in user with the wrong role is sent. Per-app, overridable. */
export const AUTH_FORBIDDEN_ROUTE = new InjectionToken<string>('AUTH_FORBIDDEN_ROUTE', {
  factory: () => '/',
});

/**
 * Navigation guard factory: requires one of `allowed` roles.
 *
 * No session → login route; valid session with the wrong role → forbidden
 * route. The API still returns 403 for a wrong-role token, which is the real
 * enforcement point (see the endpoint reference: `Admin`/`Staff` for admin).
 */
export function roleGuard(allowed: readonly UserRole[]): CanActivateFn {
  return (): boolean | UrlTree => {
    const auth = inject(AuthService);
    const router = inject(Router);

    if (!auth.isAuthenticated()) {
      return router.createUrlTree([inject(AUTH_LOGIN_ROUTE)]);
    }
    if (auth.hasAnyRole(allowed)) return true;

    return router.createUrlTree([inject(AUTH_FORBIDDEN_ROUTE)]);
  };
}
