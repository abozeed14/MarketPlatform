import { PagedQuery } from './api-response.models';
import { PricingType, ProductSort, ProductUnit } from './enums';

/** Preset weighed packs only: 0.25 / 0.5 / 1 / 2 kg. */
export interface ProductWeightOptionDto {
  weightKg: number;
  isActive: boolean;
  /** `pricePerUnit × weightKg`, computed server-side. Final price is fixed at packing. */
  estimatedPrice: number;
}

export interface ProductDto {
  id: number;
  categoryId: number;
  categoryNameAr: string;
  nameAr: string;
  nameEn: string | null;
  description: string | null;
  imageUrl: string | null;
  pricingType: PricingType;
  unit: ProductUnit;
  pricePerUnit: number;
  isActive: boolean;
  isAvailable: boolean;
  /** Admin-chosen; drives `GET /catalog/products/featured`. */
  isFeatured: boolean;
  /** 0–100, or `null` when the product has no offer. */
  discountPercent: number | null;
  /**
   * Server-computed discounted **per-unit** price
   * (`round(pricePerUnit × (100 − discountPercent) / 100, 2)`), or `null` when
   * there is no offer. Display this as returned — never recompute it here.
   */
  discountedPrice: number | null;
  weightOptions: ProductWeightOptionDto[];
  /**
   * Custom-amount bounds for a weighed product, in kg (`null` = server default
   * of 0.1 / 10 kg). A custom amount must convert to a weight in this range.
   */
  minWeightKg: number | null;
  maxWeightKg: number | null;
}

export interface CategoryDto {
  id: number;
  nameAr: string;
  nameEn: string | null;
  parentId: number | null;
  sortOrder: number;
  isActive: boolean;
  /** Optional category tile image (absolute http/https URL), or `null`. */
  imageUrl: string | null;
  /** Number of **active** products in this category (0 when none). */
  productCount: number;
}

export interface CategoryQuery extends PagedQuery {
  includeInactive?: boolean;
}

/** Customer app sends `includeUnavailable` omitted/false; `true` is the admin view. */
export interface ProductQuery extends PagedQuery {
  categoryId?: number;
  /** Free-text in-category search (`q`). Normalized + matched server-side. */
  q?: string;
  /**
   * Legacy alias of `q`, still honoured by the API (the browse/admin pages sent
   * this before search landed). Prefer `q`.
   */
  search?: string;
  /** `popular` (default) / `priceAsc` / `priceDesc`. */
  sort?: ProductSort;
  /** When `true`, only in-stock products are returned. */
  availableOnly?: boolean;
  /** Restrict to `Fixed` or `Weighed` products. */
  pricingType?: PricingType;
  includeUnavailable?: boolean;
}

/** Slim row returned by the instant-search dropdown (`GET /products/search/suggest`). */
export interface SearchSuggestDto {
  id: number;
  nameAr: string;
  imageUrl: string | null;
  pricePerUnit: number;
  unit: ProductUnit;
  pricingType: PricingType;
  isAvailable: boolean;
  categoryName: string;
}

/** Global paged search (`GET /products/search`). */
export interface SearchQuery extends PagedQuery {
  q: string;
}

export interface ProductIdQuery {
  includeUnavailable?: boolean;
}

export interface CreateCategoryRequest {
  nameAr: string;
  nameEn?: string | null;
  parentId?: number | null;
  sortOrder: number;
  /** Optional category tile image (absolute http/https URL). */
  imageUrl?: string | null;
}

export interface CreateProductRequest {
  categoryId: number;
  nameAr: string;
  nameEn?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  pricingType: PricingType;
  unit: ProductUnit;
  pricePerUnit: number;
  /** Only used when `pricingType` is `Weighed`. */
  weightKgOptions: number[];
}

/** Cannot change category, pricing type, weight options or availability. */
export interface UpdateProductRequest {
  nameAr: string;
  nameEn?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  unit: ProductUnit;
  pricePerUnit: number;
  isActive: boolean;
  /** Custom-amount bounds for a weighed product, in kg (`null` = server default). */
  minWeightKg?: number | null;
  maxWeightKg?: number | null;
}

/** §2.12 — renames / re-images a category (no parent or sort change). */
export interface UpdateCategoryRequest {
  nameAr: string;
  nameEn?: string | null;
  /** Absolute http/https URL, or `null`/omitted to clear the image. */
  imageUrl?: string | null;
}

export interface SetAvailabilityRequest {
  isAvailable: boolean;
}

export interface SetWeightOptionsRequest {
  weightKgOptions: number[];
}

/** §2.13 — must always be sent explicitly (never omitted). */
export interface SetCategoryActiveRequest {
  isActive: boolean;
}

/** §2.14 — the admin-chosen featured flag. */
export interface SetFeaturedRequest {
  isFeatured: boolean;
}

/** §2.15 — the offer percentage; `null` clears the offer. */
export interface SetOfferRequest {
  discountPercent: number | null;
}
