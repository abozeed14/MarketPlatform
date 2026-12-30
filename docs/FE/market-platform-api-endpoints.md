# MarketPlatform — API Endpoints Reference

**Source:** repo `abozeed14/MarketPlatform`, branch **`main`**, latest commit checked **`3f36ac2`** — "Merge pull request #5 from abozeed14/feature/api-gap-fixes" (2026-12-09).
**Date generated:** 2026-12-03; **§8 Notifications added 2026-12-06**; **the 12 gap-fixes endpoints added 2026-12-10** from the merged PR #5 code (§1.13–1.14, §2.9–2.15, §7.16–7.18); **phone-first customer auth (no OTP) documented 2026-12-19** (§1.1, §1.3, §1.15 — branch `feature/admin-dashboard`); **admin image upload added 2026-12-22** (§2.16 — branch `feature/admin-dashboard`).
**What is in main:** Phase 0 (base pieces), Phase 1 (Identity), Phase 2 (Ordering), Phase 3 (Delivery, including the two fixes: cash collection only by the assigned active courier; stale delivery-failure reason cleared on reassignment/delivery), Phase 4 (Notifications — Telegram Outbox for admin, see §8), plus **PR #5 (API gap fixes)**: delivery-failure-reasons list, store settings GET/PUT, `GET /identity/me`, `GET /identity/orders`, category update/deactivate, first-admin seeding, and the Featured / Most Requested / Today's Offers catalog endpoints.
**Total endpoints documented: 75** (Identity 15, Catalog 16, Cart 5, Orders — customer 5, Health 1, Orders — admin 13, Delivery — admin 18, Notifications — admin 2).
**How this file was made:** every controller under `src/MarketPlatform.Api/Controllers/` was read in full from GitHub, plus the DTOs and validators they use. Nothing here is guessed — where a detail could not be verified from the code read, it says so.

## Common contract (applies to every endpoint)

### Response envelope — `ApiResponse<T>`

Every endpoint returns this shape, success or failure. No endpoint returns a bare entity, list, or string.

```json
{
  "success": true,
  "message": "…",            // Arabic, customer-facing
  "data": { … } | null,      // a DTO, or PagedResponse<T> for lists
  "errors": null,            // on failure: list of English error codes, e.g. ["VALIDATION_ERROR: …"]
  "traceId": "…"             // CorrelationId, from the X-Correlation-Id header
}
```

```json
// PagedResponse<T> — Data of every list endpoint
{ "items": [ … ], "page": 1, "pageSize": 30, "totalCount": 0, "totalPages": 0 }
```

**Exception (inconsistency, see Analysis §A3):** endpoints returning a non-generic `Result` return **no `Data` field at all** — only `Success`, `Message`, `TraceId`. Those are: `verify-phone`, `logout`, `forgot-password`, `reset-password`, `DELETE address`, and the three `PATCH …/active` endpoints (zone, slot template, courier).

### Pagination

Query params only: `?page=1&pageSize=30`. Defaults: `page = 1` (clamped to ≥ 1), `pageSize = 30`, **max 100** (a larger value is clamped to 100, not rejected). Every list endpoint returns `PagedResponse<T>`.

### Authentication

- **JWT access token, 1 hour** (`ExpiresInSeconds: 3600`). Refresh token: rotating, 30-day expiry (per Phase 1 policy; the exact lifetime in days was not re-verified from the token-service file in this read).
- Header: `Authorization: Bearer <accessToken>`.
- Token claims: `sub` = user id (int), `role` = `Customer`, `Admin`, or `Staff`.
- Refresh: `POST /api/v1/identity/refresh` — old refresh token is revoked and linked to the new one; reusing a revoked token revokes the **entire token family**.
- Logout revokes all active refresh tokens for the caller, but the access token stays valid until its 1-hour expiry.
- Missing/expired JWT on a protected endpoint → framework 401. A valid token with the wrong role → 403 `FORBIDDEN`.
- **Lockout:** 5 failed logins for the same login key → account locked for 15 minutes; a locked-out login returns the same error as a wrong password (frontend cannot distinguish).

### Error codes → HTTP status (`ApiResponseMapper.GetStatusCode`)

| Error code | HTTP |
|---|---|
| `VALIDATION_ERROR`, `SLOT_UNAVAILABLE`, `OTP_EXPIRED`, `OTP_INVALID` | 400 |
| `UNAUTHORIZED`, `INVALID_CREDENTIALS` | 401 |
| `FORBIDDEN`, `PHONE_NOT_VERIFIED`* | 403 |
| `NOT_FOUND` | 404 |
| `CONFLICT`, `SLOT_FULL`, `PRODUCT_UNAVAILABLE`, `ADDRESS_LIMIT_REACHED`, `PHONE_ALREADY_REGISTERED` | 409 |
| `RATE_LIMITED` | 429 |
| `UPLOAD_FAILED` | 502 |
| `UPLOAD_NOT_CONFIGURED` | 503 |
| `INTERNAL_ERROR` or any unlisted code | 500 |

\* `PHONE_NOT_VERIFIED` is no longer produced by `login` (the block was removed 2026-12-19); the code stays mapped for any remaining producer.

Controller-level FluentValidation failures: **400**, `Message = "بيانات الطلب غير صحيحة"`, `Errors = ["VALIDATION_ERROR: <Arabic message>", …]` (one entry per failed rule).

### Egyptian phone format

`PhoneNumberNormalizer` accepts: `01[0125]XXXXXXXX` (11 digits), `+20` + `1[0125]` + 8 digits, or `0020…` (converted to `+20…`). Whitespace is stripped. Stored/normalized as `+20…`. Anything else fails validation.

### Order number

Format **`MP-2026-000123`** — `MP-` + year + zero-padded 6-digit sequence (per year).

### Order statuses (5 only)

`PendingConfirmation`, `Scheduled`, `InProgress`, `Completed`, `Cancelled`.
- ASAP: `PendingConfirmation → InProgress → Completed`.
- Scheduled: `PendingConfirmation → Scheduled → InProgress → Completed`.
- `PaymentStatus`: `Pending`, `Paid`, `Failed`. **Cash on delivery only** — `Paid` only after cash is actually collected.
- `PaymentMethod`: numeric enum (`PaymentMethod`). **`0 = CashOnDelivery`** is the only value in the MVP. Exposed as a number on the wire (no `JsonStringEnumConverter`); the enum exists so an electronic method is later added as a new value, not a refactor.
- `DeliveryType`: `Asap`, `Scheduled`. `PricingType`: `Fixed`, `Weighed`.
- `ProductUnit` / `ActorType`: numeric enums, same rule — see the Catalog (§2) and Orders (§4/§6) sections.

---

## 1. Identity / Auth — `api/v1/identity` (15 endpoints)

> **Phone-first customer auth (2026-12-19).** The customer app is phone-first and OTP-free: it
> starts from the phone alone (§1.15 `check-phone`), then either asks for the password (§1.3
> `login`) or registers (§1.1 `register`) and signs in in the same response. Nothing in the
> customer UI requires an OTP. `verify-phone` (1.2), `forgot-password` (1.6) and `reset-password`
> (1.7) stay in place for future use, but **password reset is currently staff-assisted** — there
> is no self-service reset without an OTP; the customer UI shows "نسيت كلمة المرور؟ كلمنا" instead.

### 1.1 POST `/api/v1/identity/register` — Public
Creates a customer account and **signs it in immediately** — no OTP is generated or sent.
- **Request body — `RegisterRequest`:**
  - `Phone: string` — required, valid Egyptian mobile.
  - `Password: string` — required, min 8 chars, no other complexity rule.
  - `Name: string?` — **optional**; trimmed when supplied. When omitted (or blank) the account is created without a name and checkout collects it later.
  - `Username: string?` — optional; if provided, trimmed length 3–20.
- **Rules:** if a guest row already exists with that phone, it is converted in place (same Id, `IsGuest = false`), so the guest's past orders stay linkable. If a registered (non-guest) account exists → error. A phone already owned by an **Admin/Staff** account is also rejected (`PHONE_ALREADY_REGISTERED`) — otherwise a same-phone customer row would shadow the admin on the shared login (customers are matched first) and lock the admin out. Username must be unique (case-insensitive). The new account starts with `IsPhoneVerified = false` — the column is kept for a possible future verification feature, but it gates nothing today (no verification is faked).
- **Response:** **201**, `Data = IdentityTokenDto { AccessToken: string, RefreshToken: string, ExpiresInSeconds: int }` (same shape as login, `ExpiresInSeconds` = 3600), `Message: "تم إنشاء الحساب وتسجيل الدخول"`.
- **Errors:** 400 `VALIDATION_ERROR` (bad phone/password/username); 409 `PHONE_ALREADY_REGISTERED` ("رقم الهاتف مسجل بالفعل"); 409 `CONFLICT` ("اسم المستخدم مستخدم بالفعل").

### 1.2 POST `/api/v1/identity/verify-phone` — Public *(future use — not used by the customer UI)*
Confirms the phone with the registration OTP. Kept in place for a possible future verification feature; the phone-first flow never calls it.
- **Request body — `VerifyPhoneRequest`:** `Phone: string` (required, Egyptian mobile); `Code: string` (required, exactly 6 digits, regex `^[0-9]{6}$`).
- **Rules:** looks up a registered (non-guest) account by phone. OTP is single-use; max 5 wrong attempts, then the code is burned. Expired OTP is a different error from wrong OTP. Since `register` no longer issues an OTP, there is normally no code to verify.
- **Response:** **200**, no `Data` field, `Message: "تم تأكيد رقم الهاتف"`.
- **Errors:** 400 `VALIDATION_ERROR` (bad phone); 404 `NOT_FOUND` ("الحساب غير موجود"); 400 `OTP_INVALID` ("رمز التحقق غير صحيح" — wrong code, no code found, or attempts exhausted); 400 `OTP_EXPIRED` ("انتهت صلاحية رمز التحقق").

### 1.3 POST `/api/v1/identity/login` — Public
Logs in a customer (phone or username) or an admin/staff user (phone only) and issues tokens.
- **Request body — `LoginRequest`:** `Login: string` (required — phone in any accepted Egyptian format, or username; username match is case-insensitive); `Password: string` (required, non-empty).
- **Rules:** if `Login` parses as an Egyptian mobile, it looks up a registered customer by phone, else an admin by phone; otherwise looks up a customer by username. Admin must be `IsActive` and role `Admin` or `Staff`. Lockout: 5 failed attempts → locked 15 minutes (same error as wrong password). The phone-verified check has been **removed** — an account created under the old OTP regime (unverified, never verified) can log in normally; `IsPhoneVerified` is kept but gates nothing. Successful login clears the failed-attempt record and stores a refresh token.
- **Response:** **200**, `Data = IdentityTokenDto { AccessToken: string, RefreshToken: string, ExpiresInSeconds: int }` — `ExpiresInSeconds` is **3600** (1 hour). Token `role` claim is `Customer` for customers, `Admin`/`Staff` for admins. `Message: "تم تسجيل الدخول بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (empty login/password); 401 `INVALID_CREDENTIALS` ("بيانات الدخول غير صحيحة" — wrong password, unknown login, inactive admin, or locked out).
- **Frontend note:** this endpoint is **shared** — it also returns `Admin`/`Staff` tokens. The customer app refuses such a session client-side (drops the tokens, shows "الحساب ده حساب إدارة — استخدم لوحة التحكم") and its guards require the `Customer` role; the admin app is unaffected.

### 1.4 POST `/api/v1/identity/refresh` — Public
Rotates a refresh token and issues a new token pair.
- **Request body — `RefreshTokenRequest`:** `RefreshToken: string` (required, non-empty).
- **Rules:** rotation — old refresh token is revoked and linked to the new one (`ReplacedByTokenHash`); reusing a revoked token revokes the entire token family. Expired tokens are revoked on use. The token owner must still be active (customer: registered, has a password; admin: active, role `Admin`/`Staff`).
- **Response:** **200**, `Data = IdentityTokenDto { AccessToken, RefreshToken, ExpiresInSeconds: 3600 }`, `Message: "تم تجديد الجلسة بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (empty token); 401 `UNAUTHORIZED` ("رمز التجديد غير صالح" — unknown, revoked, expired, or owner-inactive token).

### 1.5 POST `/api/v1/identity/logout` — `[Authorize]` (any role)
Revokes all active refresh tokens for the caller. No body.
- **Response:** **200**, no `Data` field, `Message: "تم تسجيل الخروج بنجاح"`.
- **Errors:** 401 `UNAUTHORIZED` ("يلزم تسجيل الدخول") if the `sub`/`role` claims are missing or unparseable. Does not revoke the access token itself — it stays valid until its 1-hour expiry.

### 1.6 POST `/api/v1/identity/forgot-password` — Public *(future use — password reset is currently staff-assisted)*
Requests a password-reset OTP. **Always returns success** to avoid leaking whether a phone is registered.
- **Request body — `ForgotPasswordRequest`:** `Phone: string` (required, Egyptian mobile).
- **Rules:** if the phone is invalid, or no registered customer / active admin has it, it still returns success and sends nothing. If the phone belongs to a customer, the customer gets the OTP; otherwise an active admin with that phone gets it. OTP purpose is `PasswordReset`, 10-minute lifetime. An OTP-send failure is swallowed and logged (still returns success).
- **Response:** **200**, no `Data` field, `Message: "إذا كان الرقم مسجلاً فسيتم إرسال رمز استعادة كلمة المرور"`.
- **Errors:** 400 `VALIDATION_ERROR` (bad phone format). No other error is surfaced.

### 1.7 POST `/api/v1/identity/reset-password` — Public *(future use — password reset is currently staff-assisted)*
Resets the password with the reset OTP. Revokes all of the user's refresh tokens (forces re-login everywhere).
- **Request body — `ResetPasswordRequest`:** `Phone: string` (required, Egyptian mobile); `Code: string` (required, exactly 6 digits); `NewPassword: string` (required, min 8 chars).
- **Rules:** OTP purpose is `PasswordReset` (a registration OTP will not work). Works for customers and active admins.
- **Response:** **200**, no `Data` field, `Message: "تم تحديث كلمة المرور بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (bad phone or password); 400 `OTP_INVALID`; 400 `OTP_EXPIRED`; 404 `NOT_FOUND` ("الحساب غير موجود" — valid OTP but no account found; edge case).

### 1.8 GET `/api/v1/identity/addresses` — `[Authorize(Roles = "Customer")]`
Lists the caller's addresses, paged, ordered by Id ascending.
- **Query:** `page` (default 1), `pageSize` (default 30, max 100).
- **Response:** **200**, paged `AddressDto { Id: int, ZoneId: int, Details: string, Label: string?, IsDefault: bool }`, `Message: "تم جلب العناوين بنجاح"`.
- **Errors:** 401 `UNAUTHORIZED` (bad claims); 404 `NOT_FOUND` ("الحساب غير موجود"); 403 `FORBIDDEN` ("هذه الخدمة متاحة للحسابات المسجلة فقط" — guest account).

### 1.9 POST `/api/v1/identity/addresses` — `[Authorize(Roles = "Customer")]`
Adds an address. **Max 5 addresses per customer.**
- **Request body — `CreateAddressRequest`:** `ZoneId: int` (required, > 0); `Details: string` (required, non-empty; trimmed); `Label: string?` (optional; blank becomes `null`); `IsDefault: bool` (default false).
- **Rules:** zone must exist **and** be active, else error. Max 5 addresses → 409. If `IsDefault = true`, all other addresses of the customer lose default status. `Details` is trimmed server-side.
- **Response:** **201**, `Data = AddressDto`, `Message: "تم إضافة العنوان بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (ZoneId ≤ 0 or empty Details; or zone missing/inactive — "المنطقة غير موجودة أو غير نشطة"); 404 `NOT_FOUND` (customer row missing); 403 `FORBIDDEN` (guest); 409 `ADDRESS_LIMIT_REACHED` ("وصلت إلى الحد الأقصى للعناوين").

### 1.10 PUT `/api/v1/identity/addresses/{id:int}` — `[Authorize(Roles = "Customer")]`
Full update of one of the caller's addresses. Path `id: int` (address id).
- **Request body — `UpdateAddressRequest`:** same shape as create — `ZoneId: int` (> 0), `Details: string` (non-empty), `Label: string?`, `IsDefault: bool`. Full replacement: all fields are validated as on create.
- **Rules:** address must belong to the caller. Same zone-active check as create. `IsDefault = true` clears default on the caller's other addresses.
- **Response:** **200**, `Data = AddressDto`, `Message: "تم تحديث العنوان بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (bad fields or inactive/missing zone); 404 `NOT_FOUND` ("العنوان غير موجود" — also when the address belongs to someone else); 403 `FORBIDDEN` (guest).

### 1.11 DELETE `/api/v1/identity/addresses/{id:int}` — `[Authorize(Roles = "Customer")]`
Deletes one of the caller's addresses. Path `id: int`.
- **Rules:** address must belong to the caller. If the deleted address was the default, the caller's lowest-Id remaining address is automatically promoted to default.
- **Response:** **200**, no `Data` field, `Message: "تم حذف العنوان بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("العنوان غير موجود" — also when it belongs to someone else); 403 `FORBIDDEN` (guest).

### 1.12 POST `/api/v1/identity/link-past-orders` — `[Authorize(Roles = "Customer")]`
Links the caller's past guest orders (placed with the same phone before registering) to the account. No body.
- **Rules:** only a guest row is refused; a registered account no longer needs a verified phone (the check was removed with the phone-first change). In practice a guest row from the same phone is already converted in place by `register` (§1.1), so its past orders are linkable without an extra call.
- **Response:** **200**, `Data = LinkedGuestOrdersDto { LinkedCount: int }`, `Message: "تم ربط الطلبات السابقة بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("الحساب غير موجود"); 403 `FORBIDDEN` ("يجب تأكيد رقم الهاتف للحساب المسجل" — guest account).

### 1.13 GET `/api/v1/identity/me` — `[Authorize(Roles = "Customer")]`
Returns the logged-in customer's own profile. No body, no query.
- **Response:** **200**, `Data = CustomerProfileDto { Id: int, Name: string, Phone: string, Username: string?, IsPhoneVerified: bool, DefaultAddressId: int? }` (`DefaultAddressId` = the caller's address flagged `IsDefault`, else `null`), `Message: "تم جلب بيانات الحساب بنجاح"`.
- **Errors:** 401 `UNAUTHORIZED` ("يلزم تسجيل الدخول" — missing/invalid token, or a non-integer `sub` claim); 403 `FORBIDDEN` (guest account); 404 `NOT_FOUND` (the account no longer exists).
- **Frontend note:** this closes the old A1.4 gap — the customer app no longer has to decode JWT claims to show the profile.

### 1.14 GET `/api/v1/identity/orders` — `[Authorize(Roles = "Customer")]`
Lists the caller's own order history (newest first, same ordering as the admin list).
- **Query:** `page` (default 1), `pageSize` (default 30, max 100).
- **Response:** **200**, `Data = PagedResponse<OrderListItemDto>` — the **same item shape as §6.1** (`OrderNumber: string`, `CustomerName: string`, `CustomerPhone: string`, `Status: OrderStatus`, `DeliveryType: DeliveryType`, `Total: decimal`, `CreatedAt: DateTime`, `ScheduledFor: DateTime?`), `Message: "تم جلب طلباتك بنجاح"`.
- **Errors:** 401 `UNAUTHORIZED` ("يلزم تسجيل الدخول"); 403 `FORBIDDEN` (guest account); 404 `NOT_FOUND` (the account no longer exists).
- **Frontend note:** this closes the old A1.3 gap — order history no longer requires a new backend endpoint.

### 1.15 POST `/api/v1/identity/check-phone` — Public (anonymous), rate-limited
Phone-first auth step 1: reports whether a **registered (non-guest) account** already uses this phone, so the customer app can branch to the password step or the register step. Added 2026-12-19.
- **Request body — `CheckPhoneRequest`:** `Phone: string` (required, valid Egyptian mobile — `01…` / `+20…` / `0020…`, normalized as elsewhere).
- **Rules:** a guest row is **not** an account — a phone that only has a guest row answers `Exists: false` (the register step then converts that row in place). A phone owned by an **Admin/Staff** account answers `Exists: true` (it is a registered account that can sign in via §1.3), so the customer app shows the password step and then refuses the non-customer session client-side instead of letting `register` create a same-phone customer. Returns only the boolean; it never returns a name or any account data before the password is entered.
- **Rate limiting:** throttled **per client IP — 30 requests / 1 minute** (fixed window) so it cannot be used as a phone-enumeration oracle at scale. Over the limit → **429** with `Errors = ["RATE_LIMITED: محاولات كثيرة، جرّب تاني بعد شوية"]`. This is the same mitigation family as login lockout (§1.3), not a replacement for it.
- **Response:** **200**, `Data = CheckPhoneResponse { Exists: bool }`, `Message: "تم التحقق من رقم الهاتف"`.
- **Errors:** 400 `VALIDATION_ERROR` ("رقم الهاتف المصري غير صحيح"); 429 `RATE_LIMITED` (throttled).

---

## 2. Catalog — `api/v1/catalog` + `api/v1/admin/catalog/products` + `api/v1/admin/uploads` (18 endpoints)

`PricingType` enum: `Fixed`, `Weighed`. **Preset weighed packs:** 0.25 / 0.5 / 1 / 2 kg; a weighed product **also** accepts a customer-requested custom amount within `MinWeightKg`–`MaxWeightKg` (see §3.2).
`ProductUnit` enum (numeric on the wire, no `JsonStringEnumConverter`): **`0 = Piece`, `1 = Kg`, `2 = Liter`, `3 = Pack`**. The Arabic labels are rendered by the frontend (`Piece → قطعة`, `Kg → كجم`, `Liter → لتر`, `Pack → عبوة`); the wire value is always the number. Undefined numeric values are rejected with `VALIDATION_ERROR`.
`ProductDto { Id: int, CategoryId: int, CategoryNameAr: string, NameAr: string, NameEn: string?, Description: string?, ImageUrl: string?, PricingType: PricingType, Unit: ProductUnit, PricePerUnit: decimal, IsActive: bool, IsAvailable: bool, IsFeatured: bool, DiscountPercent: decimal?, DiscountedPrice: decimal?, WeightOptions: ProductWeightOptionDto[], MinWeightKg: decimal?, MaxWeightKg: decimal? }`, where `ProductWeightOptionDto = { WeightKg: decimal, IsActive: bool, EstimatedPrice: decimal }` (`EstimatedPrice = effective per-kg price × WeightKg`, computed server-side; final price is fixed at packing on actual weight). Only active weight options are returned, ordered by weight ascending. **Prices are calculated in the backend only — the frontend must never compute prices itself.**
`IsFeatured` / `DiscountPercent` / `DiscountedPrice` were added by PR #5. `DiscountedPrice` is the server-computed discounted **per-unit** price — `round(PricePerUnit × (100 − DiscountPercent) / 100, 2, AwayFromZero)` — and is `null` when the product has no discount. The customer app must display `DiscountedPrice` as returned and never recompute it. **Discount consistency (fixed in `feature/categories-and-ui`):** `WeightOptions[].EstimatedPrice` and the cart/order estimate were previously built from the **undiscounted** `PricePerUnit`; both now use the discounted per-kg price (`DiscountedPrice ?? PricePerUnit`), so a weighed product's pack estimate and its cart line total agree with `DiscountedPrice`. The order snapshot's `UnitPriceSnapshot` also stores the discounted unit price.
`MinWeightKg` / `MaxWeightKg` (added in `feature/categories-and-ui`) are the bounds for a **customer-requested custom weight** (weighed products). Either may be `null`; the effective default is **0.1 kg min / 10 kg max** (see `CatalogRules.DefaultMinWeightKg` / `DefaultMaxWeightKg`). They are writable via §2.6.
`CategoryDto { Id: int, NameAr: string, NameEn: string?, ImageUrl: string?, ParentId: int?, SortOrder: int, IsActive: bool, ProductCount: int }`. `ImageUrl` is optional (nullable) and, when present, is an absolute http/https URL. `ProductCount` is the number of **active** products in the category (`Product.IsActive`), computed in the query — it is `0` for a category with no active products and is unaffected by product availability. `ProductCount`/`ImageUrl` were added by the categories-page work (PR: `feature/categories-and-ui`).
Note: the controller's doc comment says admin endpoints are "admin-only … until JWT auth lands", but the code **does** carry `[Authorize(Roles = "Admin,Staff")]` on all write endpoints. GET endpoints have no `[Authorize]` — fully public. Catalog has **no FluentValidation validators** (`CatalogValidators.cs` does not exist); all Catalog validation is inline in `CatalogService`.

**Product search (added 2026-12-30, branch `feature/search`).** Products now carry a folded `SearchName` column (`Product.SearchName`) that mirrors `NameAr` through one shared Arabic normalizer, used for **both stored names and incoming queries**: `ة → ه`, `ى → ي`, `إ/أ/آ → ا`, diacritics and tatweel stripped, whitespace collapsed, Latin lower-cased. The column and a GIN `pg_trgm` trigram index are created by migration `AddProductSearchName`, which also backfills every existing row. Search is server-side only (the client must never download the catalog and filter locally).
- **Matching** is multi-word **AND**, order-independent: each normalized query word must appear in the product's `SearchName` either as a substring or within a trigram `word_similarity` threshold (typos). A query shorter than **2 characters after normalization** returns an **empty success** (never an error).
- **Ranking** (best first): tier 1 = a word starts with the query (prefix), tier 2 = query is a substring, tier 3 = trigram/typo. Inside a tier, order is popularity (non-cancelled order-line count — same definition as §2.10) or the requested sort, then available before unavailable, then name.
- `«جبنه رومى»`, `«جبنة رومي»` and `« جبنة  رومي »` all return the same rows.

### 2.1 GET `/api/v1/catalog/categories` — Public
Lists categories, ordered by `SortOrder` then `NameAr`.
- **Query:** `page` (default 1), `pageSize` (default 30, max 100), `includeInactive: bool` (default `false` — when false, only `IsActive` categories are returned).
- **Response:** **200**, paged `CategoryDto` (`ImageUrl` + `ProductCount` now included), `Message: "تم جلب التصنيفات بنجاح"`.
- **Errors:** none defined in code.

### 2.2 POST `/api/v1/catalog/categories` — `[Authorize(Roles = "Admin,Staff")]`
Creates a category. New categories are always created `IsActive = true`.
- **Request body — `CreateCategoryRequest`:** `NameAr: string` (required, non-empty — checked in service); `NameEn: string?` (optional; blank becomes `null`); `ImageUrl: string?` (optional; when provided it must be an absolute http/https URL, otherwise 400 `VALIDATION_ERROR`); `ParentId: int?` (optional; if given, the parent category must exist); `SortOrder: int`.
- **Response:** **201**, `Data = CategoryDto` (`ImageUrl` + `ProductCount` included), `Message: "تم إنشاء التصنيف بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` ("Category name (Arabic) is required." / "Image URL must be an absolute http or https URL."); 404 `NOT_FOUND` ("التصنيف الأب غير موجود" — parent id does not exist).

### 2.3 GET `/api/v1/catalog/products` — Public
Lists products. With **no** new parameter sent the behaviour is exactly as before (ordered by category `SortOrder` then product `NameAr`). The optional search/filter parameters below power the **in-category search + filter chips**.
- **Query:** `page` (default 1), `pageSize` (default 30, max 100), `categoryId: int?` (optional filter), `includeUnavailable: bool` (default `false` — when false, only products with `IsActive && IsAvailable` are returned).
- **In-category search / filter params (all optional):**
  - `q: string?` — the search term (see the normalization/matching/ranking rules above).
  - `sort: ProductSort?` — numeric: **`0 = popular` (default)**, `1 = priceAsc`, `2 = priceDesc`. Ranking/price is server-side.
  - `availableOnly: bool?` — `true` → only available products; `false` → all active products (admin-style); omitted → legacy `includeUnavailable` behaviour.
  - `pricingType: PricingType?` — numeric: `0 = Fixed`, `1 = Weighed`.
- **Legacy alias:** `search: string?` is kept as an alias of `q` (the admin/browse pages already send it); `q` wins when both are present.
- **Behaviour:** with `q`, the same normalization / matching / ranking used by §2.17–§2.18 is applied **scoped to the selected category** — one shared implementation, no duplicated query logic. A `q` shorter than 2 characters (after normalization) returns an **empty success**. Clearing `q` restores the full list. No client-side filtering.
- **Response:** **200**, paged `ProductDto`, `Message: "تم جلب المنتجات بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** the customer app should call this with `includeUnavailable` omitted/false; `includeUnavailable = true` is the admin view. The category page sends `categoryId` + `q`/`sort`/`availableOnly`/`pricingType` and updates the grid in place.

### 2.4 GET `/api/v1/catalog/products/{id:int}` — Public
Gets one product by id. Path `id: int`. Query `includeUnavailable: bool` (default `false`).
- **Rules:** when `includeUnavailable = false`, an existing but inactive or unavailable product returns 404 (same as a missing product).
- **Response:** **200**, `Data = ProductDto`, `Message: "تم جلب المنتج بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("المنتج غير موجود").

### 2.5 POST `/api/v1/catalog/products` — `[Authorize(Roles = "Admin,Staff")]`
Creates a product. New products are created `IsActive = true`, `IsAvailable = true`.
- **Request body — `CreateProductRequest`:** `CategoryId: int`, `NameAr: string`, `NameEn: string?`, `Description: string?`, `ImageUrl: string?`, `PricingType: PricingType` (`Fixed`/`Weighed`), `Unit: ProductUnit` (numeric: `0`=Piece / `1`=Kg / `2`=Liter / `3`=Pack), `PricePerUnit: decimal`, `WeightKgOptions: decimal[]` (list of preset weights; only used when `PricingType = Weighed`).
- **Validation (inline in service, all → 400 `VALIDATION_ERROR`, `Message: "بيانات الطلب غير صحيحة"`):** `NameAr` non-empty; `Unit` must be a defined `ProductUnit` value ("Unit value is invalid."); `PricePerUnit > 0`; if `Weighed`: at least one weight option, no duplicates, every weight must be one of 0.25/0.5/1/2; if `Fixed`: `WeightKgOptions` must be empty ("Fixed-price products do not have weight options.").
- **Rules:** category must exist and be active. Weight options are only stored for weighed products (duplicates are de-duplicated server-side).
- **Response:** **201**, `Data = ProductDto`, `Message: "تم إنشاء المنتج بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (see validation list above); 404 `NOT_FOUND` ("التصنيف غير موجود"); 409 `CONFLICT` ("لا يمكن إضافة المنتج إلى تصنيف غير نشط").

### 2.6 PUT `/api/v1/catalog/products/{id:int}` — `[Authorize(Roles = "Admin,Staff")]`
Updates a product. **Does not change** pricing type, weight options, category, or availability — use the dedicated endpoints for those.
- **Request body — `UpdateProductRequest`:** `NameAr: string`, `NameEn: string?`, `Description: string?`, `ImageUrl: string?`, `Unit: ProductUnit` (numeric `ProductUnit`), `PricePerUnit: decimal`, `IsActive: bool`, `MinWeightKg: decimal? = null`, `MaxWeightKg: decimal? = null`. (No `CategoryId`, no `PricingType`, no `IsAvailable`.)
- **Validation (inline, → 400 `VALIDATION_ERROR`):** `NameAr` non-empty; `Unit` must be a defined `ProductUnit` value ("Unit value is invalid."); `PricePerUnit > 0`; if provided, `MinWeightKg`/`MaxWeightKg` must be `> 0` and `MinWeightKg ≤ MaxWeightKg`. Null keeps the default custom-weight bounds (0.1 / 10 kg).
- **Response:** **200**, `Data = ProductDto`, `Message: "تم تحديث المنتج بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR`; 404 `NOT_FOUND` ("المنتج غير موجود").

### 2.7 PATCH `/api/v1/catalog/products/{id:int}/availability` — `[Authorize(Roles = "Admin,Staff")]`
Manual availability toggle — **the only availability mechanism in the MVP** (no inventory/stock).
- **Request body — `SetAvailabilityRequest`:** `IsAvailable: bool`.
- **Response:** **200**, `Data = ProductDto` (full product with updated `IsAvailable`), `Message: "تم تحديث حالة توفر المنتج بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("المنتج غير موجود").

### 2.8 PUT `/api/v1/catalog/products/{id:int}/weight-options` — `[Authorize(Roles = "Admin,Staff")]`
Replaces the whole set of preset weight packs for a weighed product.
- **Request body — `SetWeightOptionsRequest`:** `WeightKgOptions: decimal[]`.
- **Rules:** only for `Weighed` products. The entire existing set is deleted and replaced (no free-form weights — preset packs 0.25/0.5/1/2 only).
- **Response:** **200**, `Data = ProductDto`, `Message: "تم تحديث أوزان المنتج بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("المنتج غير موجود"); 400 `VALIDATION_ERROR` ("Weight options apply only to weighed products."; or at least one option required / no duplicates / preset packs only).

### 2.9 GET `/api/v1/catalog/products/featured` — Public
Featured list for the customer app's **Featured** rail — admin-chosen products (set via §2.14).
- **Query:** `page` (default 1), `pageSize` (default 30, max 100).
- **Filter:** `IsActive && IsFeatured`. **`IsAvailable` is deliberately NOT filtered** — an admin can feature a temporarily unavailable product, so the client must still respect each item's `IsAvailable` (the customer card shows it as unavailable).
- **Order:** `UpdatedAt ?? CreatedAt` desc, then `Id` desc.
- **Response:** **200**, paged `ProductDto`, `Message: "تم جلب المنتجات المميزة بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** the "show at most 30" rule is the **client's** cap (`pageSize=30`); the endpoint itself has no such limit.

### 2.10 GET `/api/v1/catalog/products/most-requested` — Public
"Most Requested" list for the customer app's rail — ranked from **real orders**.
- **Query:** `page` (default 1), `pageSize` (default 30, max 100).
- **Ranking:** only `IsActive` products, ordered by how many order lines reference the product across orders whose `Status != Cancelled`, then `NameAr`, then `Id`. (Computed in the database query — there is no stored popularity counter.)
- **Response:** **200**, paged `ProductDto`, `Message: "تم جلب المنتجات الأكثر طلباً بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** the ranking and the underlying counts are **server-side only** — the client must never display or recompute them. The "show at most 20" rule is the client's cap (`pageSize=20`).

### 2.11 GET `/api/v1/catalog/products/offers` — Public
"Today's Offers" list for the customer app's rail — products that currently carry a discount (set via §2.15).
- **Query:** `page` (default 1), `pageSize` (default 30, max 100).
- **Filter:** `IsActive && DiscountPercent.HasValue && DiscountPercent > 0`.
- **Order:** `DiscountPercent` desc, then `NameAr`, then `Id`.
- **Response:** **200**, paged `ProductDto`, `Message: "تم جلب العروض بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** display the server-computed `DiscountedPrice` from each item **exactly as returned** — never compute the discount client-side. Because `ProductDto` is shared, every other list (§2.3, §2.9, §2.10) also returns `DiscountPercent`/`DiscountedPrice` for discounted products, so a single card component can render the offer price everywhere.

### 2.12 PUT `/api/v1/catalog/categories/{id:int}` — `[Authorize(Roles = "Admin,Staff")]`
Updates a category's names and (optional) image. Path `id: int`. (Categories can only be renamed / re-imaged — no parent/sort change here.)
- **Request body — `UpdateCategoryRequest`:** `NameAr: string`, `NameEn: string?` (blank is stored as `null`), `ImageUrl: string?` (optional; send `null`/omit to clear; when provided it must be an absolute http/https URL).
- **Response:** **200**, `Data = CategoryDto` (`ImageUrl` + `ProductCount` included), `Message: "تم تحديث التصنيف بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` ("Category name (Arabic) is required." / "Image URL must be an absolute http or https URL."); 404 `NOT_FOUND` ("التصنيف غير موجود").
- **Frontend note:** closes the old A1.7 gap (category rename) and lets the admin app set / clear the category image.

### 2.13 PATCH `/api/v1/catalog/categories/{id:int}/active` — `[Authorize(Roles = "Admin,Staff")]`
Activates/deactivates a category. Path `id: int`.
- **Request body — `SetActiveRequest`:** `IsActive: bool` — must always be sent explicitly (see A3.7).
- **Response:** **200**, `Data = CategoryDto`, `Message: "تم تحديث حالة التصنيف بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("التصنيف غير موجود").
- **Frontend note:** closes the old A1.7 gap (hide a category).

### 2.14 PATCH `/api/v1/admin/catalog/products/{id:int}/featured` — `[Authorize(Roles = "Admin,Staff")]`
Sets the admin-chosen `IsFeatured` flag that drives §2.9.
- **Request body — `SetFeaturedRequest`:** `IsFeatured: bool`.
- **Response:** **200**, `Data = ProductDto` (full product with the updated flag), `Message: "تم تحديث حالة تميز المنتج بنجاح"`.
- **Errors:** 404 `NOT_FOUND` ("المنتج غير موجود").
- **Note the prefix:** this lives in a **separate controller** with class-level `[Authorize(Roles = "Admin,Staff")]` and the route **`api/v1/admin/catalog/products`** — it is *not* under `api/v1/catalog`.

### 2.15 PATCH `/api/v1/admin/catalog/products/{id:int}/offer` — `[Authorize(Roles = "Admin,Staff")]`
Sets or clears a product's discount, which drives §2.11 and `DiscountedPrice` everywhere.
- **Request body — `SetOfferRequest`:** `DiscountPercent: decimal?` — send `null` to clear the offer.
- **Validation:** the value must be `0 ≤ DiscountPercent ≤ 100` (FluentValidation validator wired on the controller; the service also guards it) → otherwise 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = ProductDto` (with `DiscountPercent` and the recomputed `DiscountedPrice`), `Message: "تم تحديث عرض المنتج بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` ("Discount percent must be between 0 and 100."); 404 `NOT_FOUND` ("المنتج غير موجود").

### 2.16 POST `/api/v1/admin/uploads/image` — `[Authorize(Roles = "Admin,Staff")]`
Uploads one image file and returns the public URL to store in a product's or category's `ImageUrl` (§2.2/§2.5/§2.6/§2.12). Added 2026-12-22 (branch `feature/admin-dashboard`) so a new/edited product or category can get an image **either by uploading a file** (stored in the platform's own Supabase Storage bucket) **or by pasting an external URL** — both end up as the same `ImageUrl` string, so `Product.ImageUrl` / `Category.ImageUrl` stay plain nullable strings and the create/update contracts do not change (no migration, no backfill; seeded/external URLs are untouched).
- **Request:** `multipart/form-data` with **exactly one file field named `file`** — no other fields.
- **Validation:** the bytes must be a real **JPEG, PNG or WebP** image (sniffed from content, **not** the file extension or the declared content-type); max **5 MB** (5 242 880 bytes). Anything else → 400 `VALIDATION_ERROR` with an Arabic message.
- **Processing:** auto-oriented (EXIF rotation applied), resized to fit **800 × 800** keeping aspect ratio and **never upscaled**, EXIF stripped, re-encoded as **WebP** (quality 80). The stored object is therefore always `image/webp` and at most 800×800.
- **Storage:** uploaded to Supabase Storage (REST API) under the **`products/`** prefix with a random object name — `<GUID>.webp`.
- **Response:** **200**, `Data = { Url: string }` — the public URL of the stored object (the value to write into `ImageUrl`), `Message: "تم رفع الصورة بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` (no file — "اختار صورة الأول."; oversize — "حجم الصورة أكبر من ٥ ميجابايت."; not an image — "الملف مش صورة صالحة. المسموح: JPEG أو PNG أو WebP."); 401 (missing token) / 403 `FORBIDDEN` (non-admin/staff token); 502 `UPLOAD_FAILED` ("تعذّر رفع الصورة، حاول تاني بعد شوية." — the storage call failed); **503 `UPLOAD_NOT_CONFIGURED`** ("رفع الصور غير مفعّل حاليًا") when storage is not configured.
- **Configuration:** `Storage:SupabaseUrl`, `Storage:SupabaseServiceKey`, `Storage:Bucket` — supplied via user-secrets / environment variables and **never committed** (`appsettings.json` holds empty placeholders only). The service-role key is used **server-side only** and never reaches the client, logs, or error messages.
- **Frontend note:** storage may legitimately be unconfigured (503 from this endpoint); the **paste-an-external-URL** option must keep working everywhere, and the endpoint must never crash when unconfigured.

### 2.17 GET `/api/v1/catalog/products/search/suggest` — Public
Instant-search dropdown for the **global search screen**. Added 2026-12-30 (`feature/search`).
- **Query:** `q: string?`. A query shorter than **2 characters after normalization** returns an **empty success** (`Data = []`), never an error.
- **Matching/ranking:** identical to §2.18 (normalization, multi-word AND, prefix > substring > typo, popularity/availability/name).
- **Cap:** the **top 8** matches as a slim DTO — `SearchSuggestDto { Id: int, NameAr: string, ImageUrl: string?, PricePerUnit: decimal, Unit: ProductUnit, PricingType: PricingType, IsAvailable: bool, CategoryName: string }`. This is deliberately **not** `ProductDto` (no weight options / description); the full card is fetched from §2.3/§2.4 when the shopper adds the item.
- **Response:** **200**, `Data = SearchSuggestDto[]`, `Message: "تم جلب الاقتراحات بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** drives the dropdown under the search input; debounce client-side (~250 ms) and never let a stale response overwrite a newer one.

### 2.18 GET `/api/v1/catalog/products/search` — Public
**Global** full search across the whole catalog — the search screen's "see all results" path. Added 2026-12-30 (`feature/search`).
- **Query:** `page` (default 1), `pageSize` (default 30, max 100), `q: string?`. A `q` shorter than **2 characters after normalization** returns an **empty success page** (`TotalCount = 0`).
- **Scope:** `IsActive` products only (unavailable products are kept but ranked below available ones in the same tier).
- **Matching/ranking:** the shared search implementation — Arabic-normalized, multi-word **AND** (order-independent), tiers prefix > substring > trigram/typo, then popularity → availability → name.
- **Response:** **200**, paged `ProductDto` (the standard card DTO — see §2.3), `Message: "تم البحث بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** reuse the same product card + add/stepper control as the category grid so adding from search behaves exactly like adding from a card (including weighed products). All matching is server-side; never download and filter the catalog client-side.

### 2.19 Summary of the search surface
| Endpoint | Purpose | DTO |
|---|---|---|
| §2.17 `GET /catalog/products/search/suggest?q=` | dropdown, top 8 | slim `SearchSuggestDto` |
| §2.18 `GET /catalog/products/search?q=&page=` | global "see all results" | paged `ProductDto` |
| §2.3 `GET /catalog/products?categoryId=&q=&sort=&availableOnly=&pricingType=&page=` | in-category search + filters (no new endpoint) | paged `ProductDto` |

All three share one server-side search implementation (`CatalogService` + `ArabicTextNormalizer`). Public, same rate-limiting posture as the other catalog reads.

---

## 3. Cart — `api/v1/cart` (5 endpoints)

**Auth pattern:** both Cart and Orders controllers are class-level `[AllowAnonymous]`, but they run a private `TryGetCustomerId`: unauthenticated → guest mode (`customerId = null`, identified by `?phone`); authenticated with `role == "Customer"` and an integer `sub` claim → `customerId` from the token; authenticated with any other role (e.g. Admin/Staff) or a non-integer `sub` → **403 `FORBIDDEN`** ("ليس لديك صلاحية لتنفيذ هذا الإجراء").
`CartDto { Items: CartItemDto[], EstimatedTotal: decimal, ContainsWeighedItems: bool, EstimateNotice: string? }`. `CartItemDto { Id, ProductId, ProductName, PricingType (Fixed|Weighed), PricePerUnit, Quantity, WeightKg: decimal?, ItemNote: string?, EstimatedLineTotal, SelectionMode (Piece=0|Weight=1|Amount=2), SelectionUnitValue: decimal, TotalWeightKg: decimal?, MaxWeightKg: decimal? }`. If any item is weighed, `EstimateNotice = "أسعار المنتجات الموزونة تقديرية، ويُحدد السعر النهائي بعد تسجيل الوزن الفعلي عند التجهيز"`.
**Selection metadata (added 2026-12-27, branch `feature/admin-dashboard`):** every cart line now remembers **how** the customer picked it, so the client renders weight/amount without deriving money from `WeightKg × PricePerUnit`. `SelectionMode` is a numeric enum serialized like the rest: **`Piece = 0`, `Weight = 1`, `Amount = 2`**. `SelectionUnitValue` is the unit the shopper chose — `1` for a piece, the chosen **kg** in weight mode (e.g. `0.25`), the chosen **EGP** in amount mode (e.g. `50`). `TotalWeightKg` is the whole line's weight (`WeightKg × Quantity`; `null` for a piece line) and `MaxWeightKg` is the product's cap for a weighed line, so the client can cap `+` without a second lookup. **Legacy lines** (created before this migration, so with `SelectionMode`/`SelectionUnitValue` `NULL` in the DB) are projected from their existing fields rather than crashing: a weighed line (`PricingType = Weighed`) reads back as `SelectionMode = Weight` with `SelectionUnitValue = WeightKg`, and a fixed line reads back as `SelectionMode = Piece` with `SelectionUnitValue = 1`. The stored columns are nullable and additive — old carts keep working unchanged.
All DTOs live in `src/MarketPlatform.Application/Ordering/OrderingDtos.cs` — there are **no** separate `CartDtos.cs`, `CheckoutDtos.cs`, or `OrderDtos.cs` files.

### 3.1 GET `/api/v1/cart?phone={phone}` — Public (guest via `?phone`, or logged-in Customer via token; other roles → 403)
Returns the caller's cart. Registered customer → cart looked up by `CustomerId` (the `phone` query is ignored). Guest → cart looked up by `CustomerId == null && GuestPhone == <normalized phone>`.
- **Query:** `phone: string?` — optional for logged-in customers; **required and must be a valid Egyptian mobile for guests**.
- **Response:** **200**, `Data = CartDto`. No cart exists → 200 with empty cart (`Items: []`, `EstimatedTotal: 0`, `ContainsWeighedItems: false`, `EstimateNotice: null`) — not a 404.
- **Errors:** guest with missing/invalid phone → 400 `VALIDATION_ERROR` ("رقم الهاتف المصري غير صحيح"); authenticated non-Customer → 403 `FORBIDDEN`.

### 3.2 POST `/api/v1/cart/items?phone={phone}` — Public (same auth as 3.1)
Adds one line to the cart (creating the cart if needed). **Adding the same product again increments the existing line when the selection matches** — i.e. the same `ProductId` **plus** the same `SelectionMode` **and** the same `SelectionUnitValue`. A **different selection is a separate line**: a ½ kg line and a 50 EGP line (or two different custom weights) are **never merged**. Estimated line = `effective per-unit price × Quantity` for a piece, `effective per-unit price × WeightKg × Quantity` for a weighed line, where the effective per-unit price is the discounted price (`DiscountedPrice ?? PricePerUnit`).
- **Request body — `CartItemRequest`:** `ProductId: int`, `Quantity: int`, `WeightKg: decimal? = null`, `ItemNote: string? = null`, `SelectionMode: int? = null` (`0`/`1`/`2`), `SelectionUnitValue: decimal? = null`.
- **Selection:** send `SelectionMode` + `SelectionUnitValue` to record **how** the shopper picked the line. `Weight` mode uses the chosen kg as `SelectionUnitValue` (the server derives `WeightKg` from it); `Amount` mode uses the chosen EGP (the server converts it to the in-bounds kg). When both are omitted the line is stored with no selection metadata (legacy path) and behaves exactly as before.
- **Validation (`CartItemRequestValidator`):** `ProductId > 0`, `Quantity > 0`, `WeightKg > 0` if present, `ItemNote` max 200 chars → else 400 `VALIDATION_ERROR`.
- **Rules:** product must exist, `IsActive && IsAvailable`; Fixed product must have **no** `WeightKg` (else 400 `VALIDATION_ERROR`, "لا يمكن تحديد وزن لمنتج بسعر ثابت"); for a Weighed product `WeightKg` must be **either** an active preset `WeightOption` **or** a custom amount within the product's `MinWeightKg`–`MaxWeightKg` (defaults 0.1–10 kg) — otherwise 400 `VALIDATION_ERROR` ("الوزن المطلوب غير صحيح — اختر وزناً من الأوزان المتاحة أو مبلغاً بين {min} و {max} كجم"). Blank `ItemNote` is stored as `null`.
- **Custom amount:** the customer may send any in-bounds weight (e.g. `0.28` kg for a "٥٠ جنيه" request); it is priced with the same discounted per-kg logic as preset packs. The same product at a preset weight and at a custom weight are **two independent lines** (`feature/categories-and-ui`), and with the selection columns they also carry distinct `SelectionMode`/`SelectionUnitValue`.
- **Response:** **200**, `Data = CartDto` (full cart after adding).
- **Errors:** 400 `VALIDATION_ERROR` (bad phone / validator / fixed-with-weight / weighed-without-valid-weight); 404 `NOT_FOUND` (product does not exist); 409 `PRODUCT_UNAVAILABLE` (product inactive or unavailable); 403 `FORBIDDEN` (non-Customer token).

### 3.3 PUT `/api/v1/cart/items/{itemId:int}?phone={phone}` — Public (same auth as 3.1)
Changes quantity / weight / note of one cart line (`itemId` = cart-line `Id`, not `ProductId`). Re-validates the product (still active/available, weight still valid) and recomputes the estimated line.
- **Request body — `UpdateCartItemRequest`:** `Quantity: int`, `WeightKg: decimal? = null`, `ItemNote: string? = null`, `SelectionMode: int? = null`, `SelectionUnitValue: decimal? = null`.
- **Selection:** when `SelectionMode` + `SelectionUnitValue` are sent, the server recomputes `WeightKg` and the estimated line **from the selection** (the customer app's `+`/`−` path sends them back so the weight/estimate are always server-derived, never a client-side amount).
- **Validation:** `Quantity > 0`, `WeightKg > 0` if present, `ItemNote` max 200 chars → else 400 `VALIDATION_ERROR`.
- **Weight bounds:** a weighed line whose recomputed weight falls outside `MinWeightKg`–`MaxWeightKg` is **rejected** with the existing Arabic `VALIDATION_ERROR` — it is never clamped silently.
- **Frontend must know:** omitting `WeightKg` **keeps the existing weight**; omitting/blanking `ItemNote` **clears the note** (stored as `null`).
- **Response:** **200**, `Data = CartDto` (full cart).
- **Errors:** 400 `VALIDATION_ERROR`; 404 `NOT_FOUND` (cart or line not found, or product gone); 409 `PRODUCT_UNAVAILABLE`; 403 `FORBIDDEN`.

### 3.4 DELETE `/api/v1/cart/items/{itemId:int}?phone={phone}` — Public (same auth as 3.1)
Removes one cart line. No body, no validator.
- **Response:** **200**, `Data = CartDto` (full cart after removal).
- **Errors:** 400 `VALIDATION_ERROR` (guest phone invalid); 404 `NOT_FOUND` (cart or line not found); 403 `FORBIDDEN`.

### 3.5 DELETE `/api/v1/cart?phone={phone}` — Public (same auth as 3.1)
Clears the whole cart. No body.
- **Response:** **200**, `Data = CartDto` empty (`Items: []`, `EstimatedTotal: 0`, …) — **always succeeds, even if no cart exists** (no 404).
- **Errors:** 400 `VALIDATION_ERROR` (guest phone invalid); 403 `FORBIDDEN`.

---

## 4. Orders — customer — `api/v1/orders` (6 endpoints)

`OrderDto { OrderNumber, CustomerName, CustomerPhone, Status, PaymentStatus, PaymentMethod: PaymentMethod, CancelledBy: ActorType?, DeliveryType, Items: OrderItemDto[], EstimatedSubtotal, DeliveryFee, EstimatedTotal, CurrentTotal, FinalTotal: decimal?, Address: { AddressId: int?, ZoneId, ZoneName, Details }, SlotId: int?, ScheduledFor: DateTime? (UTC), OrderNote: string?, CreatedAt: DateTime }`. `OrderItemDto { Id, ProductId, ProductName, Quantity, RequestedWeightKg, ActualWeightKg (null at creation), UnitPrice, EstimatedLineTotal, FinalLineTotal (= estimate at creation), ItemNote, IsSubstituted (false) }`.
`PaymentMethod` is a numeric enum — `0 = CashOnDelivery` (the only MVP value). `CancelledBy` is `null` until the order is cancelled, then a numeric `ActorType` (`0 = System`, `1 = Customer`, `2 = Staff`, `3 = Courier`). Both are serialized as numbers; the frontend renders the Arabic labels (payment: `الدفع عند الاستلام`; actor: `النظام` / `العميل` / `فريق المتجر` / `المندوب`). The same numeric `ActorType` is stored on `OrderStatusHistory.ChangedBy` and `OrderChangeLog.ChangedBy`.
**Weighed products:** all prices are estimates until packing; `FinalTotal` is `null` while any item's actual weight is unfixed.

### 4.1 GET `/api/v1/orders/zones?page=&pageSize=` — Public
Lists delivery zones for checkout, **active zones only** (`activeOnly: true`).
- **Query:** `Page: int` (default 1, clamped ≥ 1), `PageSize: int` (default 30, clamped 1–100).
- **Response:** **200**, `Data = PagedResponse<ZoneDto> { Items: [{ Id: int, Name: string, DeliveryFee: decimal, IsActive: bool }], Page, PageSize, TotalCount, TotalPages }`.
- **Errors:** none specific in the code read (only generic 500 `INTERNAL_ERROR`).

### 4.2 POST `/api/v1/orders` — Public in the `[AllowAnonymous]` sense (`TryGetCustomerId` applies: logged-in Customer → registered checkout; guest → guest checkout; other roles → 403 `FORBIDDEN`)
Creates an order, reserves a slot for scheduled delivery, computes totals, creates a `Payment` row (`Status: Pending`, `AmountDue = total`, `AmountCollected = 0` — **cash on delivery only**), and **empties the caller's cart** (registered cart by `CustomerId`, guest cart by phone). Order number: **`MP-{year}-{6-digit sequence}`**.
- **Request body — `CreateOrderRequest`:**
  - `Phone: string` (required) — must be a valid Egyptian mobile.
  - `Name: string?` — **optional**; trimmed when supplied. A missing/blank name stores an empty name snapshot (this closes the old UI/API mismatch); admin and order views fall back to the phone as the identifier. The only mandatory checkout data is **phone + delivery zone**.
  - `Address: OrderAddressRequest { AddressId: int?, ZoneId: int?, Details: string? }` (required) — **exactly one of**: saved address (`AddressId` set, `ZoneId` null) **or** new address (`AddressId` null, `ZoneId` set). `Details` is **optional** and stored honestly (empty/null when omitted — never a placeholder). Anything else → 400 `VALIDATION_ERROR` ("أدخل عنواناً محفوظاً أو حدّد منطقة التوصيل").
  - `DeliveryType: enum` (required, must be a valid enum value: `Asap` or `Scheduled`).
  - `SlotId: int?` — **required when `Scheduled`, must be null when `Asap`** → else 400 `VALIDATION_ERROR`.
  - `Items: CartItemRequest[]` (required, non-empty; each item validated by `CartItemRequestValidator` — `ProductId > 0`, `Quantity > 0`, `WeightKg > 0` if present, `ItemNote` ≤ 200 chars).
  - `OrderNote: string?` (optional; trimmed; **no max-length rule in the validator**).
- **Rules (in order):**
  - Registered customer: the account must exist and not be a guest, and `Phone` in the body **must exactly match the account phone** → else 400 `VALIDATION_ERROR` ("رقم الهاتف لا يطابق الحساب المستخدم"); account missing → 404 `NOT_FOUND`.
  - Guest: a guest `Customer` row is created on first use of a phone; if a customer row already exists with that phone, no new guest row is created.
  - Saved `AddressId` requires a logged-in customer (guest → 400 `VALIDATION_ERROR`, "العنوان المحفوظ يتطلب تسجيل الدخول"); the address must belong to that customer and its zone must be active.
  - New address: zone must exist and be active (else 400 `VALIDATION_ERROR`); for a **registered** customer the new address is **auto-saved** as a saved address (`IsDefault: false`) — and if they already have **5 saved addresses → 409 `ADDRESS_LIMIT_REACHED`** ("وصلت إلى الحد الأقصى للعناوين المحفوظة"). Guests' addresses are not saved.
  - Any item missing, inactive, unavailable, or with an invalid weight → 409 `PRODUCT_UNAVAILABLE`. Fixed products must have no weight; weighed products need a weight matching an active preset option.
  - Scheduled slot reservation (`ReserveSlotAsync`): slot must exist, template active, template `ZoneId` (if set) must equal the order zone, slot date today or tomorrow (Cairo time), start ≥ now + 2h → else 400 `SLOT_UNAVAILABLE`; if `ReservedCount >= MaxOrdersPerSlot` → 409 `SLOT_FULL`. On success `ReservedCount++` and `IsFull` set when capacity is reached. Whole checkout runs in a transaction with a slot-template lock.
  - Totals: `EstimatedSubtotal` = Σ estimated lines; `DeliveryFee` = zone fee, or **0 if free delivery is enabled in StoreSettings and subtotal ≥ `FreeDeliveryThreshold`**; `EstimatedTotal = subtotal + fee`. If no `StoreSettings` row exists → 500 `INTERNAL_ERROR`. New order `Status = PendingConfirmation` (default), `FinalTotal = null` if any item is weighed, otherwise `= total`. `ScheduledFor` = slot start (UTC) for scheduled, `null` for ASAP.
- **Frontend must know:** the order's `Items` come **from the request body, not from the cart** — the frontend must send the items explicitly; the cart is only cleared afterwards. There is no OTP step at checkout.
- **Response:** **201**, `Data = OrderDto` (see shape above).
- **Errors:** 400 `VALIDATION_ERROR` (phone/items/address/slot-type mismatches); 404 `NOT_FOUND` (registered account missing); 400 `SLOT_UNAVAILABLE`; 409 `SLOT_FULL`; 409 `PRODUCT_UNAVAILABLE`; 409 `ADDRESS_LIMIT_REACHED`; 500 `INTERNAL_ERROR`; 403 `FORBIDDEN` (non-Customer token).

### 4.3 GET `/api/v1/orders/available-slots?date=YYYY-MM-DD` — Public
Returns bookable slots for one date. It **creates missing slot instances on the fly** for all active templates for that date (inside a transaction with a template lock).
- **Query:** `date: DateOnly` (required, `YYYY-MM-DD`; no default in code).
- **Rules:** date must be **today or tomorrow** (Cairo date) → else 400 `SLOT_UNAVAILABLE`. Returned slots only: `ReservedCount < MaxOrdersPerSlot` **and** `StartsAt >= now + 2h` (UTC). Slot times/capacities come from admin-configured templates (`MaxOrdersPerSlot`, default 10 in the template DTO — not hardcoded in this endpoint).
- **Response:** **200**, `Data = AvailableSlotDto[] { SlotId (instance id — this is the `SlotId` to send to `POST /orders`), TemplateId, ZoneId: int? (null = any zone), Label, Date: DateOnly, StartsAt: DateTime (UTC), RemainingCapacity }`.
- **Frontend must know:** the list is **not filtered by zone** — the frontend must pick a slot whose `ZoneId` is null or equals the order's zone, or checkout will fail with `SLOT_UNAVAILABLE`.
- **Errors:** 400 `SLOT_UNAVAILABLE` (date outside today/tomorrow).

### 4.4 GET `/api/v1/orders/{orderNumber}?phone={phone}` — Public, phone-based
Track order. **Order number alone never opens details** — `phone` is required and must match `CustomerPhoneSnapshot`.
- **Request:** path `orderNumber: string`; query `phone: string` (required).
- **Rules:** invalid phone format → 404 `NOT_FOUND` (deliberately, to avoid leaking whether the order exists); order missing **or** phone mismatch → 404 `NOT_FOUND`.
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 404 `NOT_FOUND` only (missing order, phone mismatch, or malformed phone).

### 4.5 POST `/api/v1/orders/{orderNumber}/cancel?phone={phone}` — Public, phone-based
Customer cancel order. No body.
- **Request:** path `orderNumber: string`; query `phone: string` (required).
- **Rules:** same phone matching as tracking (invalid/mismatched phone or missing order → 404 `NOT_FOUND`). Customer cancellation is allowed **only from `PendingConfirmation`** → otherwise 409 `CONFLICT`. On success the order becomes `Cancelled` with fixed reason `"إلغاء من العميل"` (`CancellationReason` / `CancelledBy = ActorType.Customer` — numeric `1`), and a reserved slot is released (`ReleaseSlotReservationAsync`).
- **Response:** **200**, `Data = OrderDto` (`Status: Cancelled`).
- **Errors:** 404 `NOT_FOUND`; 409 `CONFLICT` (order no longer in `PendingConfirmation`).

### 4.6 POST `/api/v1/orders/track-by-phone` — Public (anonymous), rate-limited
Phone-only latest-order lookup powering the **guest** account page (added 2026-12-28). The guest enters a phone number **alone** — no order number — and the endpoint answers one of three outcomes. It is deliberately a narrow status peek, never a detail fetch: it **never returns product lines, address, name, notes or the order number**, for any case.
- **Request body — `TrackByPhoneRequest`:** `Phone: string` (required, valid Egyptian mobile — `01…` / `+20…` / `0020…`, normalized to `+20…` exactly as identity does).
- **Rules (in order):**
  - Phone that does not normalize to a valid Egyptian mobile → 400 `VALIDATION_ERROR` ("رقم الهاتف المصري غير صحيح") from the controller validator; the service also answers 404 defensively if reached.
  - **Registered** — the phone has a real (non-guest) `Customer` account **or** an `Admin/Staff` phone (the same definition as §1.15 `check-phone`) → `Result: "Registered"` and `Order: null`. **No order data at all**, even when that phone also placed guest orders before registering.
  - **Guest with an order** — no account, and at least one order carries this phone as its snapshot → `Result: "GuestLatestOrder"` with only that phone's **latest** order (newest `CreatedAt`, then newest id): `Status`, `DeliveryType`, `ScheduledFor` (scheduled delivery timing, else null), `Total` and `CreatedAt`.
  - **No account and no order** → 404 `NOT_FOUND`.
- **Rate limiting (mandatory):** two independent 1-minute fixed windows — **per client IP: 20 requests / minute** (named policy `track-by-phone`, applied by the rate-limiting middleware) **and per phone: 5 requests / minute** (`PhoneLookupThrottle`, an in-memory fixed-window limiter keyed on the normalized number). The per-phone half lives in the controller because the number is in the body, which the middleware runs before. This keeps the endpoint from becoming a phone/order enumeration oracle. Over either limit → **429** `RATE_LIMITED`.
- **Response:** **200**, `Data = TrackByPhoneResponse { Result: string ("Registered" | "GuestLatestOrder"), Order: { Status: OrderStatus, DeliveryType: DeliveryType, ScheduledFor: DateTime? (UTC), Total: decimal, CreatedAt: DateTime }? }`. `Total` is `FinalTotal ?? Total` — the estimate until packing fixes the actual weight.
- **Errors:** 400 `VALIDATION_ERROR` (invalid phone); 404 `NOT_FOUND` (no account and no order); 429 `RATE_LIMITED` ("حاول تاني بعد شوية" from the endpoint's per-phone guard, "محاولات كثيرة، جرّب تاني بعد شوية" from the per-IP middleware).
- **Frontend note:** the order-number + phone route (§4.4) is unchanged and still backs the checkout-success tracking link. This endpoint only powers the guest account-page «تتبع طلبك» form; a `Registered` answer carries no data and the page turns it into a login prompt with the phone prefilled.

---

## 5. Health — `api/health` and `api/v1/health` (1 endpoint, 2 routes)

### 5.1 GET `/api/health` / GET `/api/v1/health` — Public
Runs `_db.Database.CanConnectAsync()` and reports DB reachability. **Always returns HTTP 200, even when the DB is down.**
- **Request:** none.
- **Response:** **200**, `Data = { status: "healthy" | "degraded", database: "connected" | "unreachable", time: DateTime (UTC) }`, `Success: true`, `Message` = "الخدمة تعمل بنجاح" (healthy) or "الخدمة تعمل مع تعذر الاتصال بقاعدة البيانات" (degraded), plus `TraceId`.

---

## 6. Orders — admin — `api/v1/admin/orders` (13 endpoints)

**Auth:** class-level `[Authorize(Roles = "Admin,Staff")]`. **No endpoint in this controller is public.** Audit actor is built from claims as `"role:sub"` (defaults `"Staff"` / `"unknown"`).
`OrderListItemDto { OrderNumber: string, CustomerName: string, CustomerPhone: string, Status: OrderStatus, DeliveryType: DeliveryType, Total: decimal, CreatedAt: DateTime, ScheduledFor: DateTime? }`.
Staff state machine: Asap `PendingConfirmation → InProgress → Completed`; Scheduled `PendingConfirmation → Scheduled → InProgress → Completed`. Staff cancel allowed only from `PendingConfirmation`, `Scheduled`, `InProgress`. Any other transition → 409 `CONFLICT`.
Admin ordering DTOs live in `src/MarketPlatform.Application/Ordering/OrderingDtos.cs` — `OrderingAdminDtos.cs` does **not** exist.

### 6.1 GET `/api/v1/admin/orders` — `[Authorize(Roles = "Admin,Staff")]`
Paged list, newest first (`CreatedAt` desc).
- **Query:** `Page?` (int, default 1), `PageSize?` (int, default 30, max 100), `status?` (`OrderStatus`, exact match), `date?` (`DateOnly`, `yyyy-MM-dd` — matches `CreatedAt` on that Cairo calendar day), `search?` (string — substring match on `OrderNumber` **or** customer phone snapshot).
- **Response:** **200**, `Data = PagedResponse<OrderListItemDto>`, `Message: "تم جلب الطلبات بنجاح"`. No service-level errors (always 200 when authorized).

### 6.2 GET `/api/v1/admin/orders/{orderNumber}` — `[Authorize(Roles = "Admin,Staff")]`
Full order detail. Path `orderNumber` (string, e.g. `MP-2026-000123`).
- **Response:** **200**, `Data = OrderDto` (same shape as §4).
- **Errors:** 404 `NOT_FOUND`.

### 6.3 POST `/api/v1/admin/orders/{orderNumber}/confirm` — `[Authorize(Roles = "Admin,Staff")]`
Moves `PendingConfirmation → InProgress` (ASAP) or `PendingConfirmation → Scheduled` (scheduled). For scheduled orders it **reserves the slot** (`ReservedCount++`, sets `IsFull` at capacity) inside a transaction. No body.
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 404 `NOT_FOUND`; 400 `SLOT_UNAVAILABLE` (scheduled order has no slot / slot missing / template inactive); 409 `SLOT_FULL` (slot at `MaxOrdersPerSlot`); 409 `CONFLICT` (order not in `PendingConfirmation`, e.g. confirming twice).

### 6.4 POST `/api/v1/admin/orders/{orderNumber}/status` — `[Authorize(Roles = "Admin,Staff")]`
Generic status move per the state machine above. **Cannot cancel here** — cancel has its own endpoint.
- **Request body — `TransitionOrderStatusRequest`:** `Status: OrderStatus` (required). Controller rejects undefined enum values **and** `Status == Cancelled` with 400 `VALIDATION_ERROR` ("حالة الطلب غير صحيحة").
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 400 `VALIDATION_ERROR` (controller rejection above); 404 `NOT_FOUND`; 400 `SLOT_UNAVAILABLE` / 409 `SLOT_FULL` (only when target is `Scheduled`, same slot-reservation rules as confirm); 409 `CONFLICT` (illegal transition).

### 6.5 PUT `/api/v1/admin/orders/{orderNumber}/items/{itemId:int}` — `[Authorize(Roles = "Admin,Staff")]`
Sets a new quantity, recomputes the line price (`UnitPrice × requested weight or 1 × Qty`) and order totals, writes a change log, updates payment due. **Known bug (see Analysis §A2): it also overwrites `FinalPrice` with the new estimated price (`item.FinalPrice = item.EstimatedPrice`), so a previously fixed weighed price is wiped.**
- **Request body — `AdminUpdateOrderItemRequest`:** `Quantity: int` (required). Validator: `Quantity > 0` ("الكمية يجب أن تكون أكبر من صفر"), else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 400 `VALIDATION_ERROR` (quantity ≤ 0); 404 `NOT_FOUND` (order or item missing); 409 `CONFLICT` (order status is not `PendingConfirmation` or `Scheduled`).

### 6.6 DELETE `/api/v1/admin/orders/{orderNumber}/items/{itemId:int}` — `[Authorize(Roles = "Admin,Staff")]`
Delete or substitute an item. Only for items whose current product is **unavailable/inactive** (if the product is still active + available → 409). `Choice = "Delete"` removes the line; `Choice = "Substitute"` swaps in another product (must match pricing type — weighed vs fixed — and, for weighed, the requested weight must exist as an active weight option of the replacement; sets `IsSubstituted = true`). Recalculates totals, logs the change.
- **Request body — `OrderItemDecisionRequest`:** `Choice: string`, `SubstituteProductId: int?`. Validator: `Choice` must be exactly `"Delete"` or `"Substitute"`; `SubstituteProductId` required (> 0) iff `Substitute`, must be absent iff `Delete` — else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 400 `VALIDATION_ERROR` (bad choice/substitute combination; substitute pricing-type/weight mismatch); 404 `NOT_FOUND` (order, item, or substitute product missing); 409 `CONFLICT` (wrong order status; current product still available); 409 `PRODUCT_UNAVAILABLE` (substitute product inactive/unavailable).

### 6.7 POST `/api/v1/admin/orders/{orderNumber}/fix-weight` — `[Authorize(Roles = "Admin,Staff")]`
Records the packed actual weight and sets `FinalPrice = UnitPrice × ActualWeightKg × Qty`; recalculates totals (`FinalTotal` becomes non-null once all weighed items are fixed).
- **Request body — `FixOrderWeightRequest`:** `ItemId: int`, `ActualWeightKg: decimal`. Validator: `ItemId > 0`, `ActualWeightKg > 0`, else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 400 `VALIDATION_ERROR` (weight ≤ 0; item is not a weighed item — "تسجيل الوزن الفعلي متاح للمنتجات الموزونة فقط"); 404 `NOT_FOUND` (order or item); 409 `CONFLICT` (order `Completed` or `Cancelled`).

### 6.8 POST `/api/v1/admin/orders/{orderNumber}/cancel` — `[Authorize(Roles = "Admin,Staff")]`
Staff cancel with a mandatory reason. Sets `CancellationReason`, `CancelledBy = ActorType.Staff` (numeric `2`), releases the slot reservation if one existed. **Blocked once a courier is assigned:** if any `Delivery` row exists for the order → 409 (the delivery row is created at courier assignment).
- **Request body — `CancelOrderRequest`:** `Reason: string`. Validator: `Reason` not empty ("سبب الإلغاء مطلوب"), else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = OrderDto`.
- **Errors:** 400 `VALIDATION_ERROR` (blank reason); 404 `NOT_FOUND`; 409 `CONFLICT` (courier already assigned / delivery row exists; or status not cancellable — `Completed`/`Cancelled`).

### 6.9 POST `/api/v1/admin/orders/{orderNumber}/assign-courier` — `[Authorize(Roles = "Admin,Staff")]`
Creates the `Delivery` row (or reassigns it). Reassigning clears a previous failure reason (`DeliveryFailedReasonId`/`DeliveryFailedAt` → null, change log `DeliveryFailureCleared`). Sets `order.CourierId`.
- **Request body — `AssignCourierRequest`:** `CourierId: int`. Validator: `CourierId > 0` ("المندوب مطلوب"), else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = DeliveryRecordDto` (see §7 intro).
- **Errors:** 404 `NOT_FOUND` (order missing only); 409 `CONFLICT` if order status is not `InProgress`, **or courier does not exist, or courier is inactive** (all three collapse into `CONFLICT` — a missing courier is *not* a 404), or the order was already delivered.

### 6.10 POST `/api/v1/admin/orders/{orderNumber}/deliver` — `[Authorize(Roles = "Admin,Staff")]`
Sets `DeliveredAt = now`, clears any failure reason, and transitions the order `InProgress → Completed`. No body.
- **Response:** **200**, `Data = DeliveryRecordDto`.
- **Errors:** 404 `NOT_FOUND` (order missing); 409 `CONFLICT` (status not `InProgress`, no delivery/courier assigned yet, or already delivered).

### 6.11 POST `/api/v1/admin/orders/{orderNumber}/collect-payment` — `[Authorize(Roles = "Admin,Staff")]`
Cash-on-delivery collection. Rules enforced in `DeliveryService.CollectPaymentAsync`: order must be `Completed`, delivery must exist and be delivered, payment must be `Pending`. **Collector must be the assigned courier:** `CollectedByCourierId` must equal the delivery's `CourierId`, else 400 `VALIDATION_ERROR` ("يجب أن يكون المحصل هو المندوب المعين للطلب"); the assigned courier must still be active, else 400 `VALIDATION_ERROR` ("المندوب المعين غير نشط"). **Amount must equal `FinalTotal` exactly** — if `FinalTotal` is null (a weighed item not yet fixed) or the amount differs → 400 `VALIDATION_ERROR` ("المبلغ المحصل يجب أن يساوي إجمالي الطلب النهائي"). On success sets payment `Paid` (`AmountCollected`, `CollectedAt`, `CollectedBy`) and `order.PaymentStatus = Paid`.
- **Request body — `CollectPaymentRequest`:** `AmountCollected: decimal`, `CollectedByCourierId: int`. Validator: `AmountCollected >= 0`, `CollectedByCourierId > 0`, else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = DeliveryRecordDto`.
- **Errors:** 400 `VALIDATION_ERROR` (the three collector/amount rules above); 404 `NOT_FOUND` (order missing); 409 `CONFLICT` (order not `Completed`, not delivered, or payment already collected / not `Pending`).

### 6.12 POST `/api/v1/admin/orders/{orderNumber}/delivery-failed` — `[Authorize(Roles = "Admin,Staff")]`
Records a failure against the delivery. **Reason is mandatory and must be an existing *active* preset reason** (only 4 seeded ids, see §7 note). A second call silently overwrites the previous reason (logs old → new).
- **Request body — `DeliveryFailedRequest`:** `DeliveryFailureReasonId: int`, `Note: string? = null`. Validator: `DeliveryFailureReasonId > 0` ("سبب تعذر التوصيل مطلوب"), else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = DeliveryRecordDto`.
- **Errors:** 400 `VALIDATION_ERROR` (id ≤ 0; or reason id not found / inactive — "سبب تعذر التوصيل غير صالح"); 404 `NOT_FOUND` (order missing); 409 `CONFLICT` (status not `InProgress`, no delivery assigned, or already delivered).

### 6.13 GET `/api/v1/admin/orders/{orderNumber}/delivery` — `[Authorize(Roles = "Admin,Staff")]`
Returns the delivery record for an order (courier, times, failure info, payment status).
- **Response:** **200**, `Data = DeliveryRecordDto`.
- **Errors:** 404 `NOT_FOUND` (order missing, **or** no delivery row, **or** courier row missing).

---

## 7. Delivery — admin — `api/v1/admin` (18 endpoints)

**Auth:** class-level `[Authorize(Roles = "Admin,Staff")]` on `AdminDeliveryController`. **No endpoint is public.**
`DeliveryRecordDto { OrderNumber: string, CourierId: int, CourierName: string, CourierPhone: string, AssignedAt: DateTime, DeliveredAt: DateTime?, DeliveryFailureReasonId: int?, DeliveryFailureReason: string? (Arabic label), DeliveryFailedAt: DateTime?, PaymentStatus: PaymentStatus }` — returned by all order-delivery actions (§6.9–6.13).
`ZoneDto { Id: int, Name: string, DeliveryFee: decimal, IsActive: bool }`.
`DeliverySlotTemplateDto { Id: int, ZoneId: int?, Label: string, StartTime: TimeOnly, EndTime: TimeOnly, MaxOrdersPerSlot: int, IsActive: bool }` (`ZoneId = null` = applies to all zones).
`SlotInstanceDto { Id: int, TemplateId: int, Date: DateOnly, Label: string, StartTime: TimeOnly, EndTime: TimeOnly, ReservedCount: int, Capacity: int (= template MaxOrdersPerSlot), IsFull: bool }`.
`CourierDto { Id: int, Name: string, Phone: string, Notes: string?, IsActive: bool }`.
**Delivery-failure reasons (seeded, no list endpoint — see Analysis §A1):** Id 1 `"العميل غير موجود"`, 2 `"العنوان غير صحيح"`, 3 `"رفض الاستلام"`, 4 `"رفض فرق السعر"`, all `IsActive = true` (entity `{ Id, ReasonAr, IsActive }`).

### 7.1 GET `/api/v1/admin/zones` — `[Authorize(Roles = "Admin,Staff")]`
All zones, ordered by name (admin call passes `activeOnly = false`, so **inactive zones are included**).
- **Query:** `Page?`, `PageSize?`.
- **Response:** **200**, `Data = PagedResponse<ZoneDto>`.

### 7.2 GET `/api/v1/admin/zones/{id:int}` — `[Authorize(Roles = "Admin,Staff")]`
One zone. Path `id` (int).
- **Response:** **200**, `Data = ZoneDto`.
- **Errors:** 404 `NOT_FOUND`.

### 7.3 POST `/api/v1/admin/zones` — `[Authorize(Roles = "Admin,Staff")]`
Creates a zone, always `IsActive = true`; fee rounded to 2 decimals.
- **Request body — `CreateZoneRequest`:** `Name: string`, `DeliveryFee: decimal`. Validator: `Name` not empty ("اسم المنطقة مطلوب"); `DeliveryFee` in `0 .. 9,999,999,999,999,999.99` — else 400 `VALIDATION_ERROR`. (No duplicate-name check in code.)
- **Response:** **201**, `Data = ZoneDto`.

### 7.4 PUT `/api/v1/admin/zones/{id:int}` — `[Authorize(Roles = "Admin,Staff")]`
Partial update via nullable fields.
- **Request body — `UpdateZoneRequest`:** `Name: string?`, `DeliveryFee: decimal?`. Validator: at least one of the two must be supplied ("أدخل اسم المنطقة أو رسوم التوصيل"); `Name` non-blank if given; fee in range — else 400 `VALIDATION_ERROR`.
- **Response:** **200**, `Data = ZoneDto`.
- **Errors:** 400 `VALIDATION_ERROR`; 404 `NOT_FOUND`.

### 7.5 PATCH `/api/v1/admin/zones/{id:int}/active` — `[Authorize(Roles = "Admin,Staff")]`
Sets `IsActive`. **No FluentValidation validator is wired for this endpoint.**
- **Request body — `SetActiveRequest`:** `IsActive: bool` (required — `bool` is non-nullable, so an omitted field binds as `false`; the frontend must always send it explicitly).
- **Response:** **200**, `Data = null` (non-generic `Result` → success envelope with no `Data`).
- **Errors:** 404 `NOT_FOUND`.

### 7.6 GET `/api/v1/admin/delivery/slot-templates` — `[Authorize(Roles = "Admin,Staff")]`
All templates, ordered by `StartTime`, then `Id`.
- **Query:** `Page?`, `PageSize?`.
- **Response:** **200**, `Data = PagedResponse<DeliverySlotTemplateDto>`.

### 7.7 POST `/api/v1/admin/delivery/slot-templates` — `[Authorize(Roles = "Admin,Staff")]`
Creates a template, always `IsActive = true`. Rules: time window must be within **12:00–20:00** with `StartTime < EndTime`; `MaxOrdersPerSlot ≥ 1`; if `ZoneId` is given the zone must exist (**zone `IsActive` is *not* checked — a template can be created for a disabled zone**); must not overlap another **active** template in the same scope (same `ZoneId`; `null` matches `null`, so global templates overlap each other).
- **Request body — `CreateDeliverySlotTemplateRequest`:** `ZoneId: int?`, `Label: string`, `StartTime: TimeOnly`, `EndTime: TimeOnly`, `MaxOrdersPerSlot: int = 10` (defaults to 10 if omitted). Validator: `Label` not empty; `StartTime >= 12:00` and `EndTime <= 20:00` and `StartTime < EndTime` ("الموعد يجب أن يكون بين الساعة 12 والساعة 20"); `MaxOrdersPerSlot >= 1` — else 400 `VALIDATION_ERROR`.
- **Response:** **201**, `Data = DeliverySlotTemplateDto`.
- **Errors:** 400 `VALIDATION_ERROR` (bad window/capacity; zone does not exist — "منطقة الموعد غير موجودة"; overlap — "موعد التوصيل يتداخل مع موعد نشط آخر").

### 7.8 PUT `/api/v1/admin/delivery/slot-templates/{id:int}` — `[Authorize(Roles = "Admin,Staff")]`
Full update (all fields required — unlike zones, no nullable/partial form); same validation as create, with overlap check excluding itself.
- **Request body — `UpdateDeliverySlotTemplateRequest`:** `ZoneId: int?`, `Label: string`, `StartTime: TimeOnly`, `EndTime: TimeOnly`, `MaxOrdersPerSlot: int`. Same validator as create.
- **Response:** **200**, `Data = DeliverySlotTemplateDto`.
- **Errors:** 400 `VALIDATION_ERROR` (same three causes as create); 404 `NOT_FOUND`.

### 7.9 PATCH `/api/v1/admin/delivery/slot-templates/{id:int}/active` — `[Authorize(Roles = "Admin,Staff")]`
Sets `IsActive`. **Re-activation re-validates** the template (window, zone exists, overlap) and can fail; deactivation is always allowed. No FluentValidation validator wired.
- **Request body — `SetActiveRequest`:** `IsActive: bool`.
- **Response:** **200**, `Data = null`.
- **Errors:** 404 `NOT_FOUND`; 400 `VALIDATION_ERROR` (only when activating an invalid/overlapping template).

### 7.10 GET `/api/v1/admin/delivery/slot-instances` — `[Authorize(Roles = "Admin,Staff")]`
Instances of one day, ordered by template start time. **Only today or tomorrow (Cairo time) are supported.**
- **Query:** `date` (`DateOnly`, **required** — missing/invalid value fails framework model binding with a plain 400, outside the envelope) + `Page?`, `PageSize?`.
- **Response:** **200**, `Data = PagedResponse<SlotInstanceDto>`.
- **Errors:** 400 `VALIDATION_ERROR` ("يمكن عرض مواعيد اليوم أو الغد فقط").

### 7.11 POST `/api/v1/admin/delivery/slot-instances/generate` — `[Authorize(Roles = "Admin,Staff")]`
Creates one instance per **active** template for the given date. **Idempotent:** existing instances are skipped (returns how many were actually created); per-template row lock. No FluentValidation validator wired in the controller.
- **Request body — `GenerateSlotInstancesRequest`:** `Date: DateOnly` (required).
- **Response:** **200**, `Data = GeneratedSlotInstancesDto { Date: DateOnly, CreatedCount: int }`.
- **Errors:** 400 `VALIDATION_ERROR` (date not today/tomorrow — "يمكن إنشاء مواعيد اليوم أو الغد فقط").

### 7.12 GET `/api/v1/admin/couriers` — `[Authorize(Roles = "Admin,Staff")]`
All couriers, ordered by name, then id.
- **Query:** `Page?`, `PageSize?`.
- **Response:** **200**, `Data = PagedResponse<CourierDto>`.

### 7.13 POST `/api/v1/admin/couriers` — `[Authorize(Roles = "Admin,Staff")]`
Creates a courier, always `IsActive = true`; phone is validated **and stored normalized** as an Egyptian mobile.
- **Request body — `CreateCourierRequest`:** `Name: string`, `Phone: string`, `Notes: string? = null`. Validator: `Name` not empty ("اسم المندوب مطلوب"); `Phone` must be a valid Egyptian mobile ("رقم الهاتف المصري غير صحيح") — else 400 `VALIDATION_ERROR`.
- **Response:** **201**, `Data = CourierDto`.
- **Errors:** 400 `VALIDATION_ERROR`.

### 7.14 PUT `/api/v1/admin/couriers/{id:int}` — `[Authorize(Roles = "Admin,Staff")]`
Full update (`Name` and `Phone` both required; `Notes` nullable). Phone re-normalized.
- **Request body — `UpdateCourierRequest`:** `Name: string`, `Phone: string`, `Notes: string?`. Same validator as create.
- **Response:** **200**, `Data = CourierDto`.
- **Errors:** 400 `VALIDATION_ERROR`; 404 `NOT_FOUND`.

### 7.15 PATCH `/api/v1/admin/couriers/{id:int}/active` — `[Authorize(Roles = "Admin,Staff")]`
Sets `IsActive`. No validator wired.
- **Request body — `SetActiveRequest`:** `IsActive: bool`.
- **Response:** **200**, `Data = null`.
- **Errors:** 404 `NOT_FOUND`.

### 7.16 GET `/api/v1/admin/delivery/failure-reasons` — `[Authorize(Roles = "Admin,Staff")]`
Lists the delivery-failure reasons used by `POST …/delivery-failed` (§6.12).
- **Query:** `page` (default 1), `pageSize` (default 30, max 100).
- **Filter / order:** only `IsActive` reasons, ordered by `Id`.
- **Response:** **200**, `Data = PagedResponse<DeliveryFailureReasonDto>` where `DeliveryFailureReasonDto = { Id: int, NameAr: string, IsActive: bool }` (the Arabic label is mapped from the entity's `ReasonAr`), `Message: "تم جلب أسباب تعذر التوصيل بنجاح"`.
- **Errors:** none defined in code.
- **Frontend note:** closes the old A1.1 gap — the admin app no longer has to hardcode reason ids 1–4.

### 7.17 GET `/api/v1/admin/settings` — `[Authorize(Roles = "Admin,Staff")]`
Reads the store settings (free-delivery toggle + threshold).
- **Response:** **200**, `Data = StoreSettingsDto { FreeDeliveryEnabled: bool, FreeDeliveryThreshold: decimal }`, `Message: "تم جلب إعدادات المتجر بنجاح"`.
- **Errors:** none — this endpoint **never 404s**: when no `StoreSettings` row exists it returns the defaults `{ FreeDeliveryEnabled: false, FreeDeliveryThreshold: 500 }`.
- **Frontend note:** closes the old A1.5 gap (read side).

### 7.18 PUT `/api/v1/admin/settings` — `[Authorize(Roles = "Admin,Staff")]`
Updates the store settings, and **creates the row if it does not exist** (upsert).
- **Request body — `UpdateStoreSettingsRequest`:** `FreeDeliveryEnabled: bool`, `FreeDeliveryThreshold: decimal` (FluentValidation validator wired on the controller).
- **Rules:** `FreeDeliveryThreshold` must be `≥ 0`; the stored value is rounded to the money scale (2 dp).
- **Response:** **200**, `Data = StoreSettingsDto`, `Message: "تم تحديث إعدادات المتجر بنجاح"`.
- **Errors:** 400 `VALIDATION_ERROR` ("حد التوصيل المجاني يجب ألا يقل عن صفر").
- **Frontend note:** closes the old A1.5 gap (write side).

---

## 8. Notifications — admin — `api/v1/admin/notifications` (2 endpoints)

**Auth:** class-level `[Authorize(Roles = "Admin,Staff")]` on `AdminNotificationsController`. **No endpoint is public.**
Telegram notification rows are the Outbox: one row per order (unique index on `OrderId`), written in the same transaction as order creation, message in Arabic from the order snapshot. Background worker runs every 30 s, max 3 attempts, backoff 1/5/15 minutes; a Failed row stays Failed until retried. Missing Telegram config logs one warning and the API runs normally.
`TelegramNotificationDto { Id: int, OrderNumber: string, Status: TelegramNotificationStatus, RetryCount: int, NextRetryAt: DateTime?, SentAt: DateTime? }` — no token, chat id or message text in the response. Statuses: `Pending`, `Sent`, `Failed` (a `Retried` enum value exists but is never set by the code read).

### 8.1 GET `/api/v1/admin/notifications` — `[Authorize(Roles = "Admin,Staff")]`
List notification rows, newest first (`CreatedAt` desc, then `Id` desc).
- **Query:** `Page?`, `PageSize?`, `status?` (`TelegramNotificationStatus`), `orderNumber?` (exact match, trimmed).
- **Response:** **200**, `Data = PagedResponse<TelegramNotificationDto>`.

### 8.2 POST `/api/v1/admin/notifications/{id:int}/retry` — `[Authorize(Roles = "Admin,Staff")]`
Re-queue a Failed notification: sets status back to `Pending` and `NextRetryAt` to now. Does **not** reset `RetryCount`.
- **Response:** **200**, `Data = TelegramNotificationDto` (message "تمت إعادة جدولة الإشعار").
- **Errors:** 404 `NOT_FOUND` (no row with this id); 409 `CONFLICT` (row is not Failed — e.g. already Sent or Pending).

---

## Analysis — gaps and risks before the frontend

Evidence is from the code read on `main` (`b12b550`, after PR #4 merged Phase 4). Only claims actually read are listed; anything not verified is marked as such.

### A1. Missing endpoints the frontend will need

1. **No endpoint lists delivery-failure reasons (blocks the admin app).** — **RESOLVED in PR #5: see §7.16 (`GET /api/v1/admin/delivery/failure-reasons`).** Original finding: `POST …/delivery-failed` requires a `DeliveryFailureReasonId` from the seeded set (Ids 1–4, see §7), but no route and no `IDeliveryService` method lists them. The admin app must hardcode the 4 ids/labels, or a new `GET /api/v1/admin/delivery/failure-reasons` endpoint is needed. (Verified: `AdminDeliveryController.cs`, `AdminOrdersController.cs`, `IDeliveryService.cs`.)
2. **No endpoint creates the first admin (blocks first use of the admin app).** — **RESOLVED in PR #5 by bootstrap seeding, not by an endpoint:** `AdminUserSeeder` creates the first admin at startup from the `Admin:SeedPhone` / `Admin:SeedPassword` configuration (it no-ops with a warning when they are missing or invalid). Original finding: No admin-management controller exists; `RegisterRequest` has no role field and `RegisterAsync` only creates/updates a `Customer` row; `MarketDbContext` seeds no `AdminUser` (only a unique index on `AdminUsers.Phone`). The first admin must be inserted directly in the database. (Verified: controller list, `IdentityController.cs`, `IdentityService.cs`, `MarketDbContext.cs`.)
3. **No "my orders" endpoint for a logged-in customer.** — **RESOLVED in PR #5: see §1.14 (`GET /api/v1/identity/orders`).** Original finding: A customer can only track one order at a time via `GET /api/v1/orders/{orderNumber}?phone=…`. There is no `GET /api/v1/identity/orders` (or similar) listing the caller's past orders — only the admin list exists (`GET /api/v1/admin/orders`). The customer app cannot show an order history without it. (Verified: `OrdersController.cs`, `IdentityController.cs`.)
4. **No customer profile endpoint.** — **RESOLVED in PR #5: see §1.13 (`GET /api/v1/identity/me`).** Original finding: There is no `GET /api/v1/identity/me` (or similar) returning the logged-in customer's name/phone/username/verification state. The customer app must decode the JWT claims or re-use the login response. (Verified: `IdentityController.cs`.)
5. **No store-settings endpoint.** — **RESOLVED in PR #5: see §7.17–7.18 (`GET`/`PUT /api/v1/admin/settings`; `PUT` upserts the row and `GET` never 404s, A2.6 is therefore also handled).** Original finding: `StoreSettings` exists in the Domain (free-delivery toggle + threshold), and checkout reads it (free delivery if enabled and subtotal ≥ threshold; 500 `INTERNAL_ERROR` if no row exists), but no endpoint reads or updates it. The admin app cannot show or change the free-delivery setting. (Verified: no settings route in any controller; `OrderingCheckoutService.cs` reads `StoreSettings`.)
6. **No delete endpoints for zones, slot templates, couriers, categories, or products** — deactivation via `IsActive` is the only removal mechanism, which matches the base standards (no soft delete, `IsActive` only), but the admin app must be built around "disable", not "delete". There is also no endpoint to **unassign** a courier or to **list orders by courier**. (Verified: `AdminDeliveryController.cs`, `CatalogController.cs`.)
7. **No category update/deactivate endpoint.** — **RESOLVED in PR #5: see §2.12 (`PUT /api/v1/catalog/categories/{id}`) and §2.13 (`PATCH /api/v1/catalog/categories/{id}/active`).** Original finding: Categories can be created and listed, but not updated or deactivated (`PUT/PATCH /catalog/categories/{id}` does not exist). The admin app cannot fix a category name or hide a category. (Verified: `CatalogController.cs`.)
8. **No endpoint lists a customer's own addresses by zone for checkout** — not a gap in practice: `GET /api/v1/identity/addresses` covers it, and checkout accepts a saved `AddressId`.

### A2. Known bugs in the code that will surface in the frontend

1. **Quantity update wipes a fixed weighed price.** `PUT /api/v1/admin/orders/{orderNumber}/items/{itemId}` sets `item.FinalPrice = item.EstimatedPrice` (`OrderingAdminService.cs`). If staff fixed the actual weight and then change the quantity, the fixed price is lost and `FinalTotal` goes back to an estimate. (Known from earlier reviews; still present on `main`.)
2. **Checkout with a new address fails for a customer who already has 5 saved addresses.** `POST /api/v1/orders` auto-saves a new address for registered customers and returns 409 `ADDRESS_LIMIT_REACHED` when they already have 5 — so a customer with 5 addresses cannot check out with a new (unsaved) address at all. Needs a decision: allow checkout without saving, or keep blocking. (Verified: `OrderingCheckoutService.cs`.)
3. **Cart duplicate lines — RESOLVED for selection-aware adds (2026-12-27, branch `feature/admin-dashboard`).** Adding the same product now **increments the existing line when the selection matches** (`ProductId` + `SelectionMode` + `SelectionUnitValue`); only a **different selection** (½ kg vs 50 EGP, or two different custom weights) creates a second line, which is the intended behaviour so a weight and an amount are never silently merged (`OrderingCartService.cs`). The customer app sends the selection on every add/update, so it no longer has to merge rows client-side. (Legacy carts with no selection still render, projected from their existing fields — see §3.)
4. **`delivery-failed` called twice silently overwrites the reason.** No check that the order already failed — the second call replaces `DeliveryFailedReasonId`/`DeliveryFailedAt` (it does log old → new). The admin app should disable the button after the first failure, or the backend should decide on a rule. (Verified: `DeliveryService.cs` — `MarkDeliveryFailedAsync`.)
5. **A slot template can be created for a disabled zone.** `POST /api/v1/admin/delivery/slot-templates` checks only that the zone exists, not that it is active. Instances for it will still be generated. (Verified: `DeliveryService.cs` — `ValidateSlotTemplateAsync`.)
6. **Checkout fails with 500 if no `StoreSettings` row exists.** `POST /api/v1/orders` returns 500 `INTERNAL_ERROR` when the settings row is missing (`OrderingCheckoutService.cs`). The frontend cannot distinguish this from a server crash; the row must be seeded/verified before launch.

### A3. Inconsistencies the frontend must handle

1. **Envelope inconsistency — some success responses have no `Data` field.** `verify-phone`, `logout`, `forgot-password`, `reset-password`, `DELETE address`, and the three `PATCH …/active` endpoints return a non-generic `Result` → no `Data` key at all, while the base standards (§3) say every endpoint returns `ApiResponse<T>` with `Data` (possibly `null`). The Angular interceptor must tolerate a missing `Data` field.
2. **Two different 400 shapes.** FluentValidation failures return `Errors: ["VALIDATION_ERROR: <Arabic message>"]`, but a missing/invalid `date` on `GET /api/v1/admin/delivery/slot-instances` fails framework model binding with a **plain 400 outside the envelope**. The interceptor must handle a non-`ApiResponse` 400.
3. **`assign-courier` returns 409, not 404, for a missing/inactive courier.** A non-existent courier and an inactive courier both collapse into `CONFLICT` (409) — the admin app cannot tell "courier does not exist" from "courier is inactive" from the status code alone.
4. **`PUT /api/v1/catalog/products/{id}` cannot change category, pricing type, weight options, or availability.** The admin app must use the dedicated endpoints (`PATCH …/availability`, `PUT …/weight-options`); there is no way to move a product to another category or change its pricing type at all.
5. **Catalog validation is inline in the service, not FluentValidation** (`CatalogValidators.cs` does not exist). Behaviour is the same (400 `VALIDATION_ERROR`), but error-message wording differs from Identity/Ordering (e.g. the English message "Category name (Arabic) is required." instead of Arabic).
6. **`OrderNote` has no max-length rule** in the validator, while per-item notes are capped at 200 chars. A very long order note is accepted.
7. **`PATCH …/active` with an omitted `IsActive` binds as `false`.** `SetActiveRequest.IsActive` is a non-nullable `bool` — the frontend must always send it explicitly, or a missing field silently deactivates the zone/template/courier.
8. **Enum serialization was not verified** in the files read — whether `OrderStatus`/`DeliveryType`/`PricingType` are serialized as strings or numbers in JSON was not confirmed from the code read. The frontend must check the real response (Swagger / a live call) before building its models.
9. **Refresh-token lifetime in days was not verified** — the `TokenService` file was not found at the guessed path during this read. The 30-day policy comes from the Phase 1 decision, not from code read here.

### A4. Auth / security — checked, no new holes found on main

- All admin write endpoints carry `[Authorize(Roles = "Admin,Staff")]` — including Catalog writes (the base-standards §13 gap is closed in code; the stale doc comment in `CatalogController.cs` still says "until JWT auth lands").
- Cart and Orders customer endpoints are `[AllowAnonymous]` by design (guest checkout), but they enforce the rules in code: non-Customer roles get 403, guest tracking requires order number + phone together (mismatch → 404, not a different error), and a registered customer's checkout phone must match the account phone.
- No endpoint returns an entity instead of a DTO in the controllers read, and no endpoint returns a password, OTP, token, or chat id. (The connection string still present in `appsettings.json` in the public repo is a repo-hygiene issue, not an endpoint issue.)
- **Not verified from code reads:** whether Swagger/OpenAPI is enabled (the frontend prompt tells the AI to discover endpoints from the controllers — this document now serves that purpose instead).

### A5. What would block the Angular apps

**Update (PR #5, merged 2026-12-09): every blocker listed here has been cleared.** A1.1–A1.5 all shipped — §7.16, `AdminUserSeeder`, §7.17–7.18, §1.13, §1.14, §2.12–2.13. The original assessment is kept below for history.

- **Customer app — was blocked on:** (A1.3) no "my orders" endpoint — order history could not be built; (A1.4) no profile endpoint. **Now unblocked** — see §1.14 and §1.13.
- **Admin app — was blocked on:** (A1.1) no failure-reasons list endpoint — the `delivery-failed` form needed the 4 ids hardcoded; (A1.2) no first-admin creation; (A1.5) no store-settings endpoint. **Now unblocked** — see §7.16, the `AdminUserSeeder` bootstrap, and §7.17–§7.18.
- **Both apps — still to handle before launch:** (A3.1–A3.2) the interceptor must tolerate missing-`Data` successes and a non-envelope 400; (A3.8) enum serialization must be confirmed from a live response (the frontend build has since confirmed these are **numeric** on the wire). A2.6 (no `StoreSettings` row → checkout 500) is now handled server-side: `GET /api/v1/admin/settings` returns defaults and `PUT` upserts (§7.17–7.18).
- **Nothing blocks Phase 5** — the A1 gaps this list used to gate on no longer exist on `main`.
