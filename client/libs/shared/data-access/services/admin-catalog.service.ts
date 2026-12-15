import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiMethod, ApiService } from '../api/api.service';
import { createApiError } from '../api/api-error';
import {
  CategoryDto,
  CategoryQuery,
  CreateCategoryRequest,
  CreateProductRequest,
  PagedResponse,
  ProductDto,
  ProductQuery,
  SetAvailabilityRequest,
  SetCategoryActiveRequest,
  SetFeaturedRequest,
  SetOfferRequest,
  SetWeightOptionsRequest,
  UpdateCategoryRequest,
  UpdateProductRequest,
} from '../models';

/** Catalog reads/writes (§2.1–§2.13) live under this prefix. */
const CATALOG_BASE = '/api/v1/catalog';
/** §2.14/§2.15 live in a separate admin controller (§2 note). */
const ADMIN_PRODUCTS_BASE = '/api/v1/admin/catalog/products';

/**
 * A write's result: the refreshed entity, plus the API's own Arabic `message`
 * for the confirmation toast — never copy invented on the client.
 */
export interface AdminCategoryOutcome {
  readonly category: CategoryDto;
  readonly message: string;
}

export interface AdminProductOutcome {
  readonly product: ProductDto;
  readonly message: string;
}

/**
 * The admin catalog endpoints (contract §2).
 *
 * Every method maps to exactly one documented endpoint. The API is the only
 * authority on validation, on the preset weight packs and on money: it rejects
 * a bad payload with a 400 whose Arabic message is surfaced as-is, and it
 * recomputes `EstimatedPrice` / `DiscountedPrice` — this service never derives
 * a price. Read paths pass `includeInactive`/`includeUnavailable` so staff see
 * the whole catalog, not just the customer-visible slice.
 */
@Injectable({ providedIn: 'root' })
export class AdminCatalogService {
  private readonly api = inject(ApiService);

  // --- categories (§2.1, §2.2, §2.12, §2.13) --------------------------------

  /** §2.1 — categories ordered by `SortOrder` then `NameAr`; `includeInactive` shows hidden ones. */
  listCategories(query: CategoryQuery = {}): Observable<PagedResponse<CategoryDto>> {
    return this.api.get<PagedResponse<CategoryDto>>(`${CATALOG_BASE}/categories`, {
      params: {
        page: query.page,
        pageSize: query.pageSize,
        includeInactive: query.includeInactive,
      },
    });
  }

  /** §2.2 — creates a category (always created active). */
  createCategory(request: CreateCategoryRequest): Observable<AdminCategoryOutcome> {
    return this.toCategoryOutcome('POST', `${CATALOG_BASE}/categories`, request);
  }

  /** §2.12 — renames / re-images a category. */
  updateCategory(id: number, request: UpdateCategoryRequest): Observable<AdminCategoryOutcome> {
    return this.toCategoryOutcome('PUT', this.categoryUrl(id), request);
  }

  /** §2.13 — activate/deactivate; `isActive` is always sent explicitly. */
  setCategoryActive(id: number, isActive: boolean): Observable<AdminCategoryOutcome> {
    const body: SetCategoryActiveRequest = { isActive };
    return this.toCategoryOutcome('PATCH', `${this.categoryUrl(id)}/active`, body);
  }

  // --- products (§2.3–§2.8) -------------------------------------------------

  /**
   * §2.3 — paged products. `includeUnavailable` defaults to `true` here: the
   * admin list must show unavailable and inactive products too.
   */
  listProducts(query: ProductQuery = {}): Observable<PagedResponse<ProductDto>> {
    return this.api.get<PagedResponse<ProductDto>>(`${CATALOG_BASE}/products`, {
      params: {
        page: query.page,
        pageSize: query.pageSize,
        categoryId: query.categoryId,
        search: query.search,
        includeUnavailable: query.includeUnavailable ?? true,
      },
    });
  }

  /** §2.4 — one product, including an inactive/unavailable one. */
  getProduct(id: number): Observable<ProductDto> {
    return this.api.get<ProductDto>(this.productUrl(id), {
      params: { includeUnavailable: true },
    });
  }

  /** §2.5 — creates a product (always created active + available). */
  createProduct(request: CreateProductRequest): Observable<AdminProductOutcome> {
    return this.toProductOutcome('POST', `${CATALOG_BASE}/products`, request);
  }

  /** §2.6 — updates the editable fields (not category, pricing type, weights or availability). */
  updateProduct(id: number, request: UpdateProductRequest): Observable<AdminProductOutcome> {
    return this.toProductOutcome('PUT', this.productUrl(id), request);
  }

  /** §2.7 — the manual availability toggle. */
  setAvailability(id: number, isAvailable: boolean): Observable<AdminProductOutcome> {
    const body: SetAvailabilityRequest = { isAvailable };
    return this.toProductOutcome('PATCH', `${this.productUrl(id)}/availability`, body);
  }

  /** §2.8 — replaces the whole preset-pack set of a weighed product. */
  setWeightOptions(id: number, weightKgOptions: number[]): Observable<AdminProductOutcome> {
    const body: SetWeightOptionsRequest = { weightKgOptions };
    return this.toProductOutcome('PUT', `${this.productUrl(id)}/weight-options`, body);
  }

  /** §2.14 — the admin-chosen featured flag. */
  setFeatured(id: number, isFeatured: boolean): Observable<AdminProductOutcome> {
    const body: SetFeaturedRequest = { isFeatured };
    return this.toProductOutcome('PATCH', `${ADMIN_PRODUCTS_BASE}/${id}/featured`, body);
  }

  /** §2.15 — sets the offer percentage, or clears it with `null`. */
  setOffer(id: number, discountPercent: number | null): Observable<AdminProductOutcome> {
    const body: SetOfferRequest = { discountPercent };
    return this.toProductOutcome('PATCH', `${ADMIN_PRODUCTS_BASE}/${id}/offer`, body);
  }

  // --- internals -----------------------------------------------------------

  private categoryUrl(id: number): string {
    return `${CATALOG_BASE}/categories/${encodeURIComponent(String(id))}`;
  }

  private productUrl(id: number): string {
    return `${CATALOG_BASE}/products/${encodeURIComponent(String(id))}`;
  }

  private toCategoryOutcome(
    method: ApiMethod,
    path: string,
    body?: unknown,
  ): Observable<AdminCategoryOutcome> {
    return this.act<CategoryDto>(method, path, body).pipe(
      map((result) => ({ category: result.data, message: result.message })),
    );
  }

  private toProductOutcome(
    method: ApiMethod,
    path: string,
    body?: unknown,
  ): Observable<AdminProductOutcome> {
    return this.act<ProductDto>(method, path, body).pipe(
      map((result) => ({ product: result.data, message: result.message })),
    );
  }

  /**
   * Runs one write and keeps the API's `message`. A success envelope with no
   * `data` is treated as a failure rather than silently returning nothing.
   */
  private act<T>(
    method: ApiMethod,
    path: string,
    body?: unknown,
  ): Observable<{ data: T; message: string }> {
    return this.api.requestEnvelope<T>(method, path, body).pipe(
      map((envelope) => {
        if (envelope.data === null || envelope.data === undefined) {
          throw createApiError({
            status: 0,
            kind: 'unknown',
            message: envelope.message || 'مفيش بيانات راجعة من السيرفر.',
          });
        }
        return { data: envelope.data, message: envelope.message };
      }),
    );
  }
}
