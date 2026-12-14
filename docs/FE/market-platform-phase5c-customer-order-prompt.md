# Prompt: Phase 5C — Customer App: Cart, Checkout, Tracking, Account

Give this prompt to the frontend AI, together with these files:
1. `marketplatform-customer-ui.html` — the approved UI (design reference — reproduce it exactly)
2. `market-platform-api-endpoints.md` — the real API (61 endpoints)
3. `market-platform-base-standards.md` — the authority

## Preconditions (do not start if any of these is missing)

- Phase 5A (workspace + shared libraries) and Phase 5B (browse/search/details)
  are done and merged.
- You work on branch `feature/frontend`, based on `main`. Do not merge to `main`.
- Settled decisions: Angular Material, PWA, Arabic RTL. Store name: "ماركت الاقصي".

## Scope — ONLY this phase. Nothing else.

Build ONLY the customer-app ordering flow, using the shared components from
Phase 5A. Do NOT build the admin app.

### 5C.1 — Cart (route `/cart`)

- Cart as an invoice-style list: product, quantity stepper, line total,
  delivery fee and total visible BEFORE checkout — never a surprise at the end.
- Free-delivery progress: show how much is left to reach free delivery
  (threshold from the API, default 500 EGP when enabled) — read it from the
  API, never hardcode it.
- Cart persists as far as possible (guest by phone, registered customer by token).

### 5C.2 — Checkout (route `/checkout`)

- Guest checkout: no account required — phone + address + zone + delivery type.
- Delivery type: ASAP (24h) or scheduled — 2-hour slots 12:00–20:00,
  today + tomorrow only, at least 2 hours before the slot start.
- Payment: cash on delivery ONLY.
- Registered-customer checkout: login with phone + password, up to 5 saved
  addresses, choose one.
- Order number format: `MP-2026-000123`. Show the order number + phone on the
  success screen (tracking needs both).
- Weighed products: final price is fixed at packing — the UI must say the
  shown price is an estimate.
- **Known API gap:** checkout returns 500 if the `StoreSettings` row does not
  exist. If you hit this, STOP and report it — do not work around it.

### 5C.3 — Tracking, account, order history

- Tracking (route `/track`): order number + phone TOGETHER — order number
  alone never opens details. Show the 5-status timeline:
  `PendingConfirmation / Scheduled / InProgress / Completed / Cancelled`.
- Customer cancel: only while the order is `PendingConfirmation`.
- Account: login, addresses (max 5), order history.
  **Known API gap:** there is no "my orders" endpoint and no `GET /me` on
  the API yet — decode the token for the profile, and if order history is
  blocked by the missing endpoint, STOP and report it instead of inventing
  an endpoint or hardcoding history.

## Verification

1. `ng build customer-app` succeeds, 0 errors.
2. Hand-test the full flow against the real API: add to cart → guest checkout
   (ASAP and scheduled) → track with number + phone → cancel while
   `PendingConfirmation` → login → order history. If the API is not running,
   say so explicitly — do not claim it was tested.
3. Every screen works at 360px width; every API error is shown in plain
   Arabic with a next step.

## Report (reply with exactly this)

1. What you built, screen by screen, with routes.
2. Build result and hand-tested flows (done / not done, and why).
3. Any endpoint you needed that does not exist — do NOT work around it.
4. Any API gap that blocked you, and the decision you are waiting for.
5. Confirm: no backend file changed, still on `feature/frontend`, nothing merged.
