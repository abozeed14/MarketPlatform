# Prompt: Phase 5B — Customer App: Browse, Search, Product Details

Give this prompt to the frontend AI, together with these files:
1. `marketplatform-customer-ui.html` — the approved UI (design reference — reproduce it exactly)
2. `market-platform-api-endpoints.md` — the real API (61 endpoints)
3. `market-platform-base-standards.md` — the authority

## Preconditions (do not start if any of these is missing)

- Phase 5A is done and merged (workspace, Angular Material, PWA, shared
  libraries: ProductCard, QuantityStepper, ProductRail, CategoriesDropdown,
  HeroCarousel, CartBar, ApiService, auth, utils).
- You work on branch `feature/frontend`, based on `main`. Do not merge to `main`.
- Settled decisions: Angular Material, PWA, Arabic RTL. Store name: "ماركت الاقصي".

## Scope — ONLY this phase. Nothing else.

Build ONLY the customer-app browse experience, using the shared components
from Phase 5A. Do NOT build cart, checkout, tracking, account or the admin app.

### 5B.1 — Home (route `/`)

Reproduce the approved prototype home screen exactly:
- Slim sticky header on scroll (one row: name + categories dropdown +
  search icon + cart), top gradient fading into white, white page background.
- Hero carousel: 3 slides, auto-scroll every ~4.5s, dots, manual swipe.
  Slide 1: product variety + features (fast delivery 30–45 min, free delivery
  over 500 EGP, cash on delivery). Slide 2: 24-hour delivery + scheduled
  orders (2-hour slots 12:00–20:00). Slide 3: weekly re-order + weekly offers.
- Categories dropdown in the header ("كل الأصناف ▾").
- Product rails with left/right arrows, horizontal scroll:
  Featured (admin-chosen, max 30), Most Requested (max 20), Today's Offers
  (admin-controlled). Rails show 3 cards on mobile, 5 on desktop.
- Product grid "كل المنتجات": 3 per row on mobile, 5 on desktop.
- ProductCard everywhere: white bordered card, bold price, delivery-time
  line, small dark "+" at the bottom-right that grows smoothly into the
  stepper, quantity-number animation.
- Weighed products: preset packs only — 0.25 / 0.5 / 1 / 2 kg. Price shown
  is an ESTIMATE; the UI must say this clearly, never present it as final.

### 5B.2 — Catalog, search, product details

- Category pages: filter by category (from the dropdown or a category route),
  paginated 30 per page.
- Search: search icon in the header opens the search field (the owner has
  NOT finally decided whether search stays — build it, it is a one-line
  removal later if he drops it).
- Product details route: full product info, weight-pack picker for weighed
  products, add to cart with the same stepper behaviour.
- All data comes from the real API — do NOT copy demo products or prices
  from the prototype HTML. If an endpoint you need does not exist, STOP and
  report it; do not invent one and do not hardcode data.

## Verification

1. `ng build customer-app` succeeds, 0 errors.
2. Hand-test against the real API: home loads, rails scroll with arrows,
   dropdown filters by category, search returns results, product details
   open, + → stepper works with the number animation. If the API is not
   running, say so explicitly — do not claim it was tested.
3. Every screen works at 360px width: no horizontal page scroll, no clipped
   text, small mobile headings.

## Report (reply with exactly this)

1. What you built, screen by screen, with routes, and where it matches the
   prototype (and where it deliberately differs, and why).
2. Build result and hand-tested flows (done / not done, and why).
3. Any endpoint you needed that does not exist — do NOT work around it.
4. Confirm: no backend file changed, still on `feature/frontend`, nothing merged.
