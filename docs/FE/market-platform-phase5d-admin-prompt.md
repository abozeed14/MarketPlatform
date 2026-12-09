# Prompt: Phase 5D — Admin App

Give this prompt to the frontend AI, together with these files:
1. `market-platform-api-endpoints.md` — the real API (61 endpoints)
2. `market-platform-base-standards.md` — the authority
3. `marketplatform-customer-ui.html` — design reference for the shared components only (ProductCard, stepper, rails — reuse the same look)

## Preconditions (do not start if any of these is missing)

- Phases 5A, 5B and 5C (workspace + shared libraries + full customer app)
  are done and merged.
- You work on branch `feature/frontend`, based on `main`. Do not merge to `main`.
- Settled decisions: Angular Material, PWA, Arabic RTL.

## Scope — ONLY this phase. Nothing else.

Build ONLY the admin-app, using the shared libraries from Phase 5A
(ProductCard, QuantityStepper, ApiService, auth, guards). Do NOT change the
customer-app and do NOT touch the backend.

### 5D.1 — Access

- Login with phone + password, roles Admin/Staff only (`RoleGuard`).
- **Known gap:** there is no way to create the first admin from the API —
  the first admin goes straight into the database. Do not build a public
  admin-registration screen.

### 5D.2 — Screens (route per screen)

- **Orders** (`/admin/orders`): list (paginated 30), details, confirm,
  change status, edit quantities, delete/substitute an unavailable product,
  fix actual weight + final price for weighed products, cancel with reason.
- **Catalog** (`/admin/catalog`): categories + products, availability toggle
  per product, weight options per product.
- **Delivery** (`/admin/delivery`): zones + fees, slot templates/instances,
  couriers, assignment, delivery outcome, cash collection (only by the
  assigned active courier — enforced by the API), delivery-failure reason.
  **Known gap:** no endpoint lists the delivery-failure reasons — if this
  blocks the delivery-failed screen, STOP and report it instead of hardcoding
  the 4 reason ids.
- **Store settings** (`/admin/settings`): free-delivery toggle + threshold.
  **Known gap:** no store-settings endpoint exists yet — if this blocks the
  screen, STOP and report it instead of inventing an endpoint.
- **Notifications** (`/admin/notifications`): list (filter by status and
  order number) + retry for Failed rows (409 if the notification is not Failed).
- **Featured / Most Requested / Today's Offers controls:** this is where the
  admin chooses the Featured products (max 30), the Most Requested products
  (max 20) and the Today's Offers visibility + products + discounts — from
  the real API. The limits (30/20) are internal only and must NEVER be shown
  to customers; the admin screen may show them.

## Verification

1. `ng build admin-app` succeeds, 0 errors. `ng build customer-app` still succeeds.
2. Hand-test against the real API: login as admin, open each screen, confirm
   an order, assign a courier, collect payment, retry a failed notification.
   If the API is not running, say so explicitly — do not claim it was tested.
3. A customer token gets 403 on every admin screen; no token gets redirected to login.

## Report (reply with exactly this)

1. What you built, screen by screen, with routes.
2. Build result and hand-tested flows (done / not done, and why).
3. Any endpoint you needed that does not exist — do NOT work around it.
4. Any API gap that blocked you, and the decision you are waiting for.
5. Confirm: no backend file changed, still on `feature/frontend`, nothing merged.
