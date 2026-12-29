import { Injectable } from '@angular/core';
import { PricingType, ProductSort } from '@shared/data-access';

/** The in-category search + filter state of the products (`/products`) screen. */
export interface CatalogFilterState {
  /** The committed (debounced) search term; `''` means no in-category search. */
  q: string;
  sort: ProductSort;
  availableOnly: boolean;
  /** `null` = both pricing types (neither segment of قطعة/بالوزن is selected). */
  pricingType: PricingType | null;
}

/** No search, most-requested order, all availability, both types. */
export const DEFAULT_CATALOG_FILTERS: CatalogFilterState = {
  q: '',
  sort: ProductSort.Popular,
  availableOnly: false,
  pricingType: null,
};

/**
 * Keeps the products screen's search term and filter chips per category for the
 * session, so leaving a category (e.g. opening a product) and coming back
 * restores exactly what the shopper had. In-memory only — nothing is persisted
 * to storage and nothing is sent to the server beyond the search request itself.
 */
@Injectable({ providedIn: 'root' })
export class CatalogFilterStore {
  private readonly byCategory = new Map<string, CatalogFilterState>();

  /** The saved state for a category key, or the defaults when none was saved. */
  get(key: string): CatalogFilterState {
    const saved = this.byCategory.get(key);
    return saved ? { ...saved } : { ...DEFAULT_CATALOG_FILTERS };
  }

  /** Saves the current state for a category key (a copy — never the caller's object). */
  set(key: string, state: CatalogFilterState): void {
    this.byCategory.set(key, { ...state });
  }
}
