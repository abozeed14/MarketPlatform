import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AUTH_LOGIN_ROUTE, AuthService } from '@shared/auth';

/**
 * Query flag the login screen reads to explain why a session was ended. Set by
 * `customerGuard` when it drops a token that is not a customer's.
 */
export const WRONG_ROLE_REASON = 'wrong-role';

/**
 * Route guard for the customer-owned area.
 *
 * The customer API (`/identity/me`, addresses, own orders) only serves a
 * `Customer` token. Because the shared login endpoint also accepts
 * `Admin`/`Staff`, such a token can end up in this app; the page would then
 * render while those calls answered `403` — the half-rendered حسابي screen.
 * This guard ends that session first and sends the user to the login screen
 * with a reason the screen turns into a clear Arabic message.
 *
 * `allowGuest` keeps the public tracking route working: an anonymous visitor is
 * let through so `/orders` can show the track-by-number form. Only a
 * signed-in non-customer token is refused.
 */
export function customerGuard(allowGuest: boolean): CanActivateFn {
  return (_route, state): boolean | UrlTree => {
    const auth = inject(AuthService);
    if (auth.role() === 'Customer') return true;

    const router = inject(Router);
    const loginRoute = inject(AUTH_LOGIN_ROUTE);

    if (auth.isAuthenticated()) {
      auth.clearSession();
      return router.createUrlTree([loginRoute], { queryParams: { reason: WRONG_ROLE_REASON } });
    }

    if (allowGuest) return true;
    return router.createUrlTree([loginRoute], { queryParams: { redirectTo: state.url } });
  };
}
