# Deploying the Market Platform to MonsterASP.NET + Cloudflare Pages

Code-only preparation guide. **No secret value belongs in this repository,
this document, or the chat.** Every secret is entered by Mohamed directly in
the hosting control panels (Monster environment variables, Cloudflare Pages
settings, Supabase dashboard).

## Target architecture

| Piece                | Host                        | Notes                                                |
| -------------------- | --------------------------- | ---------------------------------------------------- |
| API (.NET 10)        | MonsterASP.NET (IIS, free)  | No Dockerfile, no `PORT` binding                     |
| PostgreSQL           | MonsterASP.NET (free)       | Connection string from the host                      |
| Customer app         | Cloudflare Pages            | Angular build output                                 |
| Admin app            | Cloudflare Pages            | Angular build output                                 |
| Images               | Supabase Storage            | Service-role key stays server-side (API only)        |

Do **not** add a Dockerfile, do **not** bind a `PORT`, and do **not** use
Render/Neon. Monster runs the published ASP.NET output on IIS behind its own
HTTPS endpoint.

## Required environment variable names (names only)

Set these as Monster **environment variables** (or the equivalent
`appsettings.Production.json` the host manages). Nested keys use double
underscores.

| Name                              | Purpose                                                                 |
| --------------------------------- | ----------------------------------------------------------------------- |
| `ConnectionStrings__DefaultConnection` | Full PostgreSQL connection string for the Monster database.        |
| `Jwt__SigningKey`                 | JWT signing key, **at least 32 bytes**. **Required** — no fallback.     |
| `Storage__SupabaseUrl`            | Supabase project URL.                                                   |
| `Storage__SupabaseServiceKey`     | Supabase service-role key (server-side only).                           |
| `Storage__Bucket`                 | Supabase storage bucket name.                                           |
| `Admin__SeedPhone`                | Phone of the bootstrap admin (runs when admin seed is enabled).         |
| `Admin__SeedPassword`             | Password of the bootstrap admin.                                        |
| `Database__MigrateOnStartup`      | `true` for the **first** run only, then `false`.                        |
| `Seed__Catalog`                   | `true` for the **first** run only, then `false`.                        |
| `Cors__AllowedOrigins__0`         | First Cloudflare Pages origin (customer app). Set after Pages deploy.   |
| `Cors__AllowedOrigins__1`         | Second Cloudflare Pages origin (admin app). Set after Pages deploy.     |

`Jwt__SigningKey` and the two `Database__*` / `Seed__*` flags default to
`false` (off) outside Development, so a production host that sets none of them
starts without migrating or seeding. Local Development is unchanged: migrations
and catalog seeding stay on automatically.

## Deployment order

### 1. Create the Monster site + PostgreSQL

1. Create an ASP.NET (.NET 10) site on MonsterASP.NET (free plan).
2. Create the PostgreSQL database on MonsterASP.NET.
3. Copy the database host, port, database name, username and password — they
   are the `ConnectionStrings__DefaultConnection` value (see step 4).

### 2. Publish the API

Publish the API locally and upload/publish it to the Monster site (Web
Deploy / publish profile as Monster instructs). The `Seed/seed-data.json` file
is copied into the publish output automatically.

### 3. Request HTTPS activation from Monster support

Ask Monster support to activate the site's HTTPS certificate. **This must be
done before the frontends can call the API** — browsers block calls from an
HTTPS Cloudflare Pages site to a non-HTTPS API (mixed content).

### 4. Set environment variables by name (first run)

In the Monster site settings, add the variables from the table above:

- `ConnectionStrings__DefaultConnection` — the full connection string.
- `Jwt__SigningKey` — at least 32 bytes.
- `Storage__SupabaseUrl`, `Storage__SupabaseServiceKey`, `Storage__Bucket`.
- `Admin__SeedPhone`, `Admin__SeedPassword` — the bootstrap admin.
- `Database__MigrateOnStartup` — `true`.
- `Seed__Catalog` — `true`.

Do **not** add the `Cors__AllowedOrigins__*` values yet (the Pages sites do not
exist).

### 5. First run — verify health and seed

Start the site once with both flags `true`. Startup order is fixed:

1. migrate (creates all tables on the empty database),
2. seed catalog (**20 categories / 837 products**),
3. seed admin (creates the bootstrap admin from `Admin__SeedPhone` /
   `Admin__SeedPassword`).

Verify:

- `GET https://<your-site>.monsterasp.net/api/health` returns
  `status = healthy` and `database = connected`.
- The catalog is present: 20 categories and 837 products.

### 6. Turn the flags off

Set `Database__MigrateOnStartup` and `Seed__Catalog` back to `false` (or remove
them). Subsequent restarts then start without migrating or seeding.

### 7. Frontend API base URL and the Pages API proxy

The API is HTTP-only until step 3 is done, and the apps are served over HTTPS,
so browsers cannot call the API directly (mixed content). Instead each app calls
the API on its **own** Cloudflare Pages origin, and a Pages Function proxies
`/api/*` server-side to Monster.

- The production constant is therefore already set to the **relative**
  `/api/v1` (same origin) in both apps:
  - Customer: `client/projects/customer-app/src/environments/environment.prod.ts`
    → `apiBaseUrl: '/api/v1'`
  - Admin: `client/projects/admin-app/src/environments/environment.prod.ts`
    → `apiBaseUrl: '/api/v1'`
- The proxy is `client/functions/api/[[path]].js`. It forwards every `/api/*`
  request to `http://market-alaqsa.doasp.net` + the same path and query string,
  preserving the method, all headers (including `Authorization`) and the body,
  and returns the API response unchanged. API responses are never cached.
- **SPA deep links** (e.g. `/categories`, `/product/123`, `/admin/...`) are
  handled by Cloudflare Pages' **built-in SPA fallback**: when no static asset
  matches a request, Pages serves the root `index.html` and Angular's router
  takes over. No `_redirects` rule is needed — the `/*  /index.html  200`
  catch-all is rejected by Pages as an infinite loop (error 100324) and can
  fail production deploys, so it is intentionally **not** used.
  - Cloudflare Pages runs the Function for `/api/*` **before** the static-asset
    / fallback lookup, so `/api/*` is never rewritten to `index.html`.
  - Do **not** add a top-level `404.html`; its presence disables the built-in
    SPA fallback.

**When Monster HTTPS is active the proxy can be removed** — a one-line change
per app:

1. Set `apiBaseUrl` in both `environment.prod.ts` files to the HTTPS API origin
   + `/api/v1`, e.g.
   `apiBaseUrl: 'https://<your-site>.monsterasp.net/api/v1'`.
2. Delete `client/functions/`.
3. Redeploy both Pages projects.

Never hardcode a guessed URL and never put secrets in these files.

### 8. Deploy the two Cloudflare Pages projects

Create one Pages project per app. Both build from the same `client` workspace,
so both use **root directory `client`** — that is also where Cloudflare picks up
the shared `functions/` proxy.

| Setting          | Customer app                | Admin app                    |
| ---------------- | --------------------------- | ---------------------------- |
| Root directory   | `client`                    | `client`                     |
| Build command    | `npx ng build customer-app` | `npx ng build admin-app`     |
| Build output dir | `dist/customer-app/browser` | `dist/admin-app/browser`     |
| Functions        | `client/functions` (shared) | `client/functions` (shared)  |

Note the two resulting `https://<project>.pages.dev` origins.

### 9. Add the Pages origins to `Cors__AllowedOrigins`

Browsers only ever talk HTTPS to Cloudflare Pages, so from the browser the API
calls are **same-origin** and need no CORS; the proxy makes the server-to-server
call, which is not subject to CORS. Keep the allow-list for **direct API
access** (tools, mobile apps, the API's own OpenAPI/Swagger, and the eventual
HTTPS cut-over).

Back on the Monster site, set:

- `Cors__AllowedOrigins__0` — the customer `*.pages.dev` origin,
- `Cors__AllowedOrigins__1` — the admin `*.pages.dev` origin,

then restart the site. Localhost origins (`http://localhost:4200`,
`http://localhost:4201`) stay allowed for local development.

### 10. Mobile smoke test

On a phone, against the live sites, run the full flow:

1. browse the catalog (categories → products → a product detail),
2. place a guest order (no login),
3. admin confirms the order,
4. assign a courier,
5. mark the order delivered,
6. complete the cash payment.

All steps must succeed with no CORS or mixed-content errors.
