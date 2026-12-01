# MarketPlatform — Clean Architecture (Catalog module built)

Market / grocery ordering & delivery platform for a supermarket.
Responsive Web App + PWA, cash on delivery only, guest browsing,
ASAP + scheduled delivery, Telegram notifications for admins only,
**no inventory management in the MVP** — only a manual availability
toggle per product (`Products.IsAvailable`).

Solution, 4 Clean Architecture projects, Domain entities and the
EF Core `MarketDbContext` (22 tables, 5 order statuses). The
Catalog module is built (categories, products, availability
toggle, preset weight options); Ordering and the rest are not
built yet.

**Name note:** the project is called `MarketPlatform` everywhere
in code, namespaces, solution and folder names.

## Architecture

Clean Architecture. Dependencies flow inward only:

```
Api -> Application -> Domain
Infrastructure -> Application + Domain
Domain -> nobody
```

```
MarketPlatform/
  src/
    MarketPlatform.Api/            # entry point: Controllers, Program.cs, JWT (later), OpenAPI
      Controllers/
    MarketPlatform.Application/    # use cases: services, DTOs, validation, interfaces
      Catalog/ Ordering/ Delivery/ Identity/ Notifications/ Common/
    MarketPlatform.Domain/         # entities, enums, order state machine
      Catalog/ Ordering/ Delivery/ Identity/ Notifications/ Common/
    MarketPlatform.Infrastructure/ # EF Core, repositories, Telegram, file storage
      Persistence/
  client/
    customer-app/                  # Angular — NOT scaffolded yet (UI library unconfirmed)
    admin-app/                     # Angular — NOT scaffolded yet
```

Each feature keeps the same folder name in every layer
(Catalog, Ordering, Delivery, Identity, Notifications), so if
the project later becomes modular, a feature's folders move
out of Domain / Application / Infrastructure into its own
module with its interfaces unchanged.

## Golden rules (do not break these when adding modules)

1. **Price is calculated in the backend only.** No price ever
   comes from the frontend.
2. **Slot capacity is reserved in a transaction** (10 orders
   per slot by default) so two simultaneous orders cannot
   exceed it. Cancelling a confirmed scheduled order releases
   its slot.
3. **Every important order change is recorded** in
   `OrderStatusHistory` and `OrderChangeLog`.
4. Order status is one of 5 only: `PendingConfirmation /
   Scheduled / InProgress / Completed / Cancelled`.
   Payment status is separate (`Pending / Paid / Failed`)
   and becomes `Paid` only after cash is actually collected.
5. Telegram is a notification only for admins. Its failure
   must never block order creation; retry is allowed.

## Prerequisites

- .NET 10 SDK (LTS) — https://dotnet.microsoft.com/download
- PostgreSQL 16+ installed locally, **or** a free Neon
  PostgreSQL database (https://neon.tech)
- Git (optional, for version control)

Check the SDK:

```bash
dotnet --version
# expected: 10.0.100 or newer (global.json pins 10.0.100, rollForward latestFeature)
```

## Run locally

```bash
# 1. Create a local PostgreSQL database (once)
#    In psql, or pgAdmin:
#    CREATE DATABASE market_platform;

# 2. Set the real connection string with user-secrets (recommended).
#    Do NOT put your real password in appsettings.Development.json.
cd src/MarketPlatform.Api
dotnet user-secrets init
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=market_platform;Username=postgres;Password=YOUR_REAL_PASSWORD"

#    Alternative (local only): edit src/MarketPlatform.Api/appsettings.Development.json
#    and replace CHANGE_ME. That file is git-ignored — see .gitignore.

# 3. Apply all migrations to the database (from the repo root)
dotnet tool install --global dotnet-ef
dotnet ef database update --project src/MarketPlatform.Infrastructure --startup-project src/MarketPlatform.Api

# 4. Run the API
dotnet run --project src/MarketPlatform.Api

# 5. Check it
#    http://localhost:5000/api/health        -> ApiResponse envelope with health data
#    http://localhost:5000/openapi/v1.json   -> OpenAPI document
```

The API listens on http://localhost:5000 in Development
(see `src/MarketPlatform.Api/Properties/launchSettings.json`).
Catalog endpoints use `/api/v1/catalog`; lists use `page=1`,
`pageSize=30` (maximum 100) and return
`ApiResponse<PagedResponse<T>>`.
CORS is enabled for the future Angular apps on
http://localhost:4200 (customer) and http://localhost:4201 (admin).

## Folder map

| Path | What lives here |
|---|---|
| `src/MarketPlatform.Domain/` | Entities + enums, one file per entity, grouped by feature. No dependencies. |
| `src/MarketPlatform.Application/` | `DependencyInjection.cs`, `Common/` (`Result`, `IApplicationDbContext`), and empty feature folders with a README in each. Services go here, one per use case. |
| `src/MarketPlatform.Infrastructure/` | `MarketDbContext`, EF Core configuration + seeds, Telegram/storage implementations (later). |
| `src/MarketPlatform.Api/` | `Program.cs` (wiring), controllers, `appsettings.json`. |
| `client/customer-app/` | README only for now — scaffold later with `ng new`. |
| `client/admin-app/` | README only for now — scaffold later with `ng new`. |

## Seeded data (in `MarketDbContext.OnModelCreating`)

- `StoreSettings` row Id=1: `FreeDeliveryEnabled = false`,
  `FreeDeliveryThreshold = 500` EGP. **Placeholder only —
  Mohamed has not confirmed whether free delivery launches
  enabled at 500 EGP or disabled.**
- 4 delivery slot templates, capacity 10 each:
  12:00-14:00, 14:00-16:00, 16:00-18:00, 18:00-20:00.
  Scheduled booking is today + tomorrow only, at least
  2 hours before the slot starts (enforced in the
  Application layer, not in the database).
- 4 delivery failure reasons (Arabic): العميل غير موجود /
  العنوان غير صحيح / رفض الاستلام / رفض فرق السعر.

## What comes next

1. **Catalog module — done 2026-11-28** — categories, products, `IsAvailable` toggle, preset weight options (0.25 / 0.5 / 1 / 2 kg), backend-calculated weighed estimates. Build verified: 0 errors. Everything else reads from it.
2. Then Ordering (cart, orders, state machine, snapshots).
3. Then Delivery, Identity, Notifications (Telegram).

Still open — do not code past these without Mohamed:
UI library (Angular Material proposed, not confirmed),
which free host, OTP provider (low priority, link-past-orders
only), night scheduled slots vs daytime-only, free-delivery
launch default, internal staff-only breakdown inside
`InProgress`, delete-vs-substitute when a customer does not
answer about an unavailable product.
