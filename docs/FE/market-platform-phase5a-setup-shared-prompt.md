# Prompt: Phase 5A — Workspace Setup + Shared Libraries (Angular)

This is a frontend setup phase only. Do not begin feature-screen implementation
or work around an API gap in this phase.

## Read These Inputs First

Use the following files together:

1. `market-platform-frontend-instructions.md` — frontend architecture and
   implementation authority.
2. `market-platform-base-standards.md` — project-wide and backend contract
   authority.
3. `market-platform-api-endpoints.md` — documented API routes, DTOs, wire
   behavior, known gaps, and inconsistencies (61 endpoints).
4. `market-platform-frontend-build-prompt.md` — overall product scope and
   phase order.
5. `marketplatform-customer-ui.html` — approved customer UI reference. It
   contains demo data and demo admin controls; do not copy those into the app.

When these sources appear to conflict, follow the frontend instructions for
frontend architecture, the base standards and endpoint reference for backend
contracts, and the explicitly settled Mohamed decisions below for frontend
choices. Report any remaining conflict; do not silently invent a resolution.
The older open UI-library question in base-standards §14 is superseded by the
settled Angular Material decision below.

## Settled Decisions — Do Not Change

- **UI library:** Angular Material.
- **PWA:** yes, using `ng add @angular/pwa` for `customer-app`.
- **Primary language:** Arabic, RTL (`lang="ar"`, `dir="rtl"`).
- **Workspace:** one Angular workspace in `client/`, with
  `client/projects/customer-app/`, `client/projects/admin-app/`, and shared
  code in `client/libs/shared/`.
- No NgRx, no Docker, and no backend edits.

## Scope and Git Safety

Work only on a new `feature/frontend` branch based on `main`; do not merge to
`main` and do not commit unless explicitly requested. Before switching
branches, inspect `git status` and preserve all existing modified and
untracked files. Never discard or overwrite user work. If the required base
branch or local changes make the branch setup ambiguous, stop and report it.

Build only the workspace shells and shared foundations listed below. Do not
build customer or admin feature screens, business workflows, endpoint-specific
service methods, or demo product/category/order data.

### 5A.1 — Workspace

- Create an Angular workspace rooted at `client/` with the two application
  targets `customer-app` and `admin-app`. Use the latest stable Angular
  version available when implementation starts; record Angular, CLI,
  Material, and Node versions.
- Keep all frontend files inside `client/`. Shared paths are
  `client/libs/shared/ui/`, `data-access/`, `auth/`, and `utils/`; configure
  workspace projects and TypeScript aliases accordingly.
- Install and configure Angular Material with an RTL-ready warm theme based
  on the prototype: white page/cards, terracotta primary (prototype
  `#bc4519`), dark-brown text (`#33241a`), and dark accents. No green or blue.
- Apply Readex Pro to headings/prices and IBM Plex Sans Arabic to body text.
- Add PWA support to `customer-app`. Generate and verify its production
  manifest and service worker. Cache only the app shell/static assets; never
  cache authenticated API responses, tokens, or personal/order data.
- Apply the PWA schematic to the customer target explicitly
  (`ng add @angular/pwa --project customer-app`) and use a Node version
  supported by the selected Angular release.
- Set Arabic language and RTL at each app document root. No feature routes are
  required beyond the minimal shells.

### 5A.2 — Shared UI Foundations

All components are presentational: inputs in, user actions out; no HTTP calls
or business logic in components. Use Angular signals for local UI state. Match
the approved prototype without copying its demo data.

- **ProductCard and QuantityStepper:** white bordered rounded card, image area
  using only the API `ImageUrl` when supplied (otherwise a graceful non-image
  state, not a placeholder photo), product name clamped to two lines, bold
  API-provided price and optional delivery-time label supplied by the parent.
  The API product DTO has no delivery-time field; do not copy the prototype's
  demo ETA or make an unsupported delivery promise. The small dark `+` control
  sits at the lower inline-start (right in
  RTL) and expands smoothly into a dark minus / quantity / plus stepper; the
  quantity animates on change. Respect reduced-motion preferences. For weighed
  products, label API-provided prices as estimates and use only active preset
  weights returned by the API. Emit actions; do not calculate prices or cart
  totals in the component.
- **ProductRail:** horizontal scroll with snap, swipe, previous/next arrows,
  three visible cards on mobile and five on desktop.
- **CategoriesDropdown:** the header control labelled "كل الأصناف ▾", dark
  button, rotating chevron, selected-row checkmark, and accessible open/close
  behavior. The API category DTO has no icon field; use a generic icon unless
  a real icon is supplied later. Do not hardcode category names or mappings.
- **HeroCarousel:** accepts slide data as inputs, supports three slides,
  auto-advances every approximately 4.5 seconds, dots, and touch/swipe
  navigation. Pause auto-advance while the user interacts, and respect reduced
  motion and accessible keyboard/focus behavior. Do not embed demo products,
  offers, prices, or unsupported delivery claims in the component.
- **CartBar:** sticky total and checkout action, driven by parent inputs.
  Display the API's estimate notice when the cart contains weighed products;
  never calculate or imply a final weighed-product price locally.

At the 360px mobile viewport, components must not cause horizontal page
scrolling or clipped text. Use accessible labels and visible keyboard focus.

### 5A.3 — Shared Data Access, Auth, and Utilities

- **API models and service foundation:** define typed TypeScript models from
  the endpoint reference's actual request/response DTOs. Match the JSON
  wire shape (camelCase), not C# property casing. Do not use `any`, add
  undocumented fields, or invent endpoints.
- **Pagination:** use query parameters `page` and `pageSize`; response
  `PagedResponse<T>` fields are `items`, `page`, `pageSize`, `totalCount`,
  `totalPages`. Defaults are page 1 / size 30; clamp size to 100. Do not use
  `pageNumber`.
- **Enum wire format is unresolved in the endpoint analysis.** Inspect the
  current API serialization configuration, Swagger, or a live response before
  locking enum wire types. If unavailable, record this as unverified and do
  not claim enum models are confirmed.
- **ApiService:** obtain the base URL from app environment configuration. Do
  not put secrets or tokens in environment files.
- **HTTP interceptor:** attach the access JWT only to this API's requests
  when appropriate; never send credentials to unrelated origins or send the
  refresh token as a bearer token. Preserve optional customer auth for
  authenticated cart/checkout calls while allowing guest calls. Add an
  `X-Correlation-Id` per request. Handle camelCase envelopes both with and
  without `data`, plus non-envelope framework 400 responses, without
  crashing. Expose typed success/error results; preserve `message`, `errors`,
  and `traceId` where present. Map failures to plain Arabic guidance with a
  next step; never show raw English error codes.
- **Auth:** implement token storage only through `TokenService`; login/logout
  helpers; `AuthGuard`; and role checks for `Admin`/`Staff` versus `Customer`.
  Access JWT lifetime is one hour; follow the 30-day rotating refresh-token
  policy. On 401, perform one serialized/single-flight refresh to avoid
  concurrent reuse of a rotating refresh token, retry the original request
  at most once, and never refresh the refresh/login/logout request itself.
  On refresh failure, clear the session and redirect to login. Never log
  tokens or passwords. Guards are navigation UX only; API authorization is
  the security boundary.
- **Utilities:** EGP formatting, UTC-to-Africa/Cairo display formatting, and
  form validators. Phone validation must accept the API-supported Egyptian
  forms (`01[0125]XXXXXXXX`, `+20` plus the mobile digits, and `0020` form),
  normalize consistently to `+20`, and not reject valid international input
  merely because it does not start with `01`.

### 5A.4 — API Gaps and Non-Goals

- Do not invent a settings, profile, order-history, or delivery-failure-reason
  endpoint. Do not hardcode the four delivery-failure reason ids/labels.
- No customer profile endpoint exists; when a later feature needs profile
  claims, use the login response or decoded JWT claims as documented, not a
  fabricated `/me` request.
- The missing customer order-history endpoint blocks that feature in Phase 5C;
  the missing failure-reasons list, first-admin provisioning, and settings
  endpoint affect Phase 5D. Report them for a decision when the relevant
  phase is reached; they do not require workarounds in Phase 5A.
- The endpoint reference also documents no Featured / Most Requested /
  Today's Offers selection or visibility routes, and no matching product DTO
  fields. Do not build these controls or fabricate rails/data unless the API
  contract is updated before those later phases.
- The API has success responses without `data` and some plain 400 responses.
  Explicitly test and support these shapes.
- No products are seeded. Do not reuse prototype products, prices, categories,
  offers, orders, order numbers, or admin demo controls.

## Verification

1. From the `client/` workspace root, `ng build customer-app` and
   `ng build admin-app` succeed with zero errors.
2. A production customer build emits the PWA manifest and service worker;
   confirm API/authenticated data is not configured for caching.
3. Exercise shared UI in a temporary smoke page or component tests, including
   ProductCard `+` to stepper and quantity animation. Remove temporary pages
   and fixtures before reporting; test fixtures must not use prototype data
   or ship in runtime bundles.
4. Add focused tests for envelope-with-data, envelope-without-data,
   non-envelope 400, request correlation id, bearer attachment boundaries,
   and one-time serialized refresh behavior.
5. Check 360px RTL rendering for overflow/clipped text and keyboard focus.
   Since Phase 5A has no feature flows, do not claim business flows were
   tested against the API.
6. Confirm no backend file changed and report the actual branch/status. Do not
   claim `feature/frontend` or a clean worktree unless verified.

## Report

1. Repeat the settled decisions and list installed tool versions.
2. Show the workspace tree (folders only) and summarize the shared foundations.
3. Report both builds, PWA output, UI checks, and focused test results.
4. List unresolved items, including enum serialization if not verified, and
   API gaps deferred to later phases.
5. Confirm backend files unchanged, branch and worktree status, and that
   nothing was merged or committed.
