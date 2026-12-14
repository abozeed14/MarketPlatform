# MarketPlatform — Frontend Instructions (Angular)

This file is the standing instruction set for ANY AI or developer working on the
MarketPlatform frontend. It is the authority for how the frontend is built,
organised and integrated with the backend. If a phase prompt conflicts with
this file, this file wins — unless Mohamed himself says otherwise.

**Settled decisions:** Angular Material, PWA (`ng add @angular/pwa`), Arabic RTL.
Store name: "ماركت الاقصي". No NgRx. No Docker. Do not touch the backend.

---

## 1. Project structure — one workspace, two apps, shared libraries

```
MarketPlatform/
├── src/                          (backend — DO NOT TOUCH from the frontend)
└── client/                       (Angular workspace — everything frontend lives here)
    ├── angular.json              (workspace config: two apps, shared libs)
    ├── package.json
    ├── projects/
    │   ├── customer-app/         (the customer app — the approved UI)
    │   │   └── src/
    │   │       ├── main.ts
    │   │       ├── app/
    │   │       │   ├── app.config.ts      (providers: router, http, interceptors, Material)
    │   │       │   ├── app.routes.ts      (lazy-loaded feature routes)
    │   │       │   ├── core/              (app-specific core: layout, header, footer)
    │   │       │   ├── features/
    │   │       │   │   ├── home/          (hero carousel, rails, featured/most-requested/offers)
    │   │       │   │   ├── catalog/       (browse, categories, search, product details)
    │   │       │   │   ├── cart/          (cart page)
    │   │       │   │   ├── checkout/      (guest + registered, ASAP/scheduled, COD)
    │   │       │   │   ├── tracking/      (order number + phone)
    │   │       │   │   └── account/       (login, addresses, my orders)
    │   │       │   └── shared/            (customer-only shared pieces)
    │   │       ├── environments/
    │   │       │   ├── environment.ts          (apiBaseUrl: local API)
    │   │       │   └── environment.prod.ts     (apiBaseUrl: production API)
    │   │       └── assets/
    │   └── admin-app/            (the admin app — after the customer app)
    │       └── src/app/
    │           ├── app.config.ts
    │           ├── app.routes.ts
    │           ├── core/
    │           └── features/
    │               ├── orders/        (list, details, confirm, edit, cancel)
    │               ├── catalog/       (products, categories, availability, weights)
    │               ├── delivery/      (zones, slots, couriers, collection, failure)
    │               ├── settings/      (store settings: free delivery)
    │               └── notifications/ (list + retry)
    └── libs/shared/             (USED BY BOTH APPS — never duplicate code)
        ├── ui/                  (presentational components only — no HTTP here)
        │   ├── product-card/        (ProductCard + QuantityStepper)
        │   ├── product-rail/        (horizontal rail + arrows)
        │   ├── categories-dropdown/ ("كل الأصناف ▾")
        │   ├── hero-carousel/       (3 slides, auto-scroll)
        │   └── cart-bar/            (sticky cart bar)
        ├── data-access/         (ALL backend communication lives here)
        │   ├── api/                 (ApiService, ApiInterceptor, error mapping)
        │   ├── models/              (DTO interfaces, one file per module)
        │   └── services/            (one service per backend module — see §3)
        ├── auth/                (JWT, refresh, guards, roles)
        │   ├── auth.service.ts
        │   ├── token.service.ts
        │   ├── auth.guard.ts
        │   └── role.guard.ts
        └── utils/               (formatting, validation, helpers)
            ├── price.format.ts      (EGP formatting)
            ├── date.format.ts
            └── validators.ts        (Egyptian phone, etc.)
```

### Rules

1. **A feature lives in exactly one place.** If a screen belongs to the
   customer app, it is under `projects/customer-app/src/app/features/`. If it
   belongs to the admin app, under `projects/admin-app/src/app/features/`.
   If it is used by both, it is under `libs/shared/`.
2. **Never copy-paste a component between the two apps.** Move it to
   `libs/shared/ui/` instead.
3. **Lazy-load every feature route** (`loadComponent` / `loadChildren`).
   The home route loads first; everything else loads on demand.
4. **One folder = one feature, one responsibility.** A feature folder holds
   its own components, its own route, and its own local state — nothing else.
5. **No business logic in components.** Components display data and emit
   events. Logic lives in services (see §3).

---

## 2. How a screen is built (the pattern — follow it every time)

```
feature/
├── feature.routes.ts        (the route, lazy-loaded)
├── feature-page.component.ts    (smart component: loads data via a service)
├── feature-page.component.html  (template — uses shared UI components)
├── feature-page.component.scss  (scoped styles only)
└── components/                  (small presentational pieces of THIS feature only)
```

- **Smart vs presentational:** the page component calls services and holds
  state (loading / data / error). Presentational components (in `libs/shared/ui/`
  or the feature's own `components/`) receive data via `@Input()` and emit
  actions via `@Output()` — they never call HTTP themselves.
- **State:** local component state with Angular signals. No NgRx, no global
  store. The cart is the ONE exception: it lives in a `CartService`
  (signals) because the header, the product cards and the cart page all read it.
- **Loading / empty / error:** every screen that loads data has all three
  states designed — skeleton loading (not a blank spinner), a designed empty
  state, and a plain-Arabic error with a next step ("حاول تاني" button).
- **Mobile first:** write the mobile layout first (360px), then add the
  desktop layout with media queries. Headings stay small on mobile. No
  horizontal page scroll, no clipped text.

---

## 3. Backend integration — services (the most important section)

### 3.1 The envelope (read this before writing any service)

Enveloped API responses use this shape:

```ts
interface ApiResponse<T> {
  success: boolean;
  message: string;        // Arabic
  data?: T | null;        // absent on some successful actions
  errors?: string[] | null;
  traceId?: string | null;
}
interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;       // 30 per page, max 100 (clamp, never reject)
  totalCount: number;
  totalPages: number;
}
```

**WARNING — the envelope is NOT uniform.** Some endpoints (e.g.
`verify-phone`, `logout`, `PATCH …/active`) return with NO `Data` field,
and some 400 errors come back outside the envelope. The `ApiInterceptor`
must handle both shapes without crashing — never assume `data` exists.

### 3.2 One service per backend module — file layout

Every service lives in `libs/shared/data-access/services/` and follows the
same shape. **One service = one backend module = one controller group:**

```
libs/shared/data-access/services/
├── auth.service.ts            (register, verify-phone, login, refresh, logout,
│                               forgot-password, reset-password)
├── address.service.ts         (customer addresses: list/add/update/delete;
│                               set default through the existing update endpoint)
├── catalog.service.ts         (categories, products, availability, weight options)
├── cart.service.ts            (cart state + cart API: view/add/update/remove/clear)
├── order.service.ts           (create order, available slots, track, cancel,
│                               admin order review; no customer order-history
│                               endpoint exists yet)
├── delivery.service.ts        (admin: zones, slot templates/instances,
│                               couriers, assign, deliver, collect, failure)
├── notification.service.ts    (admin: list, retry)
└── settings.service.ts        (admin: store settings — ONLY if the endpoint
                                exists; if it does not, STOP and report it)
```

### 3.3 The service pattern — copy this shape for every service

```ts
// 1. DTOs live in libs/shared/data-access/models/<module>.models.ts
//    — one interface per request and per response, named after the endpoint.
//    Never use `any` for API data. Never invent a field the API does not return.

export interface ProductDto {
  id: number;
  categoryId: number;
  categoryNameAr: string;
  nameAr: string;
  nameEn: string | null;
  description: string | null;
  imageUrl: string | null;
  // Narrow this wire union after checking the running API's enum serialization.
  pricingType: string | number;
  unit: string;
  pricePerUnit: number;
  isActive: boolean;
  isAvailable: boolean;
  weightOptions: ProductWeightOptionDto[];
}

export interface ProductWeightOptionDto {
  weightKg: number;
  isActive: boolean;
  estimatedPrice: number;
}

// 2. The service: thin, typed, no UI logic, no console.log of tokens.
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);   // holds the base URL

  getProducts(params: ProductQuery): Observable<PagedResponse<ProductDto>> {
    return this.api.get<PagedResponse<ProductDto>>('/api/v1/catalog/products', { params });
  }
}
```

**Rules for every service:**

1. **Typed everything.** Request and response DTOs are interfaces in
   `models/`. `any` is forbidden for API data.
2. **No hardcoded data.** No demo products, prices, categories or orders.
   If the API does not return it, the UI does not show it.
3. **No invented endpoints.** If the endpoint you need is not in
   `market-platform-api-endpoints.md`, STOP and report it. Never build a
   workaround in the frontend.
4. **No secrets in code.** No tokens, passwords, bot tokens or chat ids in
   source, logs or `environment.ts` — the JWT lives in storage via
   `TokenService` only, and is attached by the interceptor.
5. **Errors are data, not crashes.** Normalize both envelope errors
   (`ApiResponse.errors`, English codes) and non-envelope HTTP errors into a
   typed error for the UI. Map them to plain Arabic with a next step. Never
   show a raw error code on screen.
6. **Pagination:** send the API's exact query names `page` / `pageSize`
   (default 1 / 30, max 100). The response field is `page`, not
   `pageNumber`. Never fetch "all" — always paginate.
7. **Guest vs registered:** the cart and tracking work for guests (phone)
   and for registered customers (token). The service must support both paths
   — check the endpoints file for which one each endpoint uses.

### 3.4 Auth flow (exact)

- Login: phone + password → JWT (1h) + refresh token (30 days).
- The `ApiInterceptor` attaches the access token only to this API's requests.
  Do not attach it to public-only catalog, zones, or phone-based tracking
  requests. For endpoints that accept optional customer auth (cart and
  checkout), preserve the token for registered customers and allow guests
  without one. Never send credentials to another origin.
- Add an `X-Correlation-Id` to every API request.
- On 401: perform ONE serialized/single-flight silent refresh with the
  rotating refresh token; if that fails, clear the session and redirect to
  login. Retry the original request at most once; never loop refreshes.
- Lockout: 5 failed login attempts → 15-minute lockout (enforced by the API;
  the UI only shows the message).
- Roles: `Admin` and `Staff` for the admin app (`RoleGuard`); a customer
  token gets 403 on admin routes, no token gets redirected to login.

### 3.5 The five known API gaps (do NOT work around them silently)

1. No endpoint lists delivery-failure reasons — do NOT hardcode the 4 ids.
2. No way to create the first admin — it goes straight into the database.
3. No "my orders" endpoint and no `GET /me` — decode the token for the profile.
4. No store-settings endpoint, and checkout returns 500 if the
   `StoreSettings` row does not exist.
5. The envelope is not uniform (see §3.1).

If any of these blocks you, STOP and report it and wait for Mohamed's decision.

---

## 4. UI rules (from the approved prototype — do not redesign)

- Palette: warm terracotta primary, white page background, dark brown text.
  **No green, no blue** anywhere (buttons, badges, icons, links, progress bars).
- ProductCard: white, light grey border, rounded corners, image on top,
  name (max 2 lines), bold price, small delivery-time line under the price,
  small dark "+" button at the bottom-right that grows with a smooth
  animation into a dark − quantity + stepper, with a small animation on the
  quantity number.
- Grid: 3 per row on mobile, 5 on desktop. Horizontal rails (Featured /
  Most Requested / Today's Offers): 3 visible on mobile, 5 on desktop, with
  left/right arrows.
- Header: slim sticky header on scroll (one row: name + categories dropdown
  + search icon + cart). Categories are a dropdown in the header
  ("كل الأصناف ▾") — NOT a horizontal strip. Search is a small icon in the
  header (the owner has not finally decided whether search stays).
- Hero: 3-slide auto-scrolling carousel (variety, 24h delivery + scheduled,
  weekly re-order + offers), short height on mobile.
- Store name: "ماركت الاقصي". Internal limits (Featured max 30, Most
  Requested max 20) must NEVER be shown to customers.
- Weighed products: preset packs only (0.25 / 0.5 / 1 / 2 kg); price shown
  is an ESTIMATE, final price fixed at packing — the UI must say this clearly.
- Cash on delivery only. No minimum order value. Free delivery threshold
  comes from the API (default 500 EGP when enabled) — never hardcode it.

---

## 5. Quality checklist (every phase must pass this before reporting)

- [ ] `ng build` for the app(s) in scope succeeds, 0 errors.
- [ ] Hand-tested against the real API (or explicitly stated NOT tested, and why).
- [ ] 360px mobile: no horizontal page scroll, no clipped text, small headings.
- [ ] Every API error shows plain Arabic + a next step.
- [ ] No demo data, no hardcoded products/prices/categories/orders.
- [ ] No backend file changed. Still on `feature/frontend`. Nothing merged.
