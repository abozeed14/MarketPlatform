import { PagedQuery } from './api-response.models';
import { PricingType } from './enums';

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
  unit: string;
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
  search?: string;
  includeUnavailable?: boolean;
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
  unit: string;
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
  unit: string;
  pricePerUnit: number;
  isActive: boolean;
  /** Custom-amount bounds for a weighed product, in kg (`null` = server default). */
  minWeightKg?: number | null;
  maxWeightKg?: number | null;
}

export interface SetAvailabilityRequest {
  isAvailable: boolean;
}

export interface SetWeightOptionsRequest {
  weightKgOptions: number[];
}
