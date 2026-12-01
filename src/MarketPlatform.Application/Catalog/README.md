# Catalog — Application

Categories, products, preset weight options (0.25 / 0.5 / 1 / 2 kg) and the manual IsAvailable toggle. No inventory in the MVP.

## Implemented (2026-11-28)

- `ICatalogService` / `CatalogService` in this folder.
- `CatalogController` (`GET/POST /api/v1/catalog/categories`, `GET/POST /api/v1/catalog/products`, `GET/PUT /api/v1/catalog/products/{id}`, `PATCH /api/v1/catalog/products/{id}/availability`, `PUT /api/v1/catalog/products/{id}/weight-options`).
- API actions use `ApiResponse<T>`; category and product lists use `ApiResponse<PagedResponse<T>>` with page size clamped to 100.
- Customer reads show only active categories and active + available products; admin reads pass `includeUnavailable=true` / `includeInactive=true`.
- Validation: Arabic name required, price > 0, category must exist and be active, weighed products need ≥ 1 preset pack and only 0.25 / 0.5 / 1 / 2 kg, fixed-price products have no weight options.
- Weighed estimated price is calculated in the backend only: `PricePerUnit × WeightKg`. Final price is fixed at packing (Ordering module).
- No delete endpoints yet — deleting a category/product with orders would break history; deactivate (`IsActive`) instead.

## Still open (do not code past these without Mohamed)

- JWT auth: admin endpoints are currently unprotected; the controller marks them admin-only by convention until auth lands.
- UI library, free host, night scheduled slots, free-delivery launch default — see the main README.
