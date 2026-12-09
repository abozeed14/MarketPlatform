import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, OperatorFunction, catchError, map, throwError } from 'rxjs';
import { ApiResponse } from '../models/api-response.models';
import { APP_ENVIRONMENT } from './app-environment';
import { ApiError, createApiError, toApiError } from './api-error';

export type ApiQueryValue = string | number | boolean | null | undefined;

export interface ApiRequestOptions {
  readonly params?: Record<string, ApiQueryValue>;
  readonly headers?: Record<string, string>;
}

function isApiResponse(value: unknown): value is ApiResponse<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { success?: unknown }).success === 'boolean'
  );
}

/**
 * Unwraps the API envelope. Handles all three observed shapes:
 * envelope with `data`, envelope without `data` (returns `undefined`), and a
 * non-envelope body (returned as-is).
 */
export function unwrapData<T>(payload: unknown): T {
  if (isApiResponse(payload)) {
    if (!payload.success) {
      throw createApiError({
        status: 200,
        kind: 'unknown',
        message: payload.message,
        errors: payload.errors ?? [],
        traceId: payload.traceId ?? null,
      });
    }
    return (payload.data ?? undefined) as T;
  }
  return payload as T;
}

/**
 * Thin typed HTTP foundation. Callers always receive the unwrapped `data`
 * payload, and always receive an `ApiError` on failure. Endpoint-specific
 * services (added in later phases) build on top of this.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject(APP_ENVIRONMENT);

  get<T>(path: string, options?: ApiRequestOptions): Observable<T> {
    return this.http.get<unknown>(this.resolveUrl(path), this.httpOptions(options)).pipe(this.unwrap<T>());
  }

  post<T>(path: string, body?: unknown, options?: ApiRequestOptions): Observable<T> {
    return this.http
      .post<unknown>(this.resolveUrl(path), body ?? null, this.httpOptions(options))
      .pipe(this.unwrap<T>());
  }

  put<T>(path: string, body?: unknown, options?: ApiRequestOptions): Observable<T> {
    return this.http
      .put<unknown>(this.resolveUrl(path), body ?? null, this.httpOptions(options))
      .pipe(this.unwrap<T>());
  }

  patch<T>(path: string, body?: unknown, options?: ApiRequestOptions): Observable<T> {
    return this.http
      .patch<unknown>(this.resolveUrl(path), body ?? null, this.httpOptions(options))
      .pipe(this.unwrap<T>());
  }

  delete<T>(path: string, options?: ApiRequestOptions): Observable<T> {
    return this.http.delete<unknown>(this.resolveUrl(path), this.httpOptions(options)).pipe(this.unwrap<T>());
  }

  /** Absolute URL for this API; the base URL comes from the app environment. */
  resolveUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const base = this.environment.apiBaseUrl.replace(/\/+$/, '');
    const suffix = path.startsWith('/') ? path : `/${path}`;
    return `${base}${suffix}`;
  }

  private httpOptions(options?: ApiRequestOptions): { params?: HttpParams; headers?: HttpHeaders } {
    const result: { params?: HttpParams; headers?: HttpHeaders } = {};
    if (options?.params) {
      let params = new HttpParams();
      for (const [key, value] of Object.entries(options.params)) {
        if (value === null || value === undefined || value === '') continue;
        params = params.set(key, String(value));
      }
      result.params = params;
    }
    if (options?.headers) {
      result.headers = new HttpHeaders(options.headers);
    }
    return result;
  }

  private unwrap<T>(): OperatorFunction<unknown, T> {
    return (source) =>
      source.pipe(
        map((payload) => unwrapData<T>(payload)),
        catchError((error: unknown) => throwError((): ApiError => toApiError(error))),
      );
  }
}
