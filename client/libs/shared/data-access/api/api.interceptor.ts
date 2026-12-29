import {
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { TokenService } from '../../auth/token.service';
import { newCorrelationId } from '../../utils/correlation-id';
import { APP_ENVIRONMENT } from './app-environment';

/**
 * Applies two cross-cutting concerns to this API's traffic only:
 *
 * 1. `X-Correlation-Id` on every request to this API.
 * 2. The access JWT — only when the caller has a session and the endpoint is
 *    not public-only. The refresh token is never used as a bearer token, and
 *    nothing is ever attached to a different origin.
 *
 * On `401` it performs one serialized refresh (shared with any other 401 in
 * flight) and retries the original request at most once. Login, refresh, and
 * logout requests are never themselves refreshed.
 */

/** Set on a request to force the interceptor to skip the bearer token. */
export const SKIP_AUTH_TOKEN = new HttpContextToken<boolean>(() => false);

/** Internal marker so a retried request is never retried again. */
const ALREADY_RETRIED = new HttpContextToken<boolean>(() => false);

/** Public identity endpoints: a bearer token is meaningless here. */
const PUBLIC_IDENTITY_POST = new Set([
  '/api/v1/identity/register',
  '/api/v1/identity/verify-phone',
  '/api/v1/identity/login',
  '/api/v1/identity/refresh',
  '/api/v1/identity/forgot-password',
  '/api/v1/identity/reset-password',
]);

/** Public order endpoints: the guest phone-only lookup never carries a token. */
const PUBLIC_ORDERS_POST = new Set(['/api/v1/orders/track-by-phone']);

/** Endpoints that must never trigger a refresh (they are the auth endpoints). */
const NEVER_REFRESH = new Set([
  '/api/v1/identity/login',
  '/api/v1/identity/refresh',
  '/api/v1/identity/logout',
]);

const PUBLIC_GET_PATHS = new Set([
  '/api/v1/catalog/categories',
  '/api/v1/catalog/products',
  '/api/v1/orders/zones',
  '/api/v1/orders/available-slots',
  '/api/health',
  '/api/v1/health',
]);

/**
 * Mirrors the `Public` markings in the endpoint reference. Public catalog
 * reads, customer zones, and phone-based order tracking do not receive the
 * token even when the visitor happens to be signed in.
 */
function isPublicOnly(method: string, path: string): boolean {
  if (method === 'POST' && PUBLIC_IDENTITY_POST.has(path)) return true;
  if (method === 'POST' && PUBLIC_ORDERS_POST.has(path)) return true;
  if (method === 'GET' && PUBLIC_GET_PATHS.has(path)) return true;
  if (method === 'GET' && /^\/api\/v1\/catalog\/products\/\d+$/.test(path)) return true;
  if (/^\/api\/v1\/orders\/MP-/.test(path)) return true; // track / cancel by number
  return false;
}

function pathOf(url: string): string {
  const withoutOrigin = url.replace(/^https?:\/\/[^/]+/i, '');
  const queryIndex = withoutOrigin.indexOf('?');
  return queryIndex === -1 ? withoutOrigin : withoutOrigin.slice(0, queryIndex);
}

/** True when the URL targets this app's API (and not another origin). */
function isApiRequest(url: string, baseUrl: string): boolean {
  const base = (baseUrl ?? '').replace(/\/+$/, '');
  if (base) return url.startsWith(base);
  // Empty base (production placeholder) resolves to same-origin root paths.
  return url.startsWith('/');
}

function withBearer(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  const environment = inject(APP_ENVIRONMENT);
  if (!isApiRequest(request.url, environment.apiBaseUrl)) {
    return next(request);
  }

  const auth = inject(AuthService);
  const tokens = inject(TokenService);

  const path = pathOf(request.url);
  const accessToken = tokens.getAccessToken();
  const shouldAttach =
    accessToken !== null &&
    !request.context.get(SKIP_AUTH_TOKEN) &&
    !isPublicOnly(request.method, path);

  let prepared = request.clone({
    setHeaders: { 'X-Correlation-Id': newCorrelationId() },
  });
  if (shouldAttach && accessToken) {
    prepared = withBearer(prepared, accessToken);
  }

  const canRefresh = shouldAttach && tokens.getRefreshToken() !== null && !NEVER_REFRESH.has(path);

  return next(prepared).pipe(
    catchError((error: unknown) => {
      const isUnauthorized = error instanceof HttpErrorResponse && error.status === 401;
      const alreadyRetried = prepared.context.get(ALREADY_RETRIED);
      if (!isUnauthorized || !canRefresh || alreadyRetried) {
        return throwError(() => error);
      }

      return auth.refreshAccessToken().pipe(
        switchMap((newToken) =>
          next(withBearer(prepared.clone({ context: prepared.context.set(ALREADY_RETRIED, true) }), newToken)),
        ),
        catchError(() => throwError(() => error)),
      );
    }),
  );
};
