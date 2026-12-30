import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, shareReplay, tap } from 'rxjs';
import {
  CategoryDto,
  PagedResponse,
  ProductDto,
  ProductIdQuery,
  ProductQuery,
  SearchQuery,
  SearchSuggestDto,
} from '../models';
import { ApiService } from '../api/api.service';

const CATALOG_BASE = '/api/v1/catalog';

/**
 * Catalog reads used by the customer browse experience.
 *
 * Only endpoints that exist in the API reference are exposed here:
 * `GET /catalog/categories`, `GET /catalog/products`,
 * `GET /catalog/products/{id}`, plus the customer rails
 * `GET /catalog/products/featured`, `GET /catalog/products/most-requested`
 * and `GET /catalog/products/offers`. Prices (including any discount) are
 * always the API's — this service never computes them.
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly api = inject(ApiService);

  private readonly categoryCache = signal<CategoryDto[]>([]);
  private categoriesRequest: Observable<CategoryDto[]> | null = null;

  /** Cached categories (empty until `loadCategories()` resolves). */
  readonly categories = this.categoryCache.asReadonly();

  /**
   * Loads the active categories once, then serves the cache. `force` refetches.
   * Concurrent callers share a single in-flight request.
   */
  loadCategories(force = false): Observable<CategoryDto[]> {
    if (force) this.categoriesRequest = null;
    this.categoriesRequest ??= this.api
      .get<PagedResponse<CategoryDto>>(`${CATALOG_BASE}/categories`, {
        params: { page: 1, pageSize: 100 },
      })
      .pipe(
        map((page) => page?.items ?? []),
        tap((items) => this.categoryCache.set(items)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    return this.categoriesRequest;
  }

  /**
   * Paged products; customer calls always omit `includeUnavailable`. The
   * optional `q` / `sort` / `availableOnly` / `pricingType` narrow a category
   * in place (all matching is server-side); with none of them set the response
   * is exactly the legacy listing.
   */
  getProducts(query?: ProductQuery): Observable<PagedResponse<ProductDto>> {
    return this.api.get<PagedResponse<ProductDto>>(`${CATALOG_BASE}/products`, {
      params: {
        page: query?.page,
        pageSize: query?.pageSize,
        categoryId: query?.categoryId,
        q: query?.q,
        search: query?.search,
        sort: query?.sort,
        availableOnly: query?.availableOnly,
        pricingType: query?.pricingType,
        includeUnavailable: query?.includeUnavailable,
      },
    });
  }

  /**
   * Instant-search dropdown — the top matches for `q` as slim rows. A query
   * shorter than 2 characters comes back as an empty success, never an error.
   */
  suggestProducts(q: string): Observable<SearchSuggestDto[]> {
    return this.api.get<SearchSuggestDto[]>(`${CATALOG_BASE}/products/search/suggest`, {
      params: { q },
    });
  }

  /**
   * Global full search across the whole catalog — the "see all results" path.
   * Same matching/ranking as the dropdown, paged, with the standard card DTO.
   */
  searchProducts(query: SearchQuery): Observable<PagedResponse<ProductDto>> {
    return this.api.get<PagedResponse<ProductDto>>(`${CATALOG_BASE}/products/search`, {
      params: { q: query.q, page: query.page, pageSize: query.pageSize },
    });
  }

  /** A single product; omitted `includeUnavailable` keeps the customer view. */
  getProduct(id: number, query?: ProductIdQuery): Observable<ProductDto> {
    return this.api.get<ProductDto>(`${CATALOG_BASE}/products/${id}`, {
      params: { includeUnavailable: query?.includeUnavailable },
    });
  }

  /**
   * Featured rail — admin-chosen products. `pageSize` caps how many the client
   * shows (the endpoint itself has no limit).
   */
  getFeaturedProducts(pageSize: number): Observable<ProductDto[]> {
    return this.rail(`${CATALOG_BASE}/products/featured`, pageSize);
  }

  /**
   * Most Requested rail — ranked server-side from real orders. The ranking and
   * counts are never returned to or recomputed by the client.
   */
  getMostRequestedProducts(pageSize: number): Observable<ProductDto[]> {
    return this.rail(`${CATALOG_BASE}/products/most-requested`, pageSize);
  }

  /**
   * Today's Offers rail — products with a discount. Each item carries the
   * server-computed `DiscountedPrice`; the client renders it as returned.
   */
  getOfferProducts(pageSize: number): Observable<ProductDto[]> {
    return this.rail(`${CATALOG_BASE}/products/offers`, pageSize);
  }

  private rail(url: string, pageSize: number): Observable<ProductDto[]> {
    return this.api
      .get<PagedResponse<ProductDto>>(url, { params: { page: 1, pageSize } })
      .pipe(map((page) => page?.items ?? []));
  }
}
