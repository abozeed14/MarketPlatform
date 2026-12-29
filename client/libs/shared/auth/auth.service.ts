import { InjectionToken, Injectable, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, switchMap, throwError } from 'rxjs';
import { ApiService } from '../data-access/api/api.service';
import {
  CheckPhoneResponse,
  IdentityTokenDto,
  LoginRequest,
  RegisterRequest,
  UserRole,
} from '../data-access/models/identity.models';
import { TokenService } from './token.service';

/**
 * Where each app sends the user after the session is lost. Both apps provide
 * their own login route; the default keeps the shared service app-agnostic.
 */
export const AUTH_LOGIN_ROUTE = new InjectionToken<string>('AUTH_LOGIN_ROUTE', {
  factory: () => '/login',
});

const IDENTITY_BASE = '/api/v1/identity';

/**
 * Session helpers shared by both apps.
 *
 * It owns login/logout and the single-flight refresh used by the interceptor.
 * Authorization decisions (what a role may do) remain on the API; the guards in
 * this library only shape navigation.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly tokens = inject(TokenService);
  private readonly router = inject(Router);
  private readonly loginRoute = inject(AUTH_LOGIN_ROUTE);

  private refreshInFlight: Observable<string> | null = null;

  readonly isAuthenticated = computed(() => this.tokens.hasSession());
  readonly role = computed<UserRole | null>(() => this.tokens.role());
  readonly userId = computed<number | null>(() => this.tokens.userId());
  readonly claims = computed(() => this.tokens.claims());

  hasAnyRole(roles: readonly UserRole[]): boolean {
    return this.tokens.hasAnyRole(roles);
  }

  /** Logs in and stores the returned token pair. */
  login(request: LoginRequest): Observable<IdentityTokenDto> {
    return this.api
      .post<IdentityTokenDto>(`${IDENTITY_BASE}/login`, request)
      .pipe(map((tokens) => this.persist(tokens)));
  }

  /**
   * Phone-first step 1: does a registered (non-guest) account exist for this
   * phone? Anonymous and rate-limited server-side.
   */
  checkPhone(phone: string): Observable<CheckPhoneResponse> {
    return this.api.post<CheckPhoneResponse>(`${IDENTITY_BASE}/check-phone`, { phone });
  }

  /**
   * Phone-first step 2b: registers a new phone and logs in immediately — the
   * API returns the token pair in the same 201 response (no verify step).
   */
  register(request: RegisterRequest): Observable<IdentityTokenDto> {
    return this.api
      .post<IdentityTokenDto>(`${IDENTITY_BASE}/register`, request)
      .pipe(map((tokens) => this.persist(tokens)));
  }

  /**
   * Serialized refresh: concurrent 401s share one refresh call so a rotating
   * refresh token is never reused. On failure the session is cleared and the
   * user is sent to the login route.
   */
  refreshAccessToken(): Observable<string> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const refreshToken = this.tokens.getRefreshToken();
    if (!refreshToken) {
      this.expireSession();
      return throwError(() => new Error('No refresh token available.'));
    }

    this.refreshInFlight = this.api
      .post<IdentityTokenDto>(`${IDENTITY_BASE}/refresh`, { refreshToken })
      .pipe(
        map((tokens) => this.persist(tokens).accessToken),
        catchError((error: unknown) => {
          this.expireSession();
          return throwError(() => error);
        }),
        finalize(() => {
          this.refreshInFlight = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

    return this.refreshInFlight;
  }

  /**
   * Logs out: revokes refresh tokens on the API, then always clears locally so
   * the user is signed out even if the call fails.
   */
  logout(): Observable<void> {
    if (!this.tokens.hasSession()) {
      this.tokens.clear();
      return of(undefined);
    }
    return this.api.post<unknown>(`${IDENTITY_BASE}/logout`).pipe(
      catchError(() => of(undefined)),
      switchMap(() => {
        this.tokens.clear();
        return of(undefined);
      }),
    );
  }

  /** Clears the session without calling the API (used on refresh failure). */
  clearSession(): void {
    this.tokens.clear();
  }

  private persist(tokens: IdentityTokenDto): IdentityTokenDto {
    this.tokens.setTokens(tokens.accessToken, tokens.refreshToken);
    return tokens;
  }

  private expireSession(): void {
    this.tokens.clear();
    void this.router.navigateByUrl(this.loginRoute);
  }
}
