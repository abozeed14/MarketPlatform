# MarketPlatform — API Gap Fixes Endpoint Reference

This file documents the backend endpoints added by the API gap fixes branch,
which is based on `main`. The comprehensive endpoint reference is not present
on this branch; it remains on the separate `feature/frontend` branch.

All successful responses use `ApiResponse<T>`. List data is a
`PagedResponse<T>` with `page` defaulting to 1, `pageSize` defaulting to 30,
and a maximum page size of 100. Error messages are Arabic; error codes are
English.

## Delivery Failure Reasons

### GET `/api/v1/admin/delivery/failure-reasons`

Requires `Admin` or `Staff`. Returns active failure reasons ordered by id and
paginated.

`data.items[]` contains `{ id, nameAr, isActive }`. No credentials or
notification metadata are returned.

## Store Settings

### GET `/api/v1/admin/settings`

Requires `Admin` or `Staff`. Returns
`{ freeDeliveryEnabled, freeDeliveryThreshold }`. When no database row exists,
the response uses `{ freeDeliveryEnabled: false, freeDeliveryThreshold: 500 }`.

### PUT `/api/v1/admin/settings`

Requires `Admin` or `Staff`. Request:

```json
{
  "freeDeliveryEnabled": true,
  "freeDeliveryThreshold": 500
}
```

Only these two fields are updated. A negative threshold returns
`400 VALIDATION_ERROR`. Checkout also uses disabled / 500 defaults if the
settings row is missing.

## Customer Identity

### GET `/api/v1/identity/me`

Requires the caller's `Customer` token. Returns only the caller's profile:
`{ id, name, phone, username, isPhoneVerified, defaultAddressId }`.
Passwords, tokens, and OTP data are never included.

### GET `/api/v1/identity/orders`

Requires the caller's `Customer` token. Returns the caller's orders only,
newest first and paginated. Items use the customer-safe
`OrderListItemDto`: `{ orderNumber, customerName, customerPhone, status,
deliveryType, total, createdAt, scheduledFor }`. The customer id is taken from
the token, never from a query parameter.

## Categories

`CategoryDto` now also returns `imageUrl: string?` (optional, absolute http/https
URL when set) and `productCount: int` (the number of **active** products in the
category, `0` when there are none; computed in the query, no N+1).

### PUT `/api/v1/catalog/categories/{id:int}`

Requires `Admin` or `Staff`. Updates category names and the optional image:
`{ nameAr, nameEn, imageUrl }`. `nameAr` is required. `imageUrl` is optional —
send `null`/omit to clear it; when provided it must be an absolute http/https
URL, otherwise `400 VALIDATION_ERROR`. Missing categories return
`404 NOT_FOUND`.

### PATCH `/api/v1/catalog/categories/{id:int}/active`

Requires `Admin` or `Staff`. Request: `{ "isActive": false }`. Returns the
updated `CategoryDto`. Deactivation hides the category from the public
category list without deleting its products.

## Featured Products and Offers

### PATCH `/api/v1/admin/catalog/products/{id:int}/featured`

Requires `Admin` or `Staff`. Request: `{ "isFeatured": true }`. Returns the
updated `ProductDto`; missing products return `404 NOT_FOUND`.

### PATCH `/api/v1/admin/catalog/products/{id:int}/offer`

Requires `Admin` or `Staff`. Request `{ "discountPercent": 25 }` sets an offer;
`{ "discountPercent": null }` clears it. Values outside 0–100 return
`400 VALIDATION_ERROR`. The DTO includes `discountPercent` and the backend
calculated `discountedPrice` (null when no offer is set).

### GET `/api/v1/catalog/products/featured`

Public and paginated. Returns active featured products newest first, using the
product update timestamp.

### GET `/api/v1/catalog/products/most-requested`

Public and paginated. Returns active products ranked by the number of their
order lines in non-cancelled orders. The count is computed from persisted
orders, not an admin-maintained flag.

### GET `/api/v1/catalog/products/offers`

Public and paginated. Returns active products with a discount greater than
zero, highest discount first. Discounted prices are calculated by the backend.

## Bootstrap Admin Configuration

The optional owner-controlled bootstrap reads `Admin:SeedPhone` and
`Admin:SeedPassword` from environment variables or user-secrets. No admin is
created if either setting is missing or the phone is invalid. The phone is
normalized before checking for an existing admin. No public admin-creation
endpoint is provided.

## Weighed Products — Custom Amounts

Weighed products keep their preset packs (0.25 / 0.5 / 1 / 2 kg) and now also
accept a **customer-requested custom weight** in the same kg field (e.g. the
frontend converts "جبنة رومي بـ ٥٠ جنيه" into an approximate weight from the
discounted per-kg price).

### Product schema

`Product` gained two nullable columns, `MinWeightKg` and `MaxWeightKg`
(migration `AddProductWeightBounds`, `numeric(18,2)`). Both are exposed on
`ProductDto` as `minWeightKg` / `maxWeightKg` and can be written through
`PUT /api/v1/catalog/products/{id:int}` (`UpdateProductRequest`
`minWeightKg` / `maxWeightKg`). When provided, both must be strictly positive
and `minWeightKg <= maxWeightKg`, otherwise `400 VALIDATION_ERROR`. When left
`null`, the effective bounds default to **0.1 kg min / 10 kg max**
(`CatalogRules.DefaultMinWeightKg` / `DefaultMaxWeightKg`).

### Cart add / update

`POST /api/v1/cart/items` and `PUT /api/v1/cart/items/{itemId}` accept a
weighed product's `weightKg` when it is **either** an active preset option
**or** any value within the product's effective min/max bounds. Out-of-bounds,
zero, or negative weights are rejected with `400 VALIDATION_ERROR` and an
Arabic message naming the accepted range. Fixed products still reject any
`weightKg`. A preset weight and a custom weight for the same product are two
independent cart lines (the API never merges).

### Price consistency

The estimated line total (cart and order snapshot) and the catalog
`weightOptions[].estimatedPrice` now both use the **discounted** per-kg price
(`discountedPrice ?? pricePerUnit`). Previously the weight-option estimate and
the order estimate multiplied the undiscounted `pricePerUnit`; the order
snapshot's `unitPriceSnapshot` also stores the discounted unit price now. A
regression test (`WeightOptionEstimateUsesDiscountedPerKgPrice`) pins this.

