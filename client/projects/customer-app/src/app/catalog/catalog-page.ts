import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { AuthService } from '@shared/auth';
import {
  ApiError,
  CatalogService,
  CartService,
  PagedResponse,
  PricingType,
  ProductDto,
  ProductSort,
} from '@shared/data-access';
import {
  GuestPhonePrompt,
  ProductGrid,
  ProductLineSnapshot,
  ProductPickChange,
  ProductQuantityChange,
  SelectControl,
  SelectOption,
  provideIcons,
} from '@shared/ui';
import { formatAmount } from '@shared/utils';
import { LucideAngularModule, Search, X } from 'lucide-angular';
import { Observable, Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AddToCartService } from '../cart/add-to-cart.service';
import { CatalogFilterState, CatalogFilterStore, DEFAULT_CATALOG_FILTERS } from './catalog-filter.store';
import { CatalogListingSnapshot, CatalogListStore } from './catalog-list.store';

const PAGE_SIZE = 30;
/** Wait after the last keystroke before the grid is re-queried. */
const DEBOUNCE_MS = 250;
/** A search term shorter than this is treated as "no search". */
const MIN_QUERY_LENGTH = 2;
/** How far below the last products the sentinel may be before the next page loads. */
const SENTINEL_MARGIN = '400px 0px';

/**
 * Catalog (`/products`) — the browsable list, filtered by category
 * (`?category=<id>`) and grown with infinite scroll (30 per page).
 *
 * The grid is narrowed **in place** (no reload, no route change) by the search
 * field («ابحث في {القسم}») and the filter chips: sort (الأكثر طلبًا default /
 * السعر من الأقل / السعر من الأعلى), المتاح بس, and the قطعة/بالوزن segmented
 * type. Every keystroke is debounced 250ms, and the current term + chips are
 * kept per category for the session, so opening a product and coming back
 * restores exactly what the shopper had. All matching and ordering happen on
 * the server — nothing is filtered here. A global search handed in via `?q=`
 * (the search screen's "see all results") runs through the global search
 * endpoint.
 *
 * There are no page controls: an IntersectionObserver sentinel under the last
 * row pulls the next page as the shopper approaches the end, and the results
 * are appended to the same grid. When everything is loaded the sentinel is
 * replaced by an end note, so no further request is ever made. A failed page
 * load keeps the already-loaded products and offers an inline retry. Opening a
 * product and coming back restores the same scroll position with the loaded
 * pages intact (see `CatalogListStore`); changing the term, filters or sort
 * starts a fresh list at page 1 and returns to the top.
 *
 * The card steppers add to the real server cart (keyed by the customer's token
 * or a remembered guest phone), so quantities and chosen pack weights are the
 * server's truth.
 */
@Component({
  selector: 'mp-catalog-page',
  imports: [ProductGrid, GuestPhonePrompt, SelectControl, LucideAngularModule],
  providers: [provideIcons({ Search, X })],
  templateUrl: './catalog-page.html',
  styleUrl: './catalog-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPage {
  private readonly catalog = inject(CatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly filters = inject(CatalogFilterStore);
  private readonly list = inject(CatalogListStore);
  protected readonly addToCart = inject(AddToCartService);

  protected readonly products = signal<readonly ProductDto[]>([]);
  /** A full (page 1) load is in flight — the grid is replaced by a loading state. */
  protected readonly loading = signal(false);
  /** A page after the first is in flight — appended under the last row. */
  protected readonly loadingMore = signal(false);
  /** The page-1 load failed — a dead end with no products to keep. */
  protected readonly error = signal<string | null>(null);
  /** An appended page failed — the loaded products stay, with an inline retry. */
  protected readonly errorMore = signal<string | null>(null);

  /** The shopper's remembered weight/price choice per card. */
  protected readonly picks = this.addToCart.picks;
  /** The cart's lines per product — drives each card's stepper quantity. */
  protected readonly lines = computed<Record<number, readonly ProductLineSnapshot[]>>(() => {
    const map: Record<number, ProductLineSnapshot[]> = {};
    for (const item of this.cart.cart().items) {
      (map[item.productId] ??= []).push({
        weightKg: item.weightKg,
        quantity: item.quantity,
        selectionMode: item.selectionMode,
        selectionUnitValue: item.selectionUnitValue,
      });
    }
    return map;
  });

  /** The highest page loaded so far (1-based). */
  private readonly page = signal(1);
  private readonly totalPages = signal(1);
  private readonly totalCount = signal(0);
  private readonly categoryId = signal<number | null>(null);

  /** The committed (debounced) in-category search term. */
  protected readonly search = signal('');
  protected readonly sort = signal(ProductSort.Popular);
  protected readonly availableOnly = signal(false);
  protected readonly pricingType = signal<PricingType | null>(null);

  /** The sentinel rendered under the last products while more pages remain. */
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');

  /** Raw keystrokes — debounced in the pipeline before they become a search. */
  private readonly typed$ = new Subject<string>();

  /** Bumped on every fresh (page 1) load so a stale response is discarded. */
  private seq = 0;
  /** Guards the throttled scroll-save against a queued frame. */
  private scrollFrameQueued = false;

  protected readonly categories = this.catalog.categories;

  /** The active category's name, or `''` on the all-products view. */
  protected readonly categoryName = computed(() => {
    const id = this.categoryId();
    if (id === null) return '';
    return this.categories().find((category) => category.id === id)?.nameAr ?? '';
  });

  protected readonly hasCategory = computed(() => this.categoryId() !== null);

  /** True while another page can still be pulled. */
  protected readonly hasMore = computed(() => this.page() < this.totalPages());

  protected readonly title = computed(() => {
    if (this.categoryId() !== null) return this.categoryName() || 'كل المنتجات';
    const term = this.search();
    return term ? `نتائج البحث عن «${term}»` : 'كل المنتجات';
  });

  protected readonly searchPlaceholder = computed(() => {
    const name = this.categoryName();
    return name ? `ابحث في ${name}` : 'ابحث في كل المنتجات';
  });

  protected readonly countText = computed(() => {
    const total = this.totalCount();
    return total ? `${formatAmount(total)} منتج` : '';
  });

  /** The closing note shown once every page has been pulled (category-aware). */
  protected readonly endMessage = computed(() => {
    const name = this.categoryName();
    return name ? `كده شفت كل منتجات ${name}` : 'كده شفت كل المنتجات';
  });

  // Template-facing enum values (the wire values are numeric).
  protected readonly sortPopular = ProductSort.Popular;
  protected readonly pieceType = PricingType.Fixed;
  protected readonly weighedType = PricingType.Weighed;

  /** The sort options, in display order. */
  protected readonly sortOptions: readonly { readonly value: ProductSort; readonly label: string }[] =
    [
      { value: ProductSort.Popular, label: 'الأكثر طلبًا' },
      { value: ProductSort.PriceAsc, label: 'السعر من الأقل' },
      { value: ProductSort.PriceDesc, label: 'السعر من الأعلى' },
    ];

  /** The same options in the shared select's string `{ value, label }` shape. */
  protected readonly sortSelectOptions: readonly SelectOption[] = this.sortOptions.map((option) => ({
    value: String(option.value),
    label: option.label,
  }));

  /** The active sort as the shared select's string value. */
  protected readonly sortValue = computed(() => String(this.sort()));

  constructor() {
    // Categories back the title and the search placeholder.
    this.catalog
      .loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    // Typing → debounce → one search commit (the grid starts fresh at page 1).
    this.typed$
      .pipe(debounceTime(DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.applyTerm(value));

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.applyRoute(params));

    // Remember the scroll offset as the shopper moves, so a return lands back here.
    const onScroll = () => this.queueScrollSave();
    window.addEventListener('scroll', onScroll, { passive: true });
    this.destroyRef.onDestroy(() => window.removeEventListener('scroll', onScroll));

    // Pull the next page as the sentinel nears the viewport. The observer is
    // re-created every time the sentinel (re)appears — e.g. after a load — so no
    // page is ever requested while one is in flight or after the end is reached.
    effect((onCleanup) => {
      const el = this.sentinel()?.nativeElement;
      if (!el) return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) this.loadMore();
        },
        { rootMargin: SENTINEL_MARGIN },
      );
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    });

    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  /** Live keystrokes — debounced in the pipeline, not here. */
  protected onTermInput(event: Event): void {
    this.typed$.next((event.target as HTMLInputElement).value);
  }

  /** Clears the field and restores the full category. */
  protected clearSearch(): void {
    this.typed$.next('');
    if (!this.search()) return;
    this.applyTerm('');
  }

  /** Applies a sort choice from the shared select. */
  protected chooseSort(value: string): void {
    const next = Number(value) as ProductSort;
    if (next === this.sort()) return;
    this.sort.set(next);
    this.resetAndReload();
  }

  protected toggleAvailable(event?: Event): void {
    this.availableOnly.update((value) => !value);
    this.resetAndReload();
    this.revealChip(event);
  }

  /** Tapping the active segment deselects it (both types); otherwise selects it. */
  protected setPricingType(type: PricingType, event?: Event): void {
    this.pricingType.update((current) => (current === type ? null : type));
    this.resetAndReload();
    this.revealChip(event);
  }

  /** Keeps a just-tapped chip fully visible inside the single scrolling row. */
  private revealChip(event?: Event): void {
    (event?.currentTarget as HTMLElement | null)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }

  /**
   * The card's stepper acts on the selection it carries: a fixed product is a
   * piece line, while a weighed one is the exact kg or EGP amount chosen (a
   * preset and a custom amount stay independent lines). The server records the
   * selection and recomputes weight/estimate — nothing is derived here.
   */
  protected onQuantity(change: ProductQuantityChange): void {
    this.addToCart.setQuantity(change.productId, change.quantity, {
      mode: change.selectionMode,
      unitValue: change.selectionUnitValue,
    });
  }

  /** Remembers a card's weight/price choice so it survives navigating away. */
  protected onPickChange(change: ProductPickChange): void {
    this.addToCart.setPick(change.productId, change.pick);
  }

  protected openProduct(product: ProductDto): void {
    // Pin the exact position now — the grid may be clamped/shortened once the
    // detail screen takes over, which would overwrite it otherwise.
    this.list.saveScroll(this.currentKey(), window.scrollY || 0);
    void this.router.navigate(['/product', product.id]);
  }

  /** Pulls the next page and appends it to the grid. Safe to call repeatedly. */
  protected loadMore(): void {
    if (this.loading() || this.loadingMore() || !this.hasMore()) return;
    const next = this.page() + 1;
    if (next > this.totalPages()) return;

    const seq = this.seq;
    const key = this.currentKey();
    this.loadingMore.set(true);
    this.errorMore.set(null);

    this.fetch(next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          // A filter/category change while this was in flight: drop the response.
          if (seq !== this.seq || key !== this.currentKey()) return;
          const known = new Set(this.products().map((product) => product.id));
          const fresh = (page?.items ?? []).filter((product) => !known.has(product.id));
          this.products.update((list) => [...list, ...fresh]);
          this.page.set(next);
          this.totalPages.set(page?.totalPages ?? this.totalPages());
          this.totalCount.set(page?.totalCount ?? this.totalCount());
          this.loadingMore.set(false);
          this.saveSnapshot();
        },
        error: (error: ApiError) => {
          if (seq !== this.seq || key !== this.currentKey()) return;
          this.errorMore.set(error?.message || 'معرفناش نكمّل التحميل. حاول تاني.');
          this.loadingMore.set(false);
        },
      });
  }

  protected clearFilters(): void {
    const defaults = { ...DEFAULT_CATALOG_FILTERS };
    this.filters.set(this.keyFor(this.categoryId()), defaults);
    this.filters.set(this.keyFor(null), defaults);
    this.search.set('');
    this.sort.set(ProductSort.Popular);
    this.availableOnly.set(false);
    this.pricingType.set(null);
    if (this.categoryId() !== null) {
      void this.router.navigate(['/products']);
    } else {
      this.resetAndReload();
    }
  }

  /** Commits a debounced term and re-queries from page 1 (in place). */
  private applyTerm(raw: string): void {
    const term = raw.trim();
    if (term === this.search()) return;
    this.search.set(term);
    this.resetAndReload();
  }

  /** Any chip change restarts the grid at page 1, at the top, and re-queries. */
  private resetAndReload(): void {
    this.save();
    this.loadFirst();
  }

  /** Resolves the view from the URL, then either restores it or starts fresh. */
  private applyRoute(params: ParamMap): void {
    const category = params.get('category');
    const urlTerm = (params.get('q') ?? params.get('search') ?? '').trim();
    const nextCategoryId = category ? Number(category) : null;

    const categoryChanged = nextCategoryId !== this.categoryId();
    this.categoryId.set(nextCategoryId);

    if (categoryChanged) {
      // A different category: restore its session search + chips.
      const saved = this.filters.get(this.keyFor(nextCategoryId));
      this.search.set(urlTerm || saved.q);
      this.sort.set(saved.sort);
      this.availableOnly.set(saved.availableOnly);
      this.pricingType.set(saved.pricingType);
    } else if (urlTerm && urlTerm !== this.search()) {
      // A global search handed in on the same view (search screen "see all").
      this.search.set(urlTerm);
    }

    this.save();
    this.startView();
  }

  /** Restores the saved listing for the current view, or loads page 1 fresh. */
  private startView(): void {
    const saved = this.list.get(this.currentKey());
    if (saved) {
      this.restore(saved);
      return;
    }
    this.loadFirst();
  }

  /** Rehydrates the loaded pages and returns the window to the saved offset. */
  private restore(snapshot: CatalogListingSnapshot): void {
    this.products.set([...snapshot.products]);
    this.page.set(snapshot.page);
    this.totalPages.set(snapshot.totalPages);
    this.totalCount.set(snapshot.totalCount);
    this.loading.set(false);
    this.loadingMore.set(false);
    this.error.set(null);
    this.errorMore.set(null);

    const top = snapshot.scrollY;
    afterNextRender(() => window.scrollTo({ top, left: 0, behavior: 'auto' }));
  }

  /** Loads page 1 as a fresh list, dropping any saved snapshot. */
  private loadFirst(): void {
    this.list.clear();
    const seq = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    this.errorMore.set(null);
    this.loadingMore.set(false);
    this.products.set([]);
    this.page.set(1);
    this.totalPages.set(1);
    this.totalCount.set(0);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    this.fetch(1)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          if (seq !== this.seq) return;
          this.products.set(page?.items ?? []);
          this.page.set(1);
          this.totalPages.set(page?.totalPages ?? 1);
          this.totalCount.set(page?.totalCount ?? 0);
          this.loading.set(false);
          this.saveSnapshot();
        },
        error: (error: ApiError) => {
          if (seq !== this.seq) return;
          this.error.set(error?.message || 'معرفناش نحمّل المنتجات دلوقتي. حاول تاني.');
          this.loading.set(false);
        },
      });
  }

  /** One page of the current view — global search or the filtered category list. */
  private fetch(page: number): Observable<PagedResponse<ProductDto>> {
    const term = this.search();
    const categoryId = this.categoryId();
    const globalSearch = categoryId === null && term.length >= MIN_QUERY_LENGTH;

    return globalSearch
      ? this.catalog.searchProducts({ q: term, page, pageSize: PAGE_SIZE })
      : this.catalog.getProducts({
          page,
          pageSize: PAGE_SIZE,
          categoryId: categoryId ?? undefined,
          q: term || undefined,
          sort: this.sort(),
          availableOnly: this.availableOnly() || undefined,
          pricingType: this.pricingType() ?? undefined,
        });
  }

  /** A signature of the view the loaded listing belongs to. */
  private currentKey(): string {
    return [
      this.categoryId() ?? 'all',
      this.search(),
      this.sort(),
      this.availableOnly() ? 1 : 0,
      this.pricingType() ?? '',
    ].join('|');
  }

  private keyFor(categoryId: number | null): string {
    return categoryId === null ? 'all' : String(categoryId);
  }

  private save(): void {
    const state: CatalogFilterState = {
      q: this.search(),
      sort: this.sort(),
      availableOnly: this.availableOnly(),
      pricingType: this.pricingType(),
    };
    this.filters.set(this.keyFor(this.categoryId()), state);
  }

  private saveSnapshot(): void {
    this.list.set({
      key: this.currentKey(),
      products: this.products(),
      page: this.page(),
      totalPages: this.totalPages(),
      totalCount: this.totalCount(),
      scrollY: window.scrollY || 0,
    });
  }

  /** Throttles scroll-offset saves to one per animation frame. */
  private queueScrollSave(): void {
    if (this.scrollFrameQueued) return;
    this.scrollFrameQueued = true;
    requestAnimationFrame(() => {
      this.scrollFrameQueued = false;
      this.list.saveScroll(this.currentKey(), window.scrollY || 0);
    });
  }
}
