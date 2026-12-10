import { HttpErrorResponse } from '@angular/common/http';

/** Normalized failure shape every HTTP call rejects with. */
export type ApiErrorKind =
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'server'
  | 'network'
  | 'unknown';

export interface ApiError {
  readonly kind: ApiErrorKind;
  /** HTTP status, or 0 for a transport/network failure. */
  readonly status: number;
  /** Server message when present (usually Arabic). */
  readonly message: string;
  /** Validation/business errors, still carrying their English code prefix. */
  readonly errors: readonly string[];
  readonly traceId: string | null;
}

const ERROR_CODE_PREFIX = /^[A-Z][A-Z0-9_]*:\s*/;
const ARABIC_TEXT = /[\u0600-\u06FF]/;

/** Drop a leading `CODE:` prefix so only the human message remains. */
export function stripErrorCode(value: string): string {
  return value.replace(ERROR_CODE_PREFIX, '').trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isApiError(value: unknown): value is ApiError {
  return (
    isRecord(value) &&
    typeof value['kind'] === 'string' &&
    typeof value['status'] === 'number' &&
    typeof value['message'] === 'string'
  );
}

function kindForStatus(status: number): ApiErrorKind {
  if (status === 0) return 'network';
  if (status === 400 || status === 422) return 'validation';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 409) return 'conflict';
  if (status >= 500) return 'server';
  return 'unknown';
}

function collectErrors(body: Record<string, unknown>): string[] {
  const raw = body['errors'];
  if (Array.isArray(raw)) {
    return raw.filter((entry): entry is string => typeof entry === 'string');
  }
  // ProblemDetails-style body: { errors: { field: ["message", ...] } }
  if (isRecord(raw)) {
    return Object.values(raw).flatMap((value) =>
      Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [],
    );
  }
  return [];
}

function messageFromBody(body: unknown): string {
  if (typeof body === 'string') return body.trim();
  if (!isRecord(body)) return '';
  for (const key of ['message', 'detail', 'title'] as const) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

export function createApiError(partial: Partial<ApiError> & Pick<ApiError, 'status'>): ApiError {
  return {
    kind: partial.kind ?? kindForStatus(partial.status),
    status: partial.status,
    message: partial.message ?? '',
    errors: partial.errors ?? [],
    traceId: partial.traceId ?? null,
  };
}

/** Normalizes an `HttpErrorResponse`, tolerating envelope and non-envelope bodies. */
export function normalizeHttpError(error: HttpErrorResponse): ApiError {
  const body: unknown = error.error;
  if (isApiError(body)) return body;

  const record = isRecord(body) ? body : null;
  const errors = record
    ? collectErrors(record)
    : typeof body === 'string' && body.trim()
      ? [body.trim()]
      : [];

  return createApiError({
    status: error.status,
    message: messageFromBody(body),
    errors,
    traceId: record && typeof record['traceId'] === 'string' ? record['traceId'] : null,
  });
}

/** Idempotent: returns an `ApiError` unchanged so any layer can call it. */
export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  if (error instanceof HttpErrorResponse) return normalizeHttpError(error);
  return createApiError({
    status: 0,
    kind: 'unknown',
    message: error instanceof Error ? error.message : '',
  });
}

/**
 * The API's own Arabic explanation, when it sent one. Returns `null` when the
 * failure only carries an English code, so callers can fall back to
 * `toUserMessage`.
 */
export function apiErrorDetail(error: ApiError): string | null {
  for (const raw of error.errors) {
    const text = stripErrorCode(raw);
    if (text && ARABIC_TEXT.test(text)) return text;
  }
  const message = error.message.trim();
  return message && ARABIC_TEXT.test(message) ? message : null;
}

/**
 * Plain Arabic guidance with a next step. Prefers the API's own Arabic
 * explanation (`apiErrorDetail`). Never returns a raw English code, and never
 * shows an English framework message to the customer.
 */
export function toUserMessage(error: ApiError): string {
  const detail = apiErrorDetail(error);
  switch (error.kind) {
    case 'validation':
      return detail ?? 'فيه بيانات محتاجة تصحيح. راجع الحقول وحاول تاني.';
    case 'unauthorized':
      return 'الجلسة خلصت أو بيانات الدخول مش صحيحة. سجّل دخول من جديد وحاول تاني.';
    case 'forbidden':
      return 'مش مسموح لك تنفّذ العملية دي. ارجع للصفحة الرئيسية أو كلّم المسؤول.';
    case 'notFound':
      return 'مش لاقيين البيانات المطلوبة. حدّث الصفحة وحاول تاني.';
    case 'conflict':
      return detail ?? 'حصل تعارض في البيانات. راجع المدخلات وحاول تاني.';
    case 'server':
      return 'حصل خطأ في السيرفر. حاول تاني بعد شوية، ولو استمر كلّم الدعم.';
    case 'network':
      return 'مفيش اتصال بالسيرفر. اتأكد من الإنترنت وحاول تاني.';
    default:
      return 'حصل خطأ غير متوقع. حاول تاني، ولو استمر كلّم الدعم.';
  }
}
