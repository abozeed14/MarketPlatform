/**
 * The API response envelope.
 *
 * WARNING — the envelope is not uniform: some successful actions
 * (`verify-phone`, `logout`, `forgot-password`, `reset-password`,
 * `DELETE address`, the `PATCH .../active` endpoints) return no `data` field
 * at all, and some 400s come back outside the envelope (framework model
 * binding). `data` is therefore optional.
 */
export interface ApiResponse<T> {
  success: boolean;
  /** Customer-facing Arabic message. */
  message: string;
  data?: T | null;
  /** English error codes / messages, e.g. `["VALIDATION_ERROR: ..."]`. */
  errors?: string[] | null;
  traceId?: string | null;
}

/** `data` of every list endpoint. */
export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

/** Query names used by every list endpoint: `page` / `pageSize`. */
export interface PagedQuery {
  page?: number;
  pageSize?: number;
}
