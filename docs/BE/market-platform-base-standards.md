# MarketPlatform — Base Standards (the strong base everything builds on)

**Project:** MarketPlatform — grocery ordering & delivery platform for a supermarket
**Stack:** ASP.NET Core Web API (.NET 10) + EF Core + PostgreSQL, Angular customer-app + admin-app, Clean Architecture
**Status:** Approved by Mohamed, 2026-11-30. This document is the authority for how new code is written. If later code conflicts with it, the code is wrong, not this document — change this document first, explicitly, then change the code.
**What this is not:** it is not business logic. It does not add Ordering, Delivery, Identity or Notifications code. It fixes the rules those modules will follow.

---

## 0) The 7 decisions Mohamed settled (2026-11-30) + the added rule

| # | Decision | Settled value |
|---|---|---|
| 1 | Message language | `Message` in **Arabic** (customer-facing). Error codes in **English**. No English user-facing message in the API. |
| 2 | Soft delete | **Ignored / not used.** No `IsDeleted`, no `DeletedAt` on any table. Deactivation is by `IsActive` only, where the entity has it (e.g. Product, Category, Zone, Courier). Order history is never deleted. |
| 3 | JWT lifetime | Access token **1 hour** + **refresh token**. No long-lived single token. |
| 4 | Pagination | Default `page=1`, `pageSize=30`, **max 100**. A request for more than 100 is clamped to 100, not rejected. |
| 5 | Tests | **Included.** `tests/` structure (Unit + Integration) is part of the base, see §11. |
| 6 | Order number format | **`MP-2026-000123`** — prefix `MP-`, year, zero-padded sequence. See §6.4 for the guest-tracking rule. |
| 7 | Admin / staff login | **Same as customers: phone + password.** No separate username + password scheme for admin. |
| + | Base entity | **All entities inherit from one `BaseEntity`.** See §2. |

Also settled earlier and unchanged here: customer login is phone + password as primary, no email; username is optional only (alias / display name, login may accept phone or username); OTP only once at account creation to verify phone ownership, and for password reset — never per order; Clean Architecture with feature folders so the project can become modular later; PostgreSQL; free hosting; no inventory in MVP (only the manual `IsAvailable` toggle); no template, build from scratch; no Docker in the current setup.

---

## 1) Folder structure

This is the full structure. New files go in the place below that matches their layer and feature. Do not invent a new top-level folder without updating this document.

```
MarketPlatform/
  MarketPlatform.sln
  global.json                     # .NET 10 SDK, rollForward latestFeature
  README.md
  .gitignore
  src/
    MarketPlatform.Api/                       # entry point only: no business logic here
      Controllers/
        HealthController.cs
        CatalogController.cs
        OrderingController.cs                 # later
        DeliveryController.cs                 # later
        IdentityController.cs                 # later
        NotificationsController.cs            # later
      Middleware/
        ExceptionHandlingMiddleware.cs        # §4.3 — the only place unhandled errors are turned into ApiResponse
        CorrelationIdMiddleware.cs            # §10 — adds / forwards X-Correlation-Id
      Common/
        ApiResponse.cs                        # §3 — ApiResponse<T> + PagedResponse<T>
      Program.cs                              # DI wiring only, no business rules
      appsettings.json
      appsettings.Development.json            # placeholder secrets only, git-ignored in real use
      Properties/launchSettings.json
    MarketPlatform.Application/               # use cases: services, DTOs, validation, interfaces
      Common/
        Result.cs                             # §4.1 — Result / Result<T>, extended to match ApiResponse
        Interfaces/
          IApplicationDbContext.cs
        Models/
          PaginationParams.cs                 # Page, PageSize (clamped, §5.2)
          PagedResult.cs
      Catalog/
        ICatalogService.cs
        CatalogService.cs
        CatalogDtos.cs
        CatalogValidators.cs
      Ordering/                               # same shape: IService, Service, Dtos, Validators
      Delivery/
      Identity/
      Notifications/
    MarketPlatform.Domain/                    # entities, enums, value objects, domain rules — depends on nobody
      Common/
        BaseEntity.cs                         # §2 — every entity inherits from this
        Enums.cs                              # OrderStatus (5 only), PaymentStatus, DeliveryType, PricingType, TelegramNotificationStatus
      Catalog/
        Category.cs
        Product.cs
        ProductWeightOption.cs                # exception to §2, see §2.3
      Ordering/
        Cart.cs
        CartItem.cs
        Order.cs
        OrderItem.cs
        OrderStatusHistory.cs
        OrderChangeLog.cs
      Delivery/
        Zone.cs
        StoreSettings.cs
        DeliverySlotTemplate.cs
        DeliverySlotInstance.cs
        Courier.cs
        Payment.cs
        DeliveryFailureReason.cs
        Delivery.cs
      Identity/
        Customer.cs
        Address.cs
        PhoneVerification.cs
        AdminUser.cs
      Notifications/
        TelegramNotification.cs
    MarketPlatform.Infrastructure/            # EF Core, repositories, external services, background jobs
      Persistence/
        MarketDbContext.cs
        Configurations/                       # one IEntityTypeConfiguration per entity, grouped by feature
      External/
        Telegram/
        Storage/
      DependencyInjection.cs
  client/
    customer-app/                             # Angular — browse, cart, one-page checkout, track order, PWA
    admin-app/                                # Angular — orders, products/availability, delivery, couriers, settings
  tests/
    MarketPlatform.Application.Tests/         # unit tests: services, validation, pricing, state machine
    MarketPlatform.Api.Tests/                 # integration tests: endpoints, ApiResponse shape, auth, pagination
  docs/
    market-platform-base-standards.md         # this file
```

**Dependency rule (non-negotiable):** Api → Application → Domain. Infrastructure → Application + Domain. Domain depends on nothing. No feature reads another feature's tables directly; it goes through that feature's service / interface.

**Golden rules carried over from the PRD and the 14 settled decisions:**
- Price is calculated in the **backend only**. No price, total or delivery fee is ever trusted from the frontend.
- Slot capacity is reserved in a **transaction** — two simultaneous orders cannot exceed 10 per slot.
- Every important order change is recorded in `OrderStatusHistory` and `OrderChangeLog`.
- Order / address / price **snapshots** are mandatory — later catalog edits never change old orders.
- Telegram is a notification **only** for admin. Its failure never blocks order creation; retry is allowed.

---

## 2) Base entity — every entity inherits from one

### 2.1 The base class

```csharp
public abstract class BaseEntity
{
    public int Id { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}
```

Rules:
- **Every entity inherits from `BaseEntity`.** No entity defines its own `Id` or `CreatedAt`.
- `CreatedAt` is **UTC only**, set once on creation, never changed afterwards.
- `UpdatedAt` is UTC, nullable, set by the DbContext on every update (override `SaveChangesAsync` in `MarketDbContext` to set it — do not set it by hand in services).
- `IsActive` is **not** in `BaseEntity`. It stays on the entities that need it (Product, Category, Zone, Courier, DeliverySlotTemplate, DeliveryFailureReason, AdminUser, …). Orders, order items, payments and history records have no `IsActive` — they are history, not catalogue data.
- No soft-delete fields in `BaseEntity` — decision 2 above. No `IsDeleted`, no `DeletedAt`.

### 2.2 What this changes in the existing code (recorded, not yet done)

The current entities were written before this rule, so they define `Id` and `CreatedAt` themselves. Refactoring them to inherit `BaseEntity` is a **required step before Ordering**, in a new migration if the schema changes at all (it should not change column names or types — `Id` stays `int` identity, `CreatedAt` stays UTC).

### 2.3 The one exception

`ProductWeightOption` has a **composite key `(ProductId, WeightKg)`** and no single `Id`. It does **not** inherit `BaseEntity`. It is the only exception. If a future entity also needs a composite key, record the exception here first.

---

## 3) Global API response — one shape for every endpoint

### 3.1 `ApiResponse<T>` — the only response shape

Every endpoint returns this, success or failure. No endpoint returns a bare entity, a bare list, a bare string, or a `ProblemDetails` body.

```csharp
public class ApiResponse<T>
{
    public bool Success { get; set; }
    public string Message { get; set; } = string.Empty;   // Arabic, customer-facing — decision 1
    public T? Data { get; set; }                           // anything: one object, a list, or null
    public List<string>? Errors { get; set; }              // English error codes / messages, see §4.2
    public string? TraceId { get; set; }                   // CorrelationId, for support / logs
}

public class PagedResponse<T>
{
    public List<T> Items { get; set; } = new();
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
}
```

For a list endpoint, `Data` is `PagedResponse<T>`, never a bare `List<T>`. For a single-object endpoint, `Data` is the DTO. For an action with no data (e.g. a toggle), `Data` is `null` and `Success` + `Message` carry the result.

Examples (JSON):

```json
// GET /api/v1/catalog/products — success, list
{
  "success": true,
  "message": "تم جلب المنتجات بنجاح",
  "data": {
    "items": [ { "id": 1, "nameAr": "أرز", "pricePerUnit": 25.0, "isAvailable": true } ],
    "page": 1, "pageSize": 30, "totalCount": 1, "totalPages": 1
  },
  "errors": null,
  "traceId": "01K…"
}
```

```json
// POST /api/v1/orders — validation failure
{
  "success": false,
  "message": "بيانات الطلب غير صحيحة",
  "data": null,
  "errors": ["VALIDATION_ERROR: Phone is required", "VALIDATION_ERROR: Cart is empty"],
  "traceId": "01K…"
}
```

### 3.2 Rules

- `Success` is `true` **only** on 2xx. A 4xx/5xx always has `Success: false`.
- `Message` is Arabic, short, written for the person using the app — never a technical exception message, never a stack trace.
- `Errors` is a **list**, even for a single error, so validation can return several field errors at once. Each entry starts with its English error code, e.g. `VALIDATION_ERROR: …`.
- `TraceId` is the request's `CorrelationId` (§10). Support asks for it; the client never has to guess it.
- HTTP status code and `Success` must agree: do not return HTTP 200 with `Success: false` for a business failure — use the correct status from §4.2 and `Success: false`.
- The Angular apps read this shape through **one HTTP interceptor** (§12). No component parses a different shape.

---

## 4) Result pattern, error codes, and exception handling

### 4.1 `Result<T>` in the Application layer — must be extended

The Application layer never throws for an expected business failure (not found, slot full, order cannot be cancelled). It returns `Result<T>`.

**Correction recorded here (verified in the code, 2026-11-29):** a `Result<T>` already exists in `MarketPlatform.Application/Common/Result.cs`, but it carries only a single string `Error` — no error code and no `Errors` list. It **must be extended or replaced** to match §3 before Ordering is built:

```csharp
public class Result<T>
{
    public bool IsSuccess { get; }
    public T? Value { get; }
    public string? ErrorCode { get; }        // e.g. "SLOT_FULL", "NOT_FOUND" — English, stable
    public string? ErrorMessage { get; }     // Arabic, for ApiResponse.Message
    public List<string> Errors { get; }      // all validation / business errors, not just the first
}
```

Mapping rule: `Result<T>.IsSuccess == true` → HTTP 200/201 + `ApiResponse<T>{ Success: true, Data: Value }`. `IsSuccess == false` → the HTTP status from §4.2 + `ApiResponse<T>{ Success: false, Message: ErrorMessage, Errors: Errors }`.

### 4.2 Error-code catalog (start here, extend only by adding rows)

| Error code | HTTP status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Input failed validation. `Errors` lists every field error. |
| `NOT_FOUND` | 404 | The requested resource does not exist. |
| `UNAUTHORIZED` | 401 | No valid token. |
| `FORBIDDEN` | 403 | Valid token, but the role may not do this. |
| `CONFLICT` | 409 | State conflict, e.g. order cannot be cancelled from its current status. |
| `SLOT_FULL` | 409 | The chosen delivery slot is full. |
| `SLOT_UNAVAILABLE` | 400 | The slot is in the past, or less than 2 hours before its start. |
| `PRODUCT_UNAVAILABLE` | 409 | A product in the order is not available. |
| `PHONE_ALREADY_REGISTERED` | 409 | The phone number already has an account. |
| `PHONE_NOT_VERIFIED` | 403 | The customer must verify phone ownership before login. |
| `INVALID_CREDENTIALS` | 401 | Wrong phone/username or password. Do not say which one was wrong. |
| `OTP_EXPIRED` / `OTP_INVALID` | 400 | The phone-verification code is wrong or expired. |
| `ADDRESS_LIMIT_REACHED` | 409 | A registered customer already has the maximum of five addresses. |
| `INTERNAL_ERROR` | 500 | Anything unhandled. `Message` is generic Arabic; details go to logs only. |

Do not invent a new code in a service. Add it to this table first.

### 4.3 Global exception middleware

- One `ExceptionHandlingMiddleware` in the Api project. It is the **only** place unhandled exceptions become a response.
- It logs the exception with `TraceId`, then returns HTTP 500 + `ApiResponse<object>{ Success: false, Message: "حدث خطأ غير متوقع، حاول مرة أخرى", Errors: ["INTERNAL_ERROR"], TraceId }`.
- It never returns a stack trace, an exception type name, or a database message to the client.

---

## 5) API conventions

### 5.1 Versioning and naming

- Base path: **`/api/v1/`** for every endpoint. A breaking change goes to `/api/v2/`, never by silently changing v1.
- REST, plural nouns: `GET /api/v1/catalog/products`, `POST /api/v1/orders`, `GET /api/v1/orders/{orderNumber}`.
- No verbs in URLs (`/getProducts` is forbidden). Actions that are not CRUD use a sub-resource: `PATCH /api/v1/catalog/products/{id}/availability`.
- IDs in URLs are `int`, except the public order identifier, which is the order number (§6.4).

### 5.2 Pagination, sorting, filtering

- Query parameters only: `?page=1&pageSize=30&search=…&categoryId=…&sort=priceAsc`.
- Defaults (decision 4): `page=1`, `pageSize=30`, **max 100**. `pageSize > 100` is clamped to 100, not rejected. `page < 1` is clamped to 1.
- Every list endpoint returns `PagedResponse<T>` (§3.1), even when the list has one page.
- Sorting is by an allow-list per endpoint (e.g. `priceAsc`, `priceDesc`, `nameAr`). An unknown sort value falls back to the default sort, it is not an error.
- Customer reads show only **active + available** products. Admin reads use `includeUnavailable=true` explicitly.

---

## 6) Auth — phone + password (settled)

### 6.1 Customer accounts

- **Primary login: phone + password. No email.** (Settled 2026-11-29.)
- **Username is optional only** — an alias / display name. Login accepts **phone or username** + password. Username, when set, is unique (case-insensitive) and 3–20 characters.
- Registration: phone (mandatory) + password + name. **OTP once at account creation** to prove the phone belongs to the customer. No OTP per order.
- **Password reset: phone OTP only.** No email reset flow exists.
- Guest checkout stays available: a guest order needs phone + name only, no account, no password, no OTP.
- Password rules: minimum 8 characters. Stored as a **hash only** — never plain text, never reversible. Use the framework password hasher. After 5 consecutive failed login attempts for one phone, lock login for 15 minutes; reset the counter after successful login or lockout expiry. Do not reveal whether the phone or the password was wrong (`INVALID_CREDENTIALS` either way).

### 6.2 Admin / staff accounts

- **Same as customers: phone + password** (decision 7). No separate username + password scheme.
- Roles: `Admin`, `Staff`. A valid token with the wrong role gets `FORBIDDEN` (403), not `UNAUTHORIZED`.
- Admin accounts are created by an existing admin, never by self-registration.

### 6.3 Tokens

- Access token: **JWT, 1 hour** (decision 3). Refresh token: rotating, stored hashed, expires after **30 days**, and is revocable on logout / password change.
- The token carries: user id, role, and phone. It does not carry permissions lists or business data.
- Every admin/staff endpoint requires a valid token. There are no unprotected admin endpoints in production — see §13, this is currently a gap in the built code.

### 6.4 Order number and guest tracking

- Order number format (decision 6): **`MP-2026-000123`** — `MP-` + year + zero-padded sequence (6 digits, grows as needed).
- **Guest-tracking rule (from the PRD, non-negotiable): knowing the order number alone never opens order details.** Tracking requires **order number + phone number together**. A predictable format like `MP-2026-000123` makes this rule more important, not less — the endpoint must check that the phone matches the order's customer phone before returning anything, and must return `NOT_FOUND` (not a different error) when it does not match, so an attacker cannot probe which numbers exist.

---

## 7) Validation and messages

- Validation lives in the **Application layer** with FluentValidation, one validator per request DTO. Controllers do not contain validation logic.
- A validation failure returns HTTP 400 + `ApiResponse` with `Errors` listing **every** failed field, not just the first.
- `Message` (Arabic) is written for the user: "رقم التليفون مطلوب"، "السلة فارغة". Error codes (English) are for the code: `VALIDATION_ERROR`.
- Server-side validation is mandatory even when the Angular app already validated the same thing — the frontend is never trusted.
- Business rules that depend on the database (slot full, product unavailable, order cannot be cancelled) are **not** FluentValidation rules — they are `Result<T>` failures from the service (§4.1).

---

## 8) Database conventions

- **PostgreSQL only.** EF Core Code First, migrations in `Infrastructure`. Migration names are descriptive: `AddCustomerPasswordHash`, not `Migration2`.
- Table and column naming follows the EF Core defaults for the entities in the Domain (PascalCase classes → same table names as the DbSets). Do not rename a table without a migration and a note here.
- Money is always `decimal(18,2)`. Never `float` / `double` for money.
- `CreatedAt` / `UpdatedAt` come from `BaseEntity` (§2). All timestamps are **UTC** in the database; display in Africa/Cairo is a presentation concern only.
- Indexes: unique index on `Order.OrderNumber`, unique index on `Customer.Phone`, unique index on `DeliverySlotInstance (TemplateId, SlotDate)`, index on `Order.CustomerId` and `Order.Status` for the admin order list.
- **No soft delete** (decision 2). No `IsDeleted` / `DeletedAt`. History tables (`OrderStatusHistory`, `OrderChangeLog`) are never deleted and never updated.
- Deleting a product or a customer must **not** delete old orders — use `DeleteBehavior.Restrict` where the starter already does, and keep the order snapshot intact.
- Seeds (already in `MarketDbContext`): 4 slot templates 12–14 / 14–16 / 16–18 / 18–20, capacity 10; 4 delivery-failure reasons in Arabic; one `StoreSettings` row. `StoreSettings.FreeDeliveryEnabled = false` is a **placeholder only** — the launch default (enabled at 500 EGP vs disabled) is still unconfirmed by Mohamed.

---

## 9) DTOs and mapping

- **Entities are never returned from an endpoint and never accepted as a request body.** Every endpoint has request and response DTOs in the Application layer, per feature.
- DTO names say what they are: `CreateProductRequest`, `ProductDto`, `OrderDto`, `OrderItemDto`.
- Response DTOs contain only what that caller needs. The customer order DTO does not contain internal staff notes or cost prices.
- Mapping is manual or with Mapster — no AutoMapper profiles scattered across the project, and no mapping logic inside controllers.
- `PricePerUnit`, totals and delivery fee in a response are **snapshots from the order**, never re-read from the live catalogue.

---

## 10) Logging, correlation, and configuration

- Logging with Serilog (console + file in development; provider sink in production). Log the `TraceId` / `CorrelationId` on every entry.
- Every request gets a `CorrelationId` (`X-Correlation-Id` header, generated if the client did not send one). It is returned as `ApiResponse.TraceId` (§3) and included in error logs.
- Log levels: `Information` for order creation / status changes, `Warning` for failed logins and Telegram failures, `Error` for unhandled exceptions. Never log passwords, OTP codes, tokens, or full connection strings.
- Configuration: `appsettings.json` for defaults, `appsettings.Development.json` / user-secrets locally, **environment variables in production**. No real password, token or connection string is ever committed to the repo. The production connection string is set as `ConnectionStrings__DefaultConnection` on the host.

---

## 11) Tests (included in the base — decision 5)

```
tests/
  MarketPlatform.Application.Tests/   # unit: Catalog pricing (PricePerUnit × WeightKg),
                                      # order state machine (5 statuses only), slot capacity,
                                      # validation, Result<T> → ApiResponse mapping
  MarketPlatform.Api.Tests/           # integration: ApiResponse shape on success and on error,
                                      # pagination clamping (30 / 100), auth (401 / 403),
                                      # guest tracking (number alone → NOT_FOUND)
```

- A new module ships with at least: one unit test for its main happy path, one for its main failure (e.g. slot full, product unavailable), and one integration test proving its endpoints return `ApiResponse<T>`.
- Tests use a separate test database, never the development database.

---

## 12) Frontend contract (Angular)

- One HTTP interceptor in each Angular app reads `ApiResponse<T>`: on `Success: true` it unwraps `Data`; on `Success: false` it shows `Message` (Arabic) and logs `Errors` + `TraceId`.
- The frontend never constructs a price, total or delivery fee — it displays what the API returned.
- The customer app calls customer endpoints only. Admin endpoints are called only from the admin app, with the admin token. The API enforces this too (§6.3) — the frontend split is not the security.
- Cart is kept locally (localStorage / IndexedDB) for guests and synced to the server after the guest record exists, as already designed in DB draft v3.

---

## 13) Corrections — gaps in the code already built (must be fixed, not hidden)

These were verified by reading the code on 2026-11-29. The base-standards file records them so nobody builds on a wrong assumption:

1. **Password fields are missing.** `Customer` has only `Phone`, `Name`, `IsGuest`, `CreatedAt` — no `PasswordHash`, no `Username`, no phone-verified flag. `AdminUser` has only `Name`, `Role`, `Phone`, `IsActive` — no `PasswordHash`. Phone + password is a settled decision, but it is **not in the entities yet**. Fix: add `PasswordHash` (+ `Username` optional + `IsPhoneVerified` on `Customer`; `PasswordHash` on `AdminUser`) **as new fields, in a new migration**. Do not edit the existing `InitialCreate` migration.
2. **`Result<T>` must be extended.** The existing `Result<T>` carries only a single string `Error` — no error code, no `Errors` list. Fix: extend or replace it to match §4.1 and §3 (`ErrorCode`, `ErrorMessage`, `Errors`), before Ordering is built.
3. **Base entity refactoring.** Existing entities define `Id` / `CreatedAt` themselves. Fix: make them inherit `BaseEntity` (§2) before Ordering, in a new migration if the schema changes.
4. **Admin endpoints are currently unprotected.** The Catalog admin endpoints (`POST` / `PUT` / `PATCH`) have no JWT auth yet — admin-only by convention only. Fix: JWT auth (§6) must land before any admin endpoint is exposed to a real admin app, and the customer app must never call them.
5. **No products are seeded.** The real supermarket catalogue is unknown — do not invent products as seed data.

---

## 14) Still open — not decided by this document

Do not code past these without Mohamed:

- UI library: Angular Material (proposed, RTL) vs PrimeNG vs Tailwind only.
- Free host: Render + Neon + Cloudflare Pages vs Oracle Cloud Always Free VPS.
- OTP provider (low priority — OTP is only for account creation and password reset, never per order).
- Scheduled slots: daytime-only 12:00–20:00 with ASAP covering the night, or add night scheduled slots?
- Free delivery launch default: enabled at 500 EGP, or disabled at launch?
- Internal staff-only breakdown inside `InProgress` (preparing / delivering) that the customer never sees, or stick literally to the 5 statuses?
- If the customer does not answer the phone about an unavailable product: delete the item, or substitute it — and who decides?

---

## 15) Non-negotiable checklist (every new module must pass this)

- [ ] Endpoints return `ApiResponse<T>` only, with `PagedResponse<T>` for lists.
- [ ] No entity leaves the Api layer; DTOs only.
- [ ] Price / total / fee calculated backend-only.
- [ ] Validation in the Application layer; business failures as `Result<T>`, not exceptions.
- [ ] New entity inherits `BaseEntity` (or the exception is recorded in §2.3).
- [ ] No soft-delete fields; deactivation via `IsActive` where applicable.
- [ ] Auth required on admin endpoints; guest tracking needs order number + phone.
- [ ] Migration created for every schema change; `InitialCreate` is never edited.
- [ ] At least the tests in §11 for the module.
- [ ] No secret, password, OTP or token in code, logs, or the repo.
