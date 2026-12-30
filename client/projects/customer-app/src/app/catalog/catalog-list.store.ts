import { Injectable } from '@angular/core';
import { ProductDto } from '@shared/data-access';

/** A restorable snapshot of the products screen's loaded listing. */
export interface CatalogListingSnapshot {
  /** Signature of the view (category + search + filters) the snapshot belongs to. */
  key: string;
  /** Every page loaded so far, appended in order. */
  products: readonly ProductDto[];
  /** The highest page number loaded so far. */
  page: number;
  totalPages: number;
  totalCount: number;
  /** Window scroll offset to restore when the shopper comes back. */
  scrollY: number;
}

/**
 * Keeps the products screen's loaded listing (all appended pages) and the
 * window scroll offset for the current view, so opening a product mid-scroll
 * and coming back restores exactly where the shopper was — with the pages
 * already loaded intact — instead of reloading page 1 at the top. The same
 * applies to back-navigation into the results of a global search.
 *
 * Single-slot on purpose: only one listing is ever on screen, and any
 * deliberate change to the search term, filters or sort clears the slot (a
 * filter change must start a fresh list at page 1), so a stale snapshot can
 * never be restored. In-memory only — nothing is persisted to storage.
 */
@Injectable({ providedIn: 'root' })
export class CatalogListStore {
  private snapshot: CatalogListingSnapshot | null = null;

  /** The saved snapshot for `key`, or `null` when it belongs to another view. */
  get(key: string): CatalogListingSnapshot | null {
    return this.snapshot && this.snapshot.key === key ? this.snapshot : null;
  }

  set(snapshot: CatalogListingSnapshot): void {
    this.snapshot = snapshot;
  }

  /** Updates the saved scroll offset, but only for the listing currently saved. */
  saveScroll(key: string, scrollY: number): void {
    if (this.snapshot && this.snapshot.key === key) this.snapshot.scrollY = scrollY;
  }

  /** Drops the snapshot — the next load starts a fresh list at page 1. */
  clear(): void {
    this.snapshot = null;
  }
}
