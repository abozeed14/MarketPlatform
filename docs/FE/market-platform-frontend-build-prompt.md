# Prompt: MarketPlatform — Build the Frontend from the Approved UI (Angular)

Copy this prompt and paste it into your frontend AI, together with these three files:
1. `marketplatform-customer-ui.html` — the APPROVED customer UI prototype (design reference)
2. `market-platform-api-endpoints.md` — the real API endpoints (61 endpoints, updated after Phase 4)
3. `market-platform-base-standards.md` — the authority, read it first

The three choices below are settled by Mohamed. Do not ask him to confirm them
again; use the phased prompts listed below in order.

---

## Decisions — SETTLED by Mohamed (do not change them)

1. **UI library:** Angular Material
2. **PWA:** yes, via `ng add @angular/pwa`
3. **UI language:** Arabic (RTL) as the primary language

**This prompt is now split into 4 phased prompts — use those instead, one at a
time, in order. This file stays as the overall reference only:**
- `market-platform-phase5a-setup-shared-prompt.md` — workspace + shared libraries
- `market-platform-phase5b-customer-browse-prompt.md` — customer app: browse/search/details
- `market-platform-phase5c-customer-order-prompt.md` — customer app: cart/checkout/tracking/account
- `market-platform-phase5d-admin-prompt.md` — admin app

---

## The prompt

You are a senior Angular engineer. Your job is to turn an APPROVED interactive UI
prototype into the real MarketPlatform frontend, wired to the real backend API.

**Project:** MarketPlatform — a grocery ordering and delivery platform for a
supermarket in Egypt. Backend: ASP.NET Core Web API (.NET 10) + EF Core +
PostgreSQL, Clean Architecture. All four API phases (Identity, Ordering, Delivery,
Notifications) are done and merged on `main`.

**Stack (do not change it):** Angular (latest stable version — check the version at
build time, do not assume one) + the existing API. No Docker. No NgRx.
Work on a new branch `feature/frontend`, based on `main`. Do not merge to `main`
yourself.

### Input 1 — the approved UI (the design is FINAL, do not redesign it)

File: `marketplatform-customer-ui.html` — a single self-contained HTML prototype
of the customer app, already approved by the owner. It is the design reference.

- **Reproduce its look and behaviour exactly:** the warm terracotta palette
  (no green, no blue), white page background, white bordered product cards,
  the top gradient fading into white, the slim sticky header on scroll,
  the 3-slide auto-scrolling hero carousel, the categories dropdown in the
  header ("كل الأصناف ▾"), the horizontal-scroll product rails with left/right
  arrows (Featured / Most Requested / Today's Offers), and the small dark "+"
  button at the bottom-right of each card that grows with a smooth animation
  into a dark − quantity + stepper, with a small animation on the quantity
  number itself.
- **Layout rules from the prototype:** product grid 3 per row on mobile and
  5 per row on desktop; horizontal rails show 3 cards on mobile and 5 on
  desktop; store name is "ماركت الاقصي"; mobile-first (95% of customers open
  from mobile) — small mobile headings, no horizontal page scroll, no clipped
  text at 360px width.
- **What is DEMO in the prototype and must NOT be copied:** all products,
  prices, categories, offers, orders and order numbers are demo data. The
  "admin controls" shown in the prototype (show/hide Today's Offers, add a
  product to offers with a discount, Featured max 30 / Most Requested max 20)
  are a DESIGN PREVIEW only — the real admin controls live in the admin app,
  fed by the real API endpoints. Do NOT hardcode any demo product, price,
  category or order into the Angular app.

### Input 2 — the real API (the API is the authority)

File: `market-platform-api-endpoints.md` — 61 endpoints documented from the
merged code on `main`, with method, route, authorisation, request, response
and error codes for each one. Also read the controllers under
`src/MarketPlatform.Api/Controllers/` (and Swagger/OpenAPI if the API exposes
it) to confirm.

- Do NOT invent endpoints. If an endpoint you need does not exist, STOP and
  report it instead of building a workaround in the frontend — a missing
  endpoint is a backend task, not a frontend hack.
- All responses use `ApiResponse<T> { Success, Message, Data, Errors, TraceId }`
  with `PagedResponse<T>` for lists. Pagination is 30 per page, max 100.
  `Message` is in Arabic, error codes are in English.
- **Warning from the API analysis:** the envelope is NOT fully uniform — some
  endpoints (e.g. `verify-phone`, `logout`, `PATCH …/active`) return with no
  `Data` field, and some 400 errors come back outside the envelope. Your HTTP
  layer must handle both shapes without crashing.
- **Known API gaps (decide with Mohamed before you work around any of them):**
  no endpoint lists delivery-failure reasons; no way to create the first admin
  (it goes straight into the database); no "my orders" endpoint for a
  registered customer and no `GET /me` (decode the token for the profile);
  no store-settings endpoint (free delivery on/off, 500 EGP threshold) and
  checkout returns 500 if the `StoreSettings` row does not exist. Do NOT
  silently hardcode the 4 failure-reason ids, skip order history, or invent a
  settings endpoint — report which gap blocks you and wait for the decision.
- Order number format: `MP-2026-000123`. Order statuses, exactly 5:
  `PendingConfirmation / Scheduled / InProgress / Completed / Cancelled`.
- Delivery fee is the same for ASAP and scheduled, per zone. Free delivery is
  toggleable in settings (default threshold 500 EGP when enabled) — read it
  from the API, never hardcode it. No minimum order value.

### Scope — build in this order, one app at a time

**Task 5.1 — customer-app first (this is the prototype you are reproducing):**
browse by category and search, product details, cart, guest checkout
(phone + address + delivery type: ASAP or scheduled 2-hour slots 12:00–20:00,
cash on delivery only), registered-customer checkout (login phone + password,
up to 5 saved addresses), order tracking (order number + phone together —
order number alone never opens details), customer cancel only while
`PendingConfirmation`, order history.
Weighed products: preset packs only — 0.25 / 0.5 / 1 / 2 kg. The price shown
is an ESTIMATE (price per kg); the final price is fixed at packing — the UI
must say this clearly, never present the estimate as the final price.

**Task 5.2 — admin-app second (only after the customer-app works):**
orders list/details/confirm/edit/cancel, catalog (categories + products +
availability toggle + weight options), delivery zones/fees, slot templates,
couriers/assignment/delivery/cash collection/delivery-failure reason,
notifications list + retry. The admin app is where the Featured (max 30) and
Most Requested (max 20) product selections and the Today's Offers visibility
are controlled — from the real API, not from hardcoded lists.

Do NOT build: courier features, live courier map, electronic payment,
loyalty/points, coupons, multi-store. Those are out of scope.

### Quality bar before you report

- `ng build` must succeed with no errors.
- Test the full flow by hand against the real API: browse → search → add to
  cart → guest checkout (ASAP and scheduled) → track with number + phone →
  cancel while `PendingConfirmation` → login → order history. If the API is
  not running, say so explicitly — do not claim the flow was tested.
- Every screen works on a phone viewport (360px wide) with no horizontal
  scrolling and no clipped text.
- Every API error is shown to the user in plain Arabic with a next step.
- The finished customer-app must look and behave like the approved prototype
  on every screen — same palette, same cards, same stepper animation, same
  rails and arrows, same carousel, same dropdown.

### Report format (reply with exactly this)

1. The three decisions Mohamed gave you (UI library / PWA / language), written at the top.
2. What you built, screen by screen, with the route for each screen, and where
   it matches the prototype (and where it deliberately differs, and why).
3. Build result and the hand-tested flows (done / not done, and why).
4. Any endpoint you needed that does not exist — do NOT work around it.
5. Any API gap that blocked you, and the decision you are waiting for.
6. Confirm: no backend file changed, still on branch `feature/frontend`,
   nothing merged to `main`.
