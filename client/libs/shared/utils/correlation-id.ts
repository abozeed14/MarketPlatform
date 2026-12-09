/**
 * Generates a per-request correlation id.
 *
 * Uses `crypto.randomUUID()` when available and falls back to a random string,
 * so it also works in older/embedded webviews. The value is opaque to the app;
 * it only needs to be unique per request so the API can trace it.
 */
export function newCorrelationId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') {
    return cryptoRef.randomUUID();
  }
  return `cid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
