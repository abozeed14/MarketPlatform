# Phase 5A Prompt — Alignment Review

**Review date:** 2026-12-08  
**Outcome:** The Phase 5A prompt is aligned for use as the setup/shared-foundation handoff. This review validates the prompt; it does not claim that the Angular workspace or application code has been built.

## Sources Reviewed

- `market-platform-frontend-build-prompt.md` — settled frontend decisions, overall customer/admin scope, approved prototype constraints, API gap policy, and product-level quality bar.
- `market-platform-base-standards.md` — global project/API rules, response contract, pagination, authentication policy, phone handling, frontend contract, and non-negotiables.
- `market-platform-api-endpoints.md` — 61 documented endpoints, request/response DTOs, auth rules, wire-shape inconsistencies, endpoint gaps, and unresolved enum serialization.
- `market-platform-frontend-instructions.md` — Angular workspace layout, component/service boundaries, signals, API integration, auth flow, UI rules, and quality checklist.
- `marketplatform-customer-ui.html` — approved Arabic RTL prototype, visual tokens, component behavior, responsive layout, accessibility cues, and clearly marked demo-only content.
- `market-platform-phase5a-setup-shared-prompt.md` — revised and checked against the sources above.

## Project Requirements Carried Forward

- **Customer app:** browse/search/catalog details, cart, guest and registered checkout, ASAP or scheduled delivery slots, cash on delivery, phone-plus-order-number tracking, cancellation only while `PendingConfirmation`, saved addresses (maximum five), and order history only if its required API exists. Scheduled slots are today/tomorrow with at least two hours' lead time and must match the selected zone. Order numbers use `MP-YYYY-000123`. Weighed items use preset packs (0.25 / 0.5 / 1 / 2 kg); API prices are estimates until packing fixes actual weight.
- **Admin app:** order handling, catalog and availability, weighed options, delivery zones/fees, slots, couriers/assignment/delivery/cash collection, delivery failures, and notification retry. Promotion controls and settings are blocked where the documented API has no supporting route/fields.
- **Business/API invariants:** `/api/v1/` routes only; no invented endpoints; backend owns all prices, totals, and fees; COD only; no minimum order; no inventory beyond manual availability; free-delivery behavior/threshold must come from backend settings; no soft delete (deactivate where supported); exactly five order statuses; tracking must match both order number and phone.
- **Out of scope:** courier-facing features, live courier map, electronic payment, loyalty/points, coupons, and multi-store.
- **Overall release checks:** successful Angular builds, real-API hand testing or an explicit statement that it was not possible, 360px mobile without horizontal page overflow/clipping, plain-Arabic errors with next steps, no demo data in shipped code, no backend edits, and no merge to `main`.

## Alignment Checks

| Area | Source requirements | Phase 5A prompt result |
|---|---|---|
| Owner decisions | Angular Material, PWA, Arabic RTL, no NgRx, no Docker, no backend changes. | Preserved as settled; the older open UI-library item in base-standards §14 is explicitly superseded. The stale “wait for confirmation” gate in the overall prompt was removed. |
| Workspace layout | Frontend instructions require one Angular workspace, two apps, and shared code. | Clarified exact paths as `client/projects/{customer-app,admin-app}` and `client/libs/shared/{ui,data-access,auth,utils}`. |
| Scope boundaries | Phase 5A builds shells/shared foundations only; screens and business flows are later phases. | Explicitly prohibits feature screens, business workflows, endpoint-specific feature services, and demo data. |
| Component design | Prototype and frontend instructions specify RTL, terracotta/brown palette, cards, rails, dropdown, carousel, cart bar, mobile layout, and reduced-motion support. | Preserved in component acceptance criteria; components remain presentational and data-driven. |
| Product imagery and ETA | Product `ImageUrl` is optional; the product DTO has no delivery-time field. The prototype contains demo product images and a demo ETA. | Uses API image URLs only, allows an optional parent-supplied delivery label, and prohibits copying demo photos or the demo ETA. |
| Product pricing | Base standards and API say the backend owns price/total/fee calculations; weighed prices remain estimates until packing. | Requires API-provided prices and estimate labeling; forbids component-side price or cart-total calculation. |
| API models | Endpoint reference defines the actual DTOs and JSON shapes, including optional/missing `data`. | Requires typed camelCase wire models, no invented fields/endpoints, and tolerance for missing `data`. |
| Pagination | Base standards and API use `page`, `pageSize`, `page`, `totalCount`, and `totalPages`. | Corrected frontend instructions from `pageNumber` to `page`; Phase 5A now explicitly prohibits `pageNumber`. |
| HTTP behavior | API reference documents missing-data success envelopes and a framework 400 outside the envelope. Base standards require correlation IDs and Arabic messages. | Requires both response shapes, correlation IDs, preserved `message/errors/traceId`, and Arabic user guidance without raw codes. |
| Authentication | One-hour JWT, rotating refresh token, role claims, guest flows, and one refresh attempt are documented. | Adds request-origin boundaries, one-time retry, serialized refresh to avoid refresh-token reuse, and session clearing on refresh failure. |
| Phone validation | API accepts Egyptian local, `+20`, and `0020` forms and normalizes to `+20`. | Replaces the narrower “starts with 01” assumption with the documented accepted formats and normalization. |
| PWA data safety | PWA is settled; base standards prohibit exposing secrets and the API carries customer/order data. | Restricts service-worker caching to app shell/static assets, never tokens or authenticated/personal API data. |
| Service/API mapping | The endpoint list has no address set-default route and no customer order-history route. | Corrected the frontend service catalogue to use the existing address update route for default selection and to mark order history as unavailable. |
| API gaps | Endpoint analysis lists missing failure reasons, first-admin setup, customer order history/profile, and store settings. | Prohibits frontend workarounds; records which later phase each gap affects. No Phase 5A feature depends on them. |
| Verification | Frontend instructions require successful builds, mobile checks, and clear error handling. | Adds both app builds, production PWA artifact checks, 360px RTL checks, focused HTTP/auth tests, and cleanup of temporary smoke fixtures. |

## Conflicts and Resolutions

1. **UI library:** base-standards §14 still lists the UI library as undecided. The frontend build prompt and frontend instructions record Angular Material as Mohamed-settled. Phase 5A follows that later explicit decision.
2. **Workspace tree:** the base-standards tree shows a simpler `client/customer-app` layout. The later frontend instructions specify an Angular workspace with `projects/` and shared libraries. Phase 5A follows the frontend-specific workspace.
3. **Pagination naming:** frontend instructions previously specified `pageNumber`, but the backend contract consistently uses `page`. The instruction file and Phase 5A prompt now use `page`.
4. **Phone input:** the earlier Phase 5A text only accepted local numbers beginning with `01`. The API also accepts `+20` and `0020`; the prompt now accepts all documented forms and normalizes them.
5. **API success/error shapes:** the base standards describe a uniform envelope, while the endpoint analysis verifies success responses without `data` and a non-envelope 400. The prompt requires tolerant handling of the observed API behavior.
6. **Enum serialization:** the API analysis explicitly says enum JSON representation was not verified. The prompt requires checking current serialization configuration, Swagger, or a live response; until then this remains unverified.
7. **Refresh lifetime:** the base standards and frontend instructions set a 30-day refresh-token policy, while the endpoint analysis says the runtime lifetime was not verified in the code read. Phase 5A follows the settled policy but does not claim the backend runtime value was verified.
8. **Documented service catalogue:** frontend instructions previously listed set-default and customer order-history methods although no such routes are documented. The instructions now describe default selection through the existing address update route and mark order history unavailable.
9. **Delivery ETA:** the approved prototype displays a demo ETA, but the API product DTO has no delivery-time field. The shared card now accepts an optional externally supplied label and must not copy the demo promise.
10. **Search decision:** the overall prompt includes search while the frontend instructions note that the owner has not finally decided whether the header search stays. Phase 5A does not make this product decision; confirm it before Phase 5B.
11. **Confirmation gate:** the overall prompt said to wait for decisions that it also marked settled. Its introduction now directs the AI to use the phased prompts without asking for confirmation again.

## Deferred API Decisions

- **Phase 5C:** there is no customer “my orders” endpoint, so order history cannot be implemented without a backend endpoint or Mohamed's decision. Do not silently skip it or use the admin endpoint.
- The prototype's “orders from this device” history is demo-only and is not a substitute for authenticated order history.
- **Phase 5C:** the customer-facing free-delivery threshold cannot be read from the API; there is no settings endpoint. Do not show a hardcoded threshold or invent a route.
- **Phase 5D:** there is no failure-reason list endpoint, no first-admin creation endpoint, and no settings endpoint. Do not hardcode failure-reason ids/labels or invent routes.
- **Phase 5D:** the overall frontend prompt requires admin selection/visibility controls for Featured, Most Requested, and Today's Offers, but the 61-endpoint reference documents no matching routes or product DTO fields. Treat these controls and customer rails as blocked pending an API contract or owner decision; do not simulate them with hardcoded lists.
- **Phase 5D:** categories have no update/deactivation route; build only operations the API supports. Other entities without delete routes must be deactivated only where the documented API exposes an `IsActive` control.
- **Profile:** there is no customer profile route; use the login response or documented JWT claims if a later feature needs display data. Never invent `/me`.
- **Before launch:** checkout fails if the `StoreSettings` row is absent. The backend row must be verified independently; Phase 5A must not add a client workaround.
- **Before enum-dependent feature work:** confirm whether enum values are serialized as strings or numbers.

These gaps do not block Phase 5A because it builds no feature flows against those endpoints.

## Working-Tree and Execution Boundary

At review time, the repository was on `main` with a modified file under `docs/BE/` and untracked `docs/FE/` content. Those changes were preserved. No branch switch, Angular build, API test, frontend feature implementation, backend edit, commit, or merge was performed as part of this prompt-alignment review.

The prompt requires a `feature/frontend` branch for implementation. Before starting that work, re-check branch existence and working-tree state; preserve or clarify the existing local changes rather than overwriting them.

## Conclusion

The revised prompt is internally actionable for Phase 5A and consistent with the reviewed frontend decisions and observable API contract. It deliberately carries forward unresolved API facts rather than guessing. This review is not a Phase 5A build report: no Angular or Material version is claimed until implementation and builds actually run.
