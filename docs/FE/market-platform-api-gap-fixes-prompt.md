# MarketPlatform — API Gap Fixes Prompt (before Phase 5 frontend)

Give this prompt to the AI that built Phases 1–4, together with these two files:
1. `market-platform-base-standards.md` — the authority, read it first
2. `market-platform-api-endpoints.md` — the endpoints reference, read it first (its Analysis
   section §A1–A2 is the source of the gaps below; the section numbers in this prompt
   refer to that file)

Do NOT hand this prompt to the AI until Mohamed confirms it. Do NOT start Phase 5
until this work is merged — the frontend prompt depends on these endpoints existing.

## Context

- Repo: `abozeed14/MarketPlatform`
- Work ONLY on a new branch `feature/api-gap-fixes`, based on `main` AFTER
  `feature/notifications` (Phase 4) is merged. Do not create the branch from an older main.
- Authority: `docs/BE/market-platform-base-standards.md` in the repo (Arabic `Message`,
  English error codes, `ApiResponse<T>` with `Data`, `PagedResponse<T>`, pagination
  30/max 100, JWT 1h + refresh). If code conflicts with that file, the code is wrong.
- Scope: ONLY the five fixes below. No Phase 5, no other endpoint, no other bug fix,
  no Docker, no inventory, no customer notifications.

## Fix 1 — List the delivery-failure reasons (Analysis §A1.1, blocks the admin app)

Problem: `POST /api/v1/admin/orders/{orderNumber}/delivery-failed` requires a
`DeliveryFailureReasonId` from the seeded set (Ids 1–4), but no route and no
`IDeliveryService` method lists them. The admin app would have to hardcode the ids.

Fix:
- Add `GET /api/v1/admin/delivery/failure-reasons` — `[Authorize(Roles = "Admin,Staff")]`.
- Returns the active failure reasons only: `Id`, `NameAr` (Arabic label), and
  `IsActive`. Ordered by `Id`. Paginated with `PaginationParams` (30/100), same as
  every other admin list endpoint.
- Returns `ApiResponse<PagedResponse<DeliveryFailureReasonDto>>` via
  `ToPagedApiActionResult`. No token, chat id or secret in the response.
- Do NOT change `delivery-failed` itself, the seeded reasons, or their ids.

Test: an admin can list the 4 seeded reasons; a customer token gets 403; no token gets 401.

## Fix 2 — Store settings: read/update endpoints + seed the row (Analysis §A1.5, §A2.6)

Problem: `StoreSettings` exists in the Domain (free-delivery toggle + threshold) and
checkout reads it, but no endpoint reads or updates it — and if the row does not
exist at all, checkout returns 500 `INTERNAL_ERROR`.

Fix:
- Add `GET /api/v1/admin/settings` — `[Authorize(Roles = "Admin,Staff")]` —
  returns the single settings row: free-delivery enabled flag and threshold
  (default 500 EGP), as a DTO. If the row does not exist, return the defaults
  (free delivery OFF, threshold 500) — never 500.
- Add `PUT /api/v1/admin/settings` — `[Authorize(Roles = "Admin,Staff")]` —
  updates the same two fields only (free-delivery enabled, threshold >= 0).
  Validate with FluentValidation like the other admin endpoints: threshold must be
  >= 0, otherwise 400 `VALIDATION_ERROR`.
- Seed the `StoreSettings` row (free delivery OFF, threshold 500) in a NEW migration
  (never edit an old migration): if the table is empty, insert the row; if a row
  already exists, leave it untouched. Checkout must never 500 for a missing row —
  if the row is still missing at runtime, treat it as the defaults above.
- Do NOT change the checkout free-delivery rule itself (free delivery only when
  enabled AND subtotal >= threshold).

Tests: GET returns defaults when the row is missing; PUT updates both fields and
rejects a negative threshold with 400; checkout succeeds with no settings row
present (uses defaults, no 500).

## Fix 3 — Customer profile + "my orders" (Analysis §A1.3, §A1.4)

Problem: there is no `GET /api/v1/identity/me` and no order-history endpoint for a
logged-in customer. The customer app can only track one order at a time
(number + phone) and must decode the JWT to show the customer's name.

Fix:
- Add `GET /api/v1/identity/me` — `[Authorize(Roles = "Customer")]` — returns the
  logged-in customer only: `Id`, `Name`, `Phone`, `Username` (if any),
  `IsPhoneVerified`, and the default address id if one exists. Never return
  `PasswordHash`, tokens, or OTP data.
- Add `GET /api/v1/identity/orders` — `[Authorize(Roles = "Customer")]` — returns
  the logged-in customer's own orders only (never another customer's), newest first,
  paginated with `PaginationParams` (30/100), same order DTO the admin list uses
  (or a customer-safe subset of it — same fields, no internal notes).
- Both return `ApiResponse<T>` / `ApiResponse<PagedResponse<T>>` via the standard
  helpers. A customer token for another account must never see another customer's
  orders (filter by the caller id from the token, never by a query parameter).

Tests: `/me` returns the caller's data and never the password hash; `/identity/orders`
returns only the caller's orders, paginated, newest first; a guest (no token) gets 401.

## Fix 4 — Update / deactivate a category (Analysis §A1.7)

Problem: categories can be created and listed, but not updated or deactivated.
The admin app cannot fix a category name or hide a category.

Fix:
- Add `PUT /api/v1/catalog/categories/{id:int}` — `[Authorize(Roles = "Admin,Staff")]` —
  updates the category name(s) only, with the same validation as category creation
  (Arabic name required, same rules as the create endpoint).
- Add `PATCH /api/v1/catalog/categories/{id:int}/active` — `[Authorize(Roles = "Admin,Staff")]` —
  sets `IsActive` via `SetActiveRequest`, same pattern as the zone/template/courier
  active endpoints. Deactivating a category hides it from the public list; it does
  NOT delete its products.
- Both return `ApiResponse<CategoryDto>` via the standard helpers; missing category
  returns 404 `NOT_FOUND`.
- Do NOT add a delete endpoint for categories (IsActive only, per the standards).

Tests: update changes the name and rejects an empty name with 400; deactivation hides
the category from the public list but keeps its products; missing id returns 404.

## Fix 5 — Create the first admin, owner-controlled only (Analysis §A1.2)

Problem: registration creates a customer only, and no admin is seeded. The admin app
cannot be used at all until an admin exists in the database.

Fix:
- Add seeding that creates ONE admin user ONLY when the owner configures it:
  read `Admin:SeedPhone` and `Admin:SeedPassword` from configuration
  (environment variables / user-secrets — NEVER from `appsettings.json`, NEVER a
  hardcoded default, NEVER committed to the repo).
- If both values are set and no `AdminUser` with that phone exists, create the admin
  (phone normalized like a customer phone, password hashed exactly like customer
  passwords, role Admin, `IsActive = true`). If either value is missing, create
  NOTHING and log one warning at startup. If an admin with that phone already
  exists, do nothing.
- The seed runs once at startup (or in the first migration that can read config —
  startup is preferred; do NOT put a password in a migration).
- Document the two settings in the report (names only — NEVER the password value).
- Do NOT add a public "create admin" endpoint. Do NOT add a role field to the
  public register endpoint. Do NOT change customer registration.

Tests: with the two settings set, the admin exists and can log in with that phone
and password; with either setting missing, no admin is created; running twice
does not create a duplicate admin.

## Out of scope — do NOT do these

- Do NOT fix the other items in the endpoints Analysis (quantity update wiping a
  fixed weighed price, the 5-address checkout block, cart duplicate lines,
  `delivery-failed` called twice, slot templates for disabled zones, the envelope
  inconsistency, `assign-courier` 409 vs 404, `PUT product` limits, `OrderNote`
  max length, enum serialization). Those are separate decisions/fixes — the
  frontend prompt already tells the Angular interceptor to tolerate the envelope
  inconsistency. Do NOT change the envelope in this task.
- Do NOT add a delete endpoint for zones, slot templates, couriers, categories or
  products (IsActive only, per the standards).
- Do NOT add customer notifications, Telegram bot commands, or any Phase 5 work.
- Do NOT change the 5 order statuses, slot windows (12–20), capacity rules,
  weighed preset packs (0.25 / 0.5 / 1 / 2 kg), or the free-delivery rule.
- Do NOT change the project name (MarketPlatform), namespaces, or the Clean
  Architecture layering. Never edit `InitialCreate` or any earlier migration —
  create a NEW migration only if the schema actually changes.
- Do NOT commit or log any real password, OTP code, token, connection string,
  Telegram token or chat id.
- Do NOT merge to `main`. Stay on `feature/api-gap-fixes` and commit there.

## Verification (run all of these, report real output)

1. `dotnet build MarketPlatform.sln` — must succeed, 0 errors. List warnings, do not hide them.
2. `dotnet test MarketPlatform.sln` — report passed/failed/skipped counts, including the
   new tests for Fixes 1–5. If PostgreSQL-backed tests are skipped because
   `MARKETPLATFORM_TEST_CONNECTION` is not set, say so explicitly; do not claim they passed.
3. `dotnet ef migrations list` — show any new migration you created.
4. `dotnet ef migrations has-pending-model-changes` — must report no pending model changes.
5. If PostgreSQL is available, run the API locally and exercise the five fixes
   (list failure reasons as admin, GET/PUT settings, GET /me and /identity/orders
   as a customer, update/deactivate a category, log in with the seeded admin).
   If PostgreSQL is NOT available, say so explicitly — do not claim live
   verification happened.

## Report format (reply with exactly this)

1. What changed, file by file (Fixes 1–5 only).
2. Verification results: build output, test counts (passed/failed/skipped), migrations list, pending-model-changes result.
3. Live verification: done or not done, and why.
4. The two admin-seed setting names (names only, never the password).
5. Anything you could NOT verify.
6. Confirm: nothing merged to `main`, still on branch `feature/api-gap-fixes`.
7. Confirm: `market-platform-api-endpoints.md` updated with the new endpoints
   (or state clearly that it was NOT updated and why).
