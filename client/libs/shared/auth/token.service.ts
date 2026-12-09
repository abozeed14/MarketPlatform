import { Injectable, computed, signal } from '@angular/core';
import { TokenClaims, UserRole } from '../data-access/models/identity.models';

/**
 * The only place that reads or writes the session tokens.
 *
 * Never log the values it holds. The access token lives one hour and the
 * refresh token thirty days (rotating); nothing here parses business data from
 * the token — only `sub` and `role`, which are documented claims.
 */

const ACCESS_TOKEN_KEY = 'mp.access_token';
const REFRESH_TOKEN_KEY = 'mp.refresh_token';

/** Clock skew tolerance before treating the access token as expired. */
const EXPIRY_SKEW_SECONDS = 30;

function decodeBase64Url(value: string): string | null {
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return atob(padded);
  } catch {
    return null;
  }
}

/** Reads the documented claims from a JWT payload; returns null if unusable. */
export function decodeTokenClaims(token: string | null): TokenClaims | null {
  if (!token) return null;
  const segment = token.split('.')[1];
  if (!segment) return null;
  const json = decodeBase64Url(segment);
  if (!json) return null;

  try {
    const payload = JSON.parse(json) as Record<string, unknown>;
    const sub = typeof payload['sub'] === 'number' ? payload['sub'] : Number(payload['sub']);
    const role = payload['role'];
    if (!Number.isFinite(sub) || typeof role !== 'string') return null;

    const claims: TokenClaims = { sub, role: role as UserRole };
    if (typeof payload['exp'] === 'number') claims.exp = payload['exp'];
    return claims;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class TokenService {
  private readonly accessToken = signal<string | null>(readStored(ACCESS_TOKEN_KEY));
  private readonly refreshToken = signal<string | null>(readStored(REFRESH_TOKEN_KEY));

  /** Decoded access-token claims, or null when there is no parseable token. */
  readonly claims = computed<TokenClaims | null>(() => decodeTokenClaims(this.accessToken()));

  readonly hasSession = computed(() => this.accessToken() !== null);

  readonly role = computed<UserRole | null>(() => this.claims()?.role ?? null);

  readonly userId = computed<number | null>(() => this.claims()?.sub ?? null);

  getAccessToken(): string | null {
    return this.accessToken();
  }

  getRefreshToken(): string | null {
    return this.refreshToken();
  }

  setTokens(accessToken: string, refreshToken: string): void {
    this.accessToken.set(accessToken);
    this.refreshToken.set(refreshToken);
    writeStored(ACCESS_TOKEN_KEY, accessToken);
    writeStored(REFRESH_TOKEN_KEY, refreshToken);
  }

  clear(): void {
    this.accessToken.set(null);
    this.refreshToken.set(null);
    removeStored(ACCESS_TOKEN_KEY);
    removeStored(REFRESH_TOKEN_KEY);
  }

  /** True when the access token is missing, malformed, or about to expire. */
  isAccessTokenExpired(): boolean {
    const token = this.accessToken();
    if (!token) return true;
    const claims = decodeTokenClaims(token);
    if (!claims?.exp) return false;
    const nowSeconds = Date.now() / 1000;
    return claims.exp - EXPIRY_SKEW_SECONDS <= nowSeconds;
  }

  hasAnyRole(roles: readonly UserRole[]): boolean {
    const role = this.role();
    return role !== null && roles.includes(role);
  }
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Storage can throw in private modes / embedded webviews.
    return null;
  }
}

function readStored(key: string): string | null {
  return storage()?.getItem(key) ?? null;
}

function writeStored(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    // Ignore quota/availability failures; the in-memory signal still updates.
  }
}

function removeStored(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // Ignore.
  }
}
