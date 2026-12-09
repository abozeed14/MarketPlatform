import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AUTH_LOGIN_ROUTE, AuthService } from './auth.service';

/**
 * Navigation guard: requires any signed-in session.
 *
 * Guards are a UX boundary only — the API is the security boundary. This sends
 * anonymous visitors to the app's login route and remembers where they were.
 */
export const authGuard: CanActivateFn = (_route, state): boolean | UrlTree => {
  const auth = inject(AuthService);
  if (auth.isAuthenticated()) return true;

  const router = inject(Router);
  const loginRoute = inject(AUTH_LOGIN_ROUTE);
  return router.createUrlTree([loginRoute], { queryParams: { redirectTo: state.url } });
};
