import { PagedQuery } from './api-response.models';

/** `POST /api/v1/identity/register` */
export interface RegisterRequest {
  phone: string;
  password: string;
  name: string;
  username?: string | null;
}

export interface RegisteredCustomerDto {
  id: number;
  phone: string;
}

/** `POST /api/v1/identity/verify-phone` */
export interface VerifyPhoneRequest {
  phone: string;
  code: string;
}

/** `POST /api/v1/identity/login` — phone (any accepted form) or username. */
export interface LoginRequest {
  login: string;
  password: string;
}

/** `POST /api/v1/identity/refresh` */
export interface RefreshTokenRequest {
  refreshToken: string;
}

/** `POST /api/v1/identity/forgot-password` */
export interface ForgotPasswordRequest {
  phone: string;
}

/** `POST /api/v1/identity/reset-password` */
export interface ResetPasswordRequest {
  phone: string;
  code: string;
  newPassword: string;
}

/** Login / refresh response. `expiresInSeconds` is 3600 (1 hour). */
export interface IdentityTokenDto {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

/** `POST /api/v1/identity/link-past-orders` */
export interface LinkedGuestOrdersDto {
  linkedCount: number;
}

export interface AddressDto {
  id: number;
  zoneId: number;
  details: string;
  label: string | null;
  isDefault: boolean;
}

export interface AddressQuery extends PagedQuery {}

export interface CreateAddressRequest {
  zoneId: number;
  details: string;
  label?: string | null;
  isDefault: boolean;
}

/** Full replacement — same fields as create. */
export type UpdateAddressRequest = CreateAddressRequest;

/** `GET /api/v1/identity/me` — the logged-in customer's own profile. */
export interface CustomerProfileDto {
  id: number;
  name: string;
  /** Stored in the API's normalized `+20…` form. */
  phone: string;
  username: string | null;
  isPhoneVerified: boolean;
  /** The caller's address flagged default, else `null`. */
  defaultAddressId: number | null;
}

/**
 * Claims carried by the access token (`sub` = user id, `role`). The token is
 * read only for `sub`/`role`; profile data comes from
 * `GET /api/v1/identity/me`.
 */
export type UserRole = 'Customer' | 'Admin' | 'Staff';

export interface TokenClaims {
  sub: number;
  role: UserRole;
  /** Seconds since epoch, when present. */
  exp?: number;
}
