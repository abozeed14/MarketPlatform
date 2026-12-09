import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, shareReplay, tap } from 'rxjs';
import {
  CategoryDto,
  PagedResponse,
  ProductDto,
  ProductIdQuery,
  ProductQuery,
} from '../models';
import { ApiService } from '../api/api.service';

const CATALOG_BASE = '/api/v1/catalog';

/**
 * Catalog reads used by the customer browse experience.
 *
 * Only endpoints that exist in the API reference are exposed here:
 * `GET /catalog/categories`, `GET /catalog/products`,
 * `GET /catalog/products/{id}`. There is no featured / most-requested / offers
 * endpoint and no discount field on `ProductDto`, so nothing of that kind is
 * modelled. Prices are always the API's — this service never computes them.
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

  /** Paged products; customer calls always omit `includeUnavailable`. */
  getProducts(query?: ProductQuery): Observable<PagedResponse<ProductDto>> {
    return this.api.get<PagedResponse<ProductDto>>(`${CATALOG_BASE}/products`, {
      params: {
        page: query?.page,
        pageSize: query?.pageSize,
        categoryId: query?.categoryId,
        search: query?.search,
        includeUnavailable: query?.includeUnavailable,
      },
    });
  }

  /** A single product; omitted `includeUnavailable` keeps the customer view. */
  getProduct(id: number, query?: ProductIdQuery): Observable<ProductDto> {
    return this.api.get<ProductDto>(`${CATALOG_BASE}/products/${id}`, {
      params: { includeUnavailable: query?.includeUnavailable },
    });
  }
}
