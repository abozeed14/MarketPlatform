// Cloudflare Pages Function — server-side proxy for the Market Platform API.
//
// Why this exists
// ---------------
// The API runs on MonsterASP.NET and is currently HTTP-only (the HTTPS
// activation ticket is still pending). The frontends are served over HTTPS by
// Cloudflare Pages, and browsers block an HTTPS page from calling an HTTP API
// (mixed content). This function performs the call server-side instead: the
// browser talks HTTPS only to Cloudflare Pages, and Cloudflare forwards /api/*
// to Monster over a server-to-server hop where mixed-content rules do not
// apply.
//
// Removing it later
// -----------------
// When Monster HTTPS is active this proxy can be dropped: point each app's
// production `apiBaseUrl` (environment.prod.ts) back at the HTTPS API origin
// and delete this folder. That is the only change required.
//
// Behaviour
// ---------
// Everything under /api/* is forwarded to API_ORIGIN + the same path and query
// string, preserving the method, all request headers (notably Authorization)
// and the request body. The API response is returned unchanged. API responses
// are never cached.
//
// Routing: Cloudflare Pages matches `functions/api/[[path]].js` for /api/* and
// runs it BEFORE static assets and before the built-in SPA fallback, so
// /api/* is never swallowed by the index.html fallback.

// The Monster ASP.NET API origin (HTTP for now — see the note above).
const API_ORIGIN = 'https://market-alaqsa.doasp.net';

export async function onRequest(context) {
  const { request } = context;
  const incoming = new URL(request.url);

  // Same path (already starts with /api) + same query string, on the API host.
  const target = new URL(incoming.pathname + incoming.search, API_ORIGIN);

  const init = {
    method: request.method,
    headers: request.headers,
    // Never read from or write to the Cloudflare cache for API traffic.
    cf: { cacheTtl: 0, cacheEverything: false },
  };

  // GET/HEAD requests cannot carry a body.
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  const response = await fetch(target.toString(), init);

  // Pass the API response through unchanged, but tell every layer not to cache
  // it.
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
