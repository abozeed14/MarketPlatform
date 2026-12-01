# Prompt: Phase 1 — Identity (registration, login, addresses)

Copy the prompt below and paste it into your coding AI, together with these two files:
1. `market-platform-base-standards.md` — the authority, read it first
2. The UPDATED project zip — the version where Phase 0 was already done by another AI
   (do NOT use the old zip from 2026-11-28, it does not contain Phase 0)

---

## The prompt

You are a senior .NET software engineer. Work on the **MarketPlatform** project — a grocery
ordering & delivery platform for a supermarket, in Egypt.

**Stack (do not change it):** ASP.NET Core Web API (.NET 10) + EF Core + PostgreSQL (Npgsql),
Clean Architecture, Angular customer-app + admin-app (not built yet). No Docker.

**Inputs — read these first, in this order:**
1. `market-platform-base-standards.md` — this is the AUTHORITY. Every rule in it is settled.
   If the existing code conflicts with it, the code is wrong, not the document.
2. The updated project, where **Phase 0 was already done by another AI**.
   Phase 0 means: `BaseEntity` on all entities, extended `Result<T>`,
   `ApiResponse<T>` + `PagedResponse<T>`, global exception + correlation middleware,
   pagination (30 / max 100), auth fields (`PasswordHash` on Customer and AdminUser,
   `Username` and `IsPhoneVerified` on Customer) in a new migration, and the tests structure.

**Your goal:** build ONLY Phase 1 — Identity. Do not build Ordering, Delivery, or
Notifications in this task. Do not "improve" settled decisions.

### §1 — Settled decisions (do NOT change, question, or "improve" any of these)

- Clean Architecture, dependency rule: Api → Application → Domain,
  Infrastructure → Application + Domain, Domain depends on nobody.
- Customer login: **phone + password, no email**. Username is optional only
  (alias / display name; login may accept phone or username).
  OTP only once at account creation (verify phone) and for password reset — never per order.
- Admin / staff login: **same as customers — phone + password**.
- JWT: access token **1 hour** + rotating refresh token.
- API messages in **Arabic**, error codes in **English**.
- Soft delete is **ignored** — no `IsDeleted`, no `DeletedAt`. Deactivation via `IsActive` only.
- Pagination: default `page=1`, `pageSize=30`, **max 100** (clamp, do not reject).
- Order number format: `MP-2026-000123`.
- All entities inherit from one `BaseEntity`, except `ProductWeightOption`.
- No inventory in the MVP — only the manual `IsAvailable` toggle on Product.
- Order statuses are exactly 5: PendingConfirmation / Scheduled / InProgress / Completed / Cancelled.
- No template, no Docker, no microservices, no MediatR, no NgRx in the MVP.

### §2 — Step 0: Verify Phase 0 first (do this before writing any code)

Check that all of these actually exist in the project you received. If ANY is missing,
STOP, do not start Phase 1, and report exactly what is missing:
- [ ] Every entity inherits from `BaseEntity` (except `ProductWeightOption`).
- [ ] `ApiResponse<T>` (`Success`, `Message`, `Data`, `Errors`, `TraceId`)
      and `PagedResponse<T>` exist, and Catalog endpoints already return them.
- [ ] `Result<T>` has `ErrorCode`, `ErrorMessage`, and `Errors` (list), not only a single `Error` string.
- [ ] Global exception middleware + correlation handling exist and are wired in `Program.cs`.
- [ ] `Customer` has `PasswordHash`, `Username`, `IsPhoneVerified`;
      `AdminUser` has `PasswordHash`. A migration after `InitialCreate` contains them.
- [ ] `dotnet build` succeeds on the project as received.

Produce this checklist as the first part of your report, with pass / fail per line.

### §3 — Build Phase 1, in this order (one task at a time, in the order below)

All endpoints are under `/api/v1/identity/`. All return `ApiResponse<T>` (§3 of the standards).
All business failures return `Result<T>` with an error code from the catalog in §4.2
— never throw for an expected failure, never return a bare DTO.

**Task 1 — Register + verify phone (customer).**
- `POST /api/v1/identity/register`
  Body: `{ phone, password, name, username? }`
  Rules: phone is mandatory and unique (Egyptian mobile format, normalise it the same way
  everywhere — strip spaces, keep one canonical form, document the form you chose);
  password minimum 8 characters; username optional, unique case-insensitive, 3–20 chars.
  On success: create the Customer (`IsGuest = false`, `IsPhoneVerified = false`),
  hash the password (framework hasher, never plain text), send a verification OTP
  (see §4), return `ApiResponse` with the customer id and phone only — never the password,
  never the OTP code. Duplicate phone → `PHONE_ALREADY_REGISTERED` (409).
- `POST /api/v1/identity/verify-phone`
  Body: `{ phone, code }`. Wrong / expired code → `OTP_INVALID` / `OTP_EXPIRED` (400).
  On success: set `IsPhoneVerified = true`. A customer may log in only after verification
  — login before verification returns `PHONE_NOT_VERIFIED` (403, add it to the error-code
  catalog in the standards file and say so in your report).

**Task 2 — Login + refresh + logout.**
- `POST /api/v1/identity/login`
  Body: `{ login, password }` where `login` is a phone number OR a username.
  Wrong phone/username or wrong password → `INVALID_CREDENTIALS` (401) — do not say
  which one was wrong. After 5 failed attempts on one phone, lock / throttle logins.
  On success: return JWT access token (1 hour) + rotating refresh token.
  The token carries user id, role, and phone only.
- `POST /api/v1/identity/refresh`
  Body: `{ refreshToken }`. Rotates the refresh token: the old one is revoked, a new pair
  is issued. A reused / revoked refresh token is rejected and revokes the whole token family.
- `POST /api/v1/identity/logout`
  Requires a valid access token. Revokes the refresh token(s) for that user.
- Admin / staff use the SAME login endpoint and the SAME phone + password scheme.
  The token's role (`Admin` / `Staff` / `Customer`) decides what they may do.
  Admin accounts are created by an existing admin, never by self-registration —
  do NOT add a public admin-register endpoint.

**Task 3 — Forgot password / reset password.**
- `POST /api/v1/identity/forgot-password`
  Body: `{ phone }`. Always return the same generic success message, whether the phone
  exists or not (do not leak which phones have accounts). If the phone exists, send an OTP.
- `POST /api/v1/identity/reset-password`
  Body: `{ phone, code, newPassword }`. Wrong / expired code → `OTP_INVALID` / `OTP_EXPIRED`.
  On success: set the new hashed password and revoke all refresh tokens for that user.

**Task 4 — Addresses (registered customer only, requires a valid token).**
- `GET /api/v1/identity/addresses` — list the caller's addresses, paginated (§3).
- `POST /api/v1/identity/addresses` — Body: `{ zoneId, details, label?, isDefault? }`.
  Every address belongs to a zone (zone must exist and be active, else `VALIDATION_ERROR`).
  **Maximum 5 addresses per registered customer** — the 6th returns `CONFLICT` with code
  `ADDRESS_LIMIT_REACHED` (add it to the catalog and say so in your report).
- `PUT /api/v1/identity/addresses/{id}` and `DELETE /api/v1/identity/addresses/{id}`
  — only the caller's own addresses. Deleting the default address makes another address
  the default if any remain. A guest has no addresses here — a guest's address lives
  inside the order only (Ordering module, not this task).

**Task 5 — Link past guest orders (registered customer only).**
- `POST /api/v1/identity/link-past-orders`
  No body needed beyond the caller's token. Find guest `Order` records whose customer
  phone matches the logged-in customer's verified phone, and link them to this customer
  account. Return how many orders were linked. Orders already linked to another
  registered account are NOT re-linked. This is the only use of OTP for linking —
  the phone was already verified at registration, so no new OTP is needed here.

### §4 — OTP: abstract it, do not pick a real provider

- OTP sending goes behind ONE interface, e.g. `IPhoneOtpSender`, in the Application layer.
  The Infrastructure implementation for this task is a **dev sender only**: it generates a
  6-digit code, stores only its **hash** (never the plain code — reuse the `PhoneVerification`
  entity: `CodeHash`, `ExpiresAt` (10 minutes), `Attempts`, `IsUsed`, `Purpose`),
  and writes the code to the log in Development only.
- Never return the OTP code in any API response. Never log it in Production.
- Do NOT integrate Twilio, WhatsApp, or any real SMS provider, and do NOT put any
  provider credential in the code. The OTP provider is still undecided — the interface
  is the point of this task, so a real provider can be plugged in later without touching
  the services.

### §5 — Do NOT do any of these

- Do not build Ordering, Delivery, or Notifications.
- Do not build the Angular apps.
- Do not add inventory, stock quantities, or stock movements.
- Do not add soft-delete fields (`IsDeleted` / `DeletedAt`).
- Do not add an email field or an email flow (no email verification, no email reset).
- Do not change the order statuses, the slot rules, the weighed-product preset packs
  (0.25 / 0.5 / 1 / 2 kg), or the free-delivery settings.
- Do not add Docker, a Dockerfile, or docker-compose.
- Do not change the project name (MarketPlatform), namespaces, or the Clean Architecture
  layering. Do not rename tables without a migration. Never edit `InitialCreate`.
- Do not commit or log any real password, OTP code, token, or connection string.
- Do not invent business rules not in the standards file.

### §6 — Verify before you finish (all of these, and report the actual results)

1. `dotnet build MarketPlatform.sln` — 0 errors. List warnings, do not hide them.
2. `dotnet test` — all tests pass, including any new tests you added for this phase.
   Add at least: register with a duplicate phone → 409; login with a wrong password →
   401 `INVALID_CREDENTIALS`; login before phone verification → 403;
   a 6th address → 409 `ADDRESS_LIMIT_REACHED`; refresh-token reuse → rejected.
3. `dotnet ef migrations list` — show any new migration you created (only if the schema changed).
4. Run the API locally (no Docker, local PostgreSQL, connection string via user-secrets),
   then call with curl or a REST client and paste the ACTUAL responses:
   - `POST /api/v1/identity/register` with a new phone → `success: true`, Arabic message,
     no password and no OTP code in the response.
   - Same register again with the same phone → HTTP 409, `PHONE_ALREADY_REGISTERED`.
   - `POST /api/v1/identity/login` with a wrong password → HTTP 401, `INVALID_CREDENTIALS`.
   - `POST /api/v1/identity/login` with the right password → `success: true`,
     access token + refresh token present, token lifetime 1 hour.
   - `POST /api/v1/identity/refresh` with the refresh token → new pair, old one revoked.
   - `POST /api/v1/identity/addresses` (with a valid token) → 6th address → 409.
5. If any verification step fails, fix it and re-run it. Do not report a step as passed
   if you did not run it.

### §7 — Report back in this exact format

1. **Phase 0 checklist** (from §2): pass / fail per line. If anything failed, what you did about it.
2. **What you changed**: files created / modified, one line each, grouped by Task 1–5.
3. **What you deliberately did NOT do** (from §5, that looked tempting).
4. **Verification results**: build output, test output, migration list, and the actual
   API responses from §6.4.
5. **What is still missing** for the next task (Ordering module, …).
6. **Questions**: only if a settled decision in the standards file is genuinely ambiguous
   — quote the exact line, do not guess.
